// 시험용 AI 게이트웨이다. 모델 대신 정해 둔 답을 순서대로 돌려주고 받은 요청을 모두 적어 둔다.
// Chat Completions와 Responses를 같은 대본으로 답하므로 두 에이전트를 같은 조건에서 견줄 수 있다.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const text = (content) =>
  typeof content === 'string'
    ? content
    : (content ?? []).map((part) => part.text ?? '').join('');

// 두 형식의 요청에서 대본을 고르는 데 필요한 것만 꺼낸다.
function read(path, body) {
  const chat = path.endsWith('/chat/completions');
  const items = chat ? body.messages : body.input;
  const users = items.filter((item) => item.role === 'user').map((item) => text(item.content));
  const last = items.findLastIndex((item) => item.role === 'user');
  const results = items
    .slice(last + 1)
    .filter((item) => (chat ? item.role === 'tool' : /_output$/.test(item.type ?? '')))
    .map((item) => text(chat ? item.content : (item.output?.content ?? item.output)));
  return { chat, users, results };
}

function chatFrames(step, model, id) {
  const base = { id, object: 'chat.completion.chunk', created: 1, model };
  const frames = [];
  const push = (delta, finish_reason = null) =>
    frames.push({ ...base, choices: [{ index: 0, delta, finish_reason }] });
  push({ role: 'assistant', content: '' });
  for (const part of step.text ?? []) push({ content: part });
  (step.calls ?? []).forEach((call, index) =>
    push({
      tool_calls: [{
        index, id: call.id, type: 'function',
        function: { name: call.name, arguments: JSON.stringify(call.input) },
      }],
    }));
  push({}, step.calls?.length ? 'tool_calls' : 'stop');
  const { input, output, cached, reasoning } = step.usage;
  frames.push({
    ...base, choices: [],
    usage: {
      prompt_tokens: input, completion_tokens: output, total_tokens: input + output,
      prompt_tokens_details: { cached_tokens: cached },
      completion_tokens_details: { reasoning_tokens: reasoning },
    },
  });
  return [...frames.map((frame) => 'data: ' + JSON.stringify(frame) + '\n\n'), 'data: [DONE]\n\n'];
}

function responseFrames(step, model, id) {
  const frames = [];
  let sequence = 0;
  const push = (type, data) =>
    frames.push(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: sequence++, ...data })}\n\n`);
  const output = [];
  push('response.created', { response: { id, object: 'response', status: 'in_progress', model, output: [] } });
  if (step.text?.length) {
    const item = { id: 'msg_' + id, type: 'message', role: 'assistant', status: 'in_progress', content: [] };
    push('response.output_item.added', { output_index: 0, item });
    for (const delta of step.text)
      push('response.output_text.delta', { item_id: item.id, output_index: 0, content_index: 0, delta });
    const done = {
      ...item, status: 'completed',
      content: [{ type: 'output_text', text: step.text.join(''), annotations: [] }],
    };
    push('response.output_item.done', { output_index: 0, item: done });
    output.push(done);
  }
  for (const call of step.calls ?? []) {
    const item = {
      id: 'fc_' + call.id, call_id: call.id, status: 'completed', name: call.name,
      ...(call.namespace ? { namespace: call.namespace } : {}),
      ...(call.custom
        ? { type: 'custom_tool_call', input: call.input }
        : { type: 'function_call', arguments: JSON.stringify(call.input) }),
    };
    push('response.output_item.added', { output_index: output.length, item });
    push('response.output_item.done', { output_index: output.length, item });
    output.push(item);
  }
  const { input, output: out, cached, reasoning } = step.usage;
  push('response.completed', {
    response: {
      id, object: 'response', status: 'completed', model, output,
      usage: {
        input_tokens: input, input_tokens_details: { cached_tokens: cached },
        output_tokens: out, output_tokens_details: { reasoning_tokens: reasoning },
        total_tokens: input + out,
      },
    },
  });
  return frames;
}

/**
 * script(요청)이 다음 가운데 하나를 돌려준다.
 * { status } 실패, { text, calls, usage, pause } 정상 답. pause는 조각 사이의 시간이다.
 */
export async function fakeGateway(script, resolved = 'fake-model-2026-12-01') {
  const calls = [];
  const server = createServer(async (request, response) => {
    if (request.method !== 'POST') {
      response.writeHead(404).end();
      return;
    }
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString());
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (!/\/(chat\/completions|responses)$/.test(request.url)) {
      response.writeHead(404).end();
      return;
    }
    const seen = read(request.url, body);
    const call = {
      id: 'resp_' + (calls.length + 1), path: request.url, headers: request.headers,
      body, ...seen, status: 200, finished: false,
    };
    calls.push(call);
    const step = await script(call, calls);
    if (step.status) {
      call.status = step.status;
      call.finished = true;
      response.writeHead(step.status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: step.status < 500
        ? { message: 'bad input', type: 'invalid_request_error' }
        : { message: 'overloaded', type: 'server_error' } }));
      return;
    }
    step.usage ??= { input: 100 + calls.length, output: 10, cached: 5, reasoning: 2 };
    call.usage = step.usage;
    response.writeHead(200, { 'content-type': 'text/event-stream', 'x-request-id': call.id });
    let closed = false;
    response.on('close', () => { closed = true; });
    for (const frame of (seen.chat ? chatFrames : responseFrames)(step, resolved, call.id)) {
      if (closed) return;
      response.write(frame);
      if (step.pause) await delay(step.pause);
    }
    call.finished = true;
    response.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    calls,
    url: `http://127.0.0.1:${server.address().port}/v1`,
    close: () => { server.closeAllConnections(); server.close(); },
  };
}

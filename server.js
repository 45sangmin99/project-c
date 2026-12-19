const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { directMessage, streamAnswer } = require('./raon');

const port = Number(process.env.PORT || 4173);
const database = new DatabaseSync(path.join(__dirname, 'concord.sqlite'));
const servers = ['Concord', 'Jungle', 'Playroom'];
const friends = [
  ['이도겸', 'dogyeom'], ['이상민', 'sagmin'], ['김현광', 'hyeonguang'],
  ['정승수', 'seungsu'], ['조진근', 'jinguen'], ['유종건', 'jonggun'], ['이민호', 'minho'],
  ['윤영준', 'youngjun'], ['송한누리', 'NULL'], ['이종민', 'jongmin'],
].map(([name, avatar], index) => ({
  id: 'friend-' + index, name, avatar, online: index < 10
}));

// 서버별 채널과 개인 대화의 식별자를 구분해 같은 이름의 방도 독립적으로 저장한다.
database.exec(`
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS channels (
    id INTEGER PRIMARY KEY, server INTEGER NOT NULL, name TEXT NOT NULL COLLATE NOCASE,
    members INTEGER NOT NULL, joined INTEGER NOT NULL, UNIQUE(server, name)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY, room TEXT NOT NULL, request_id TEXT UNIQUE,
    body TEXT NOT NULL, agent INTEGER DEFAULT 0, sent INTEGER NOT NULL,
    filename TEXT, attachment BLOB
  );
  CREATE INDEX IF NOT EXISTS by_room ON messages(room, id);
  CREATE TABLE IF NOT EXISTS raon_turns (
    question_id INTEGER PRIMARY KEY REFERENCES messages(id),
    answer_id INTEGER UNIQUE REFERENCES messages(id)
  );
  CREATE TABLE IF NOT EXISTS raon_dm (
    answer_id INTEGER PRIMARY KEY REFERENCES messages(id),
    message_id INTEGER UNIQUE REFERENCES messages(id),
    pending_body TEXT
  );
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY, nickname TEXT, muted INTEGER, deafened INTEGER, timestamps INTEGER
  );
  INSERT OR IGNORE INTO settings VALUES (1, '최현욱', 0, 0, 1);
`);

// 기존 대화와 전송 대기 중인 본문을 유지하면서 후보 목록을 저장한다.
if (!database.prepare('PRAGMA table_info(raon_dm)').all().some(column => column.name === 'pending_ids')) {
  database.exec('ALTER TABLE raon_dm ADD COLUMN pending_ids TEXT');
}

function transaction(work) {
  database.exec('BEGIN IMMEDIATE');
  try {
    work();
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

const initialChannels = [
  ['아지트', '코딩 스터디', '저녁 게임팟', '음악 감상실', '주말 산책', '게임 라운지', '모닝 코딩'],
  ['정글 라운지', '프로젝트 C', '알고리즘', '개발자 수다방', 'AI 스터디', '모각코', '면접 연습'],
  ['자유 대화', '같이 한 판', '주말 파티', '보드게임', '인디 게임', '게임 추천', '영화 이야기']
];
const seed = database.prepare('INSERT OR IGNORE INTO channels(server, name, members, joined) VALUES(?,?,?,?)');
transaction(() => {
  initialChannels.forEach((names, server) => names.forEach((name, index) => {
    seed.run(server, name, [4, 3, 2, 24, 18, 12, 7][index], Number(index < 3));
  }));
});

function channels(server) {
  return database.prepare(`
    SELECT 'channel-' || id AS id, name, members, joined
    FROM channels WHERE server = ? ORDER BY id
  `).all(server);
}

function settings() {
  return database.prepare('SELECT * FROM settings WHERE id = 1').get();
}

function state(server) {
  const rooms = channels(server);
  const ids = ['raon-' + server, ...friends.map(friend => friend.id), ...rooms.map(room => room.id)];
  const messages = database.prepare(`
    SELECT m.id, m.room, m.body, m.agent, m.sent, m.filename, dm.room AS dmRoom,
      (q.question_id IS NOT NULL AND q.answer_id IS NULL) AS unanswered
    FROM messages m
    LEFT JOIN raon_turns q ON q.question_id = m.id
    LEFT JOIN raon_turns a ON a.answer_id = m.id
    LEFT JOIN raon_dm d ON d.answer_id = m.id
    LEFT JOIN messages dm ON dm.id = d.message_id
    WHERE m.room IN (SELECT value FROM json_each(?))
    ORDER BY COALESCE(a.question_id, m.id), m.id
  `).all(JSON.stringify(ids));
  const pending = pendingDirectMessage(ids[0]);
  const dmPrompt = pending && { answerId: pending.answerId, ids: pending.ids };
  return { servers, friends, channels: rooms, messages, dmPrompt, settings: settings() };
}

function check(valid, message) {
  if (!valid) throw Object.assign(new Error(message), { status: 400 });
}

function saveAnswer(room, questionId, text) {
  const answerId = database.prepare('INSERT INTO messages(room,body,sent,agent) VALUES(?,?,?,1)')
    .run(room, text, Date.now()).lastInsertRowid;
  database.prepare('UPDATE raon_turns SET answer_id=? WHERE question_id=?').run(answerId, questionId);
  return answerId;
}

// 같은 서버에서 마지막으로 받은 질문의 후보 순서만 유효하다.
function pendingDirectMessage(room) {
  const previous = database.prepare(`
    SELECT d.answer_id, d.pending_body, d.pending_ids FROM raon_turns t
    JOIN messages q ON q.id=t.question_id
    LEFT JOIN raon_dm d ON d.answer_id=t.answer_id
    WHERE q.room=? ORDER BY q.id DESC LIMIT 1
  `).get(room);
  if (!previous?.pending_ids && !previous?.pending_body) return null;
  return {
    answerId: previous.answer_id,
    body: previous.pending_body,
    ids: JSON.parse(previous.pending_ids ?? '[]')
  };
}

function processDirectMessage(room, questionId, text, pending) {
  const action = directMessage(text, friends, pending);
  if (!action) return;

  let messageId = null;
  if (action.recipient) {
    messageId = database.prepare('INSERT INTO messages(room,body,sent) VALUES(?,?,?)')
      .run(action.recipient.id, action.body, Date.now()).lastInsertRowid;
  }
  const answerId = saveAnswer(room, questionId, action.reply);
  database.prepare('INSERT INTO raon_dm(answer_id,message_id,pending_body,pending_ids) VALUES(?,?,?,?)')
    .run(answerId, messageId, action.pendingBody ?? null, action.pendingIds ? JSON.stringify(action.pendingIds) : null);
}

function saveMessage(data, rooms, agentId) {
  const { room, requestId, text, file } = data;
  check(typeof requestId === 'string' && /^[a-f0-9-]{36}$/.test(requestId), '전송 ID를 확인해 주세요.');
  check(typeof text === 'string' && text.length <= 3000 && (text.trim() || file), '메시지를 확인해 주세요.');
  check(room === agentId || friends.some(friend => friend.id === room) ||
    rooms.some(channel => channel.id === room && channel.joined), '참여 중인 대화를 선택해 주세요.');
  if (file) {
    check(typeof file.name === 'string' && file.name.length > 0 && typeof file.content === 'string', '첨부 파일을 확인해 주세요.');
  }
  const bytes = file ? Buffer.from(file.content, 'base64') : null;
  check(!bytes || bytes.length <= 4194304, '파일은 4MB까지 첨부할 수 있어요.');
  const insert = database.prepare(`
    INSERT INTO messages(room, request_id, body, sent, filename, attachment)
    VALUES(?,?,?,?,?,?) ON CONFLICT(request_id) DO NOTHING
  `);
  // 질문부터 저장해 네트워크 오류나 새로고침 뒤에도 같은 질문을 재시도할 수 있다.
  let stale = false;
  transaction(() => {
    const pending = room === agentId ? pendingDirectMessage(room) : null;
    // 다른 탭에서 이미 답한 선택지를 새 요청에 적용하지 않는다.
    if (data.promptId !== undefined && data.promptId !== (pending?.answerId ?? null)) {
      stale = true;
      return;
    }
    const result = insert.run(room, requestId, text.trim(), Date.now(), file?.name ?? null, bytes);
    if (result.changes && room === agentId && text.trim()) {
      database.prepare('INSERT INTO raon_turns(question_id) VALUES(?)').run(result.lastInsertRowid);
      // 요청, DM, 완료 응답을 함께 저장해 재전송 시 중복 발송을 막는다.
      processDirectMessage(room, result.lastInsertRowid, text.trim(), pending);
    }
  });
  if (stale) return { stale };
  return database.prepare('SELECT id FROM messages WHERE room=? AND request_id=?').get(room, requestId);
}

const generating = new Set();

async function answerQuestion(server, id, response) {
  const room = 'raon-' + server;
  const question = database.prepare(`
    SELECT m.body, t.answer_id FROM raon_turns t JOIN messages m ON m.id=t.question_id
    WHERE m.room=? AND t.question_id=?
  `).get(room, id);
  check(question, '질문을 찾을 수 없어요.');
  const saved = database.prepare('SELECT id, room, body, agent, sent FROM messages WHERE id=?');
  if (question.answer_id) return json(response, 200, { answer: saved.get(question.answer_id) });
  check(!generating.has(room), '이 대화에서 답변을 작성 중입니다. 잠시 후 다시 시도해 주세요.');

  // 같은 서버에서 완료한 RAON 대화만 문맥에 포함한다.
  const history = database.prepare(`
    SELECT q.body AS question, a.body AS answer FROM raon_turns t
    JOIN messages q ON t.question_id=q.id JOIN messages a ON t.answer_id=a.id
    WHERE q.room=? AND q.id<? AND NOT EXISTS (
      SELECT 1 FROM raon_dm d WHERE d.answer_id=t.answer_id
    )
    ORDER BY q.id DESC LIMIT 10
  `).all(room, id).reverse();
  const context = {};
  if (/친구|온라인|접속/.test(question.body)) context.online = friends.filter(f => f.online).map(f => f.name);
  if (/채널|통화방/.test(question.body)) context.channels = channels(server).filter(c => c.joined).map(c => c.name);

  generating.add(room);
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  try {
    const answer = await streamAnswer(question.body, history, context, delta => {
      response.write(JSON.stringify({ delta }) + '\n');
    });
    // 답변이 완성된 뒤에만 짧은 트랜잭션으로 저장한다.
    let answerId;
    transaction(() => {
      answerId = saveAnswer(room, id, answer);
    });
    response.end(JSON.stringify({ answer: saved.get(answerId) }) + '\n');
  } catch (error) {
    const message = error.publicMessage || '답변을 저장하지 못했어요.';
    response.end(JSON.stringify({ error: message }) + '\n');
  } finally {
    generating.delete(room);
  }
}

function update(server, route, data) {
  const rooms = channels(server);
  switch (route) {
    case '/api/messages':
      return saveMessage(data, rooms, 'raon-' + server);
    case '/api/join': {
      const channel = rooms.find(item => item.id === data.id);
      check(channel, '채널을 찾을 수 없어요.');
      database.prepare('UPDATE channels SET joined=1, members=members+1 WHERE server=? AND name=? AND joined=0')
        .run(server, channel.name);
      return { id: channel.id };
    }
    case '/api/channels': {
      const name = String(data.name ?? '').trim().normalize();
      check(name && name.length <= 24, '채널 이름은 1~24자로 입력해 주세요.');
      const result = seed.run(server, name, 1, 1);
      check(result.changes, '이미 있는 채널이에요. 다른 이름을 입력해 주세요.');
      return { id: 'channel-' + result.lastInsertRowid };
    }
    case '/api/settings': {
      const nickname = String(data.nickname ?? '').trim();
      check(nickname && nickname.length <= 16, '표시 이름은 1~16자로 입력해 주세요.');
      database.prepare('UPDATE settings SET nickname=?, muted=?, deafened=?, timestamps=? WHERE id=1')
        .run(nickname, Number(!!data.muted), Number(!!data.deafened), Number(!!data.timestamps));
      return {};
    }
    default:
      throw Object.assign(new Error('경로를 찾을 수 없어요.'), { status: 404 });
  }
}

const files = {
  '/index.html': 'text/html; charset=utf-8',
  '/styles.css': 'text/css; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/leedokyeum.jpg': 'image/jpeg'
};

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function handle(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  const host = request.headers.host;
  if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host) ||
      (request.headers.origin && request.headers.origin !== 'http://' + host)) {
    return json(response, 403, { error: '로컬 주소에서 접속해 주세요.' });
  }

  const url = new URL(request.url, 'http://' + host);
  const route = url.pathname === '/' ? '/index.html' : url.pathname;
  if (request.method === 'GET' && Object.hasOwn(files, route)) {
    response.setHeader('Content-Type', files[route]);
    return response.end(fs.readFileSync(path.join(__dirname, route.slice(1))));
  }

  const server = Number(url.searchParams.get('server'));
  check(Number.isInteger(server) && servers[server], '서버를 확인해 주세요.');
  if (request.method === 'GET' && route === '/api/state') {
    return json(response, 200, state(server));
  }

  if (request.method === 'GET' && route === '/api/file') {
    const file = database.prepare('SELECT filename, attachment FROM messages WHERE id=?').get(url.searchParams.get('id'));
    if (!file?.filename) return json(response, 404, { error: '파일을 찾을 수 없어요.' });
    response.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename)
    });
    return response.end(file.attachment);
  }

  if (request.method !== 'POST') return json(response, 404, {});
  check(request.headers['content-type'] === 'application/json', '요청 형식을 확인해 주세요.');
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    check(body.length <= 5800000, '파일은 4MB까지 첨부할 수 있어요.');
  }
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    check(false, '요청 내용을 확인해 주세요.');
  }
  check(data && typeof data === 'object', '요청 내용을 확인해 주세요.');
  if (route === '/api/answer') {
    check(Number.isSafeInteger(data.id), '질문 번호를 확인해 주세요.');
    return answerQuestion(server, data.id, response);
  }
  const result = update(server, route, data);
  if (route === '/api/settings') return json(response, 200, { settings: settings() });
  json(response, 200, { ...result, state: state(server) });
}

http.createServer((request, response) => {
  handle(request, response).catch(error => {
    if (!error.status) console.error(error);
    json(response, error.status || 500, { error: error.status ? error.message : '데이터베이스에 접근할 수 없어요.' });
  });
}).listen(port, '127.0.0.1', () => console.log('Concord http://127.0.0.1:' + port));


const $ = selector => document.querySelector(selector);
const titles = {
  friends: '친구', online: '온라인 친구', messages: '메시지',
  channels: '참여 중인 채널', explore: '공개 채널 탐색', search: '통합 검색'
};
const filters = {
  friends: '친구 이름 검색', online: '온라인 친구 검색', messages: '대화 상대 또는 메시지 검색',
  channels: '내 채널 검색', explore: '공개 채널 검색', search: '친구, 채널, 메시지 검색'
};
const drafts = new Map();
const pendingAnswers = new Map();
const answerErrors = new Map();
const filter = $('#filter');
const publicSearch = $('#public-search');
const input = $('#message');
const homeHint = input.placeholder;
const workspace = $('.workspace');
const form = $('.composer');
const headerAction = $('#header-action');
let server = 0;
let data;
let agent;
let room;
let voiceChannelId = null;
let page = 'home';
let previous;
let noticeTimer;

function notice(text) {
  const box = $('#notice');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { box.hidden = true; }, 5000);
}

async function request(route, body, target = server) {
  const options = body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : {};
  const response = await fetch('/api/' + route + '?server=' + target, {
    ...options, signal: AbortSignal.timeout(10000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function applyState(state, target) {
  data = state;
  server = target;
  agent = { id: 'raon-' + server, name: 'RAON 에이전트' };
  data.rooms = [agent, ...data.friends, ...data.channels];
  for (const item of data.rooms) item.messages = [];
  const byId = new Map(data.rooms.map(item => [item.id, item]));
  for (const message of data.messages) byId.get(message.room)?.messages.push(message);
  drawSidebar();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  if (name === 'chevron') svg.classList.add('chevron');
  use.setAttribute('href', '#' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

function portrait(item) {
  if (item.avatar) return element('span', 'avatar ' + item.avatar);
  if ('online' in item) return '';
  const tile = element('span', 'tile');
  tile.append(icon(item === agent ? 'spark' : 'voice'));
  return tile;
}

function sidebarRow(item) {
  const row = element('button', 'row');
  row.dataset.room = item.id;
  if ('online' in item) {
    row.append(portrait(item), item.name, icon('chat'));
    row.onclick = () => openRoom(item);
  } else {
    row.append(icon('voice'), element('span', 'name', item.name), element('span', 'count', item.members));
    row.onclick = () => {
      voiceChannelId = item.id;
      showParticipant();
    };
  }
  return row;
}

function drawSidebar() {
  $('#server-name').textContent = data.servers[server];
  $('#servers').replaceChildren(...data.servers.map((name, index) => {
    const button = element('button', '');
    button.append($('.workspace .logo').cloneNode(true), name);
    button.setAttribute('aria-pressed', index === server);
    button.onclick = async () => {
      popover(workspace, false);
      if (index === server) return;
      try {
        $('.shell').inert = true;
        const next = await request('state', null, index);
        applyState(next, index);
        history.replaceState(null, '', '?server=' + server);
        showPage('home');
      } catch {
        notice('서버를 불러오지 못했어요. 다시 선택해 주세요.');
      } finally {
        $('.shell').inert = false;
      }
    };
    return button;
  }));
  const online = data.friends.filter(friend => friend.online);
  $('#online-count').textContent = online.length;
  $('#activity-label').textContent = online[0].name + ' 외 ' + (online.length - 1) + '명이 활동 중입니다.';
  $('#online').replaceChildren(...online.slice(0, 3).map(sidebarRow));
  $('#joined').replaceChildren(...data.channels.filter(item => item.joined).map(sidebarRow));
  showParticipant();
  $('#nickname').textContent = data.settings.nickname;
  for (const button of document.querySelectorAll('[data-toggle]')) {
    button.setAttribute('aria-pressed', !!data.settings[button.dataset.toggle]);
  }
}

// 통화방 표시는 현재 열어 둔 대화와 독립적으로 관리한다.
function showParticipant() {
  const list = $('#joined');
  list.querySelector('.participant')?.remove();
  const row = list.querySelector('[data-room="' + voiceChannelId + '"]');
  if (!row) return;

  const { nickname, muted, deafened } = data.settings;
  const profile = element('div', 'participant');
  const label = element('span', 'participant-label');
  label.append(element('span', 'name', nickname + ' (나)'));
  for (const [name, status] of [['mic', muted], ['headphones', deafened]]) {
    if (!status) continue;
    const indicator = element('span', 'silenced');
    indicator.title = name === 'mic' ? '마이크 음소거' : '헤드셋 음소거';
    indicator.append(icon(name));
    label.append(indicator);
  }
  const leave = element('button', 'leave', '×');
  leave.title = '통화방 나가기';
  leave.setAttribute('aria-label', leave.title);
  leave.onclick = () => {
    voiceChannelId = null;
    profile.remove();
    row.focus({ preventScroll: true });
  };
  profile.append(label, leave);
  row.after(profile);

  // 긴 채널 목록에서도 참가자만 보이도록 목록 내부에서 스크롤한다.
  const bounds = list.getBoundingClientRect();
  const above = row.getBoundingClientRect().top - bounds.top;
  const below = profile.getBoundingClientRect().bottom - bounds.bottom;
  list.scrollTop += Math.min(0, above) + Math.max(0, below);
}

function markActive() {
  document.querySelectorAll('[aria-current]').forEach(node => node.removeAttribute('aria-current'));
  let section = page;
  if (page === 'online') section = 'friends';
  if (page === 'chat') {
    section = room === agent ? 'home' : 'members' in room ? 'channels' : 'messages';
    const row = document.querySelector('[data-room="' + room.id + '"]');
    if (row) {
      row.setAttribute('aria-current', 'page');
      if (row.parentElement.id === 'joined') {
        const list = row.parentElement;
        list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      }
    }
  }
  document.querySelectorAll('.shortcuts [data-page="' + section + '"], .row[data-page="' + section + '"]')
    .forEach(button => button.setAttribute('aria-current', 'page'));
}

function showPage(next, query = '', item = agent) {
  // 전송 대기 중에는 새로고침해도 선택지와 취소 버튼이 보이게 한다.
  if (next === 'home' && data.dmPrompt) next = 'chat';
  page = next;
  room = item;
  const listing = Object.hasOwn(titles, page);
  $('#welcome').hidden = page !== 'home';
  $('header').hidden = page === 'home';
  $('#directory').hidden = !listing;
  $('#thread').hidden = page !== 'chat';
  $('#thread').classList.toggle('ai-thread', room === agent);
  form.hidden = listing || room.joined === 0;
  $('#heading').textContent = listing ? titles[page] : room.name;
  headerAction.hidden = true;
  publicSearch.value = page === 'explore' ? query : '';
  filter.value = query;
  if (listing) {
    filter.placeholder = filters[page];
    filter.setAttribute('aria-label', filters[page]);
    if (page === 'channels') action('채널 만들기', () => openDialog('create-channel'));
    if (page === 'friends') action('온라인 친구', () => showPage('online'));
    if (page === 'online') action('전체 친구', () => showPage('friends'));
    drawResults();
  } else {
    input.value = drafts.get(room.id)?.text || '';
    input.placeholder = page === 'home' ? homeHint : room === agent ? 'RAON에게 물어보세요' : '메시지 보내기';
    if (room === agent && data.dmPrompt) {
      const ids = data.dmPrompt.ids;
      if (ids.length > 1) input.placeholder = '친구 이름 또는 번호 입력';
      else if (ids.length === 1) input.placeholder = data.friends.find(friend => friend.id === ids[0])?.name + '에게 보낼 메시지';
      else input.placeholder = '받는 친구 이름 입력';
    }
    form.querySelector('.send').disabled = pendingAnswers.has(room.id);
    drawAttachment();
    if (page === 'chat') drawThread();
  }
  markActive();
  if (matchMedia('(max-width: 840px)').matches && document.activeElement !== publicSearch) window.scrollTo(0, 0);
}

function action(label, handler) {
  headerAction.hidden = false;
  headerAction.textContent = label;
  headerAction.onclick = handler;
}

function openRoom(item) {
  if (page !== 'chat') previous = { page, query: filter.value };
  showPage('chat', '', item);
}

function drawResults() {
  const query = filter.value.trim().toLowerCase();
  const results = $('#results');
  results.replaceChildren();
  if (page === 'explore') publicSearch.value = filter.value;
  let rows = data.rooms;
  if (page === 'friends') rows = data.friends;
  if (page === 'online') rows = data.friends.filter(friend => friend.online);
  if (page === 'channels') rows = data.channels.filter(channel => channel.joined);
  if (page === 'explore') rows = [...data.channels].sort((a, b) => b.members - a.members);
  if (page === 'messages') {
    rows = data.rooms.filter(item => item.messages.length)
      .sort((a, b) => b.messages.at(-1).id - a.messages.at(-1).id);
  }
  for (const item of rows) {
    const searchChat = page === 'messages' || page === 'search';
    const hit = searchChat && item.messages.findLast(message =>
      (message.body + ' ' + (message.filename || '')).toLowerCase().includes(query));
    if (!item.name.toLowerCase().includes(query) && !hit) continue;
    const row = element('button', 'result');
    const info = element('span', 'details');
    let detail = 'RAON과 대화하기';
    if ('online' in item) detail = item.online ? '온라인' : '오프라인';
    if ('members' in item) detail = (item.joined ? '참여 중' : '공개 채널') + ' · ' + item.members + '명';
    if (hit && (query || page === 'messages')) detail = hit.body || hit.filename;
    info.append(element('strong', '', item.name), element('small', '', detail));
    row.append(portrait(item), info, icon('chevron'));
    row.onclick = () => openRoom(item);
    results.append(row);
  }
  if (!results.children.length) {
    const empty = page === 'messages' && !query ? '친구나 채널에서 대화를 시작해 보세요.' : '검색 결과가 없습니다.';
    results.append(element('p', 'empty', empty));
  }
  results.scrollTop = 0;
}

function dmChoices(prompt) {
  const group = element('div', 'dm-choices');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', '메시지 받을 친구 선택');
  function addChoice(label, text) {
    const button = element('button', '', label);
    button.type = 'button';
    button.disabled = pendingAnswers.has(room.id);
    button.onclick = () => submitMessage({ text, requestId: crypto.randomUUID() }, true);
    group.append(button);
  }
  if (prompt.ids.length > 1) {
    prompt.ids.forEach((id, index) => {
      const friend = data.friends.find(item => item.id === id);
      if (friend) addChoice((index + 1) + '. ' + friend.name, (index + 1) + '번');
    });
  }
  addChoice('취소', '취소');
  return group;
}

function drawThread() {
  const thread = $('#thread');
  thread.replaceChildren();
  if (room.joined === 0) {
    action('참여하기', () => changeChannel('join', { id: room.id }));
    thread.append(element('p', 'empty', room.members + '명이 참여 중입니다. 채널에 참여해 대화를 시작하세요.'));
    return;
  }
  if (!room.messages.length) thread.append(element('p', 'empty', '첫 메시지를 보내 보세요.'));
  for (const message of room.messages) {
    if (message.agent) {
      const answer = answerBlock(message.body);
      if (message.id === data.dmPrompt?.answerId) answer.append(dmChoices(data.dmPrompt));
      const recipient = data.friends.find(friend => friend.id === message.dmRoom);
      if (recipient) {
        const open = element('button', 'open-dm', 'DM 열기');
        open.prepend(icon('chat'));
        open.onclick = () => openRoom(recipient);
        answer.append(open);
      }
      thread.append(answer);
      continue;
    }
    const entry = element('div', 'message mine');
    if (room !== agent) {
      const sender = data.settings.nickname;
      const sent = new Date(message.sent).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
      entry.append(element('small', '', data.settings.timestamps ? sender + ' · ' + sent : sender));
    }
    const bubble = element('div', 'bubble', message.body);
    if (message.filename) {
      const link = element('a', '', message.filename);
      link.href = '/api/file?id=' + message.id;
      link.download = message.filename;
      bubble.append(link);
    }
    entry.append(bubble);
    thread.append(entry);
    if (message.unanswered) thread.append(pendingBlock(message));
  }
  thread.scrollTop = thread.scrollHeight;
}

// 모델이 반환한 HTML은 실행하지 않고 필요한 서식만 DOM 요소로 만든다.
function inlineText(parent, line) {
  for (const part of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
    if (part.startsWith('**') && part.endsWith('**')) parent.append(element('strong', '', part.slice(2, -2)));
    else if (part.startsWith('`') && part.endsWith('`')) parent.append(element('code', '', part.slice(1, -1)));
    else parent.append(part);
  }
}

function formatAnswer(container, text) {
  let code;
  let list;
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith('```')) {
      list = null;
      if (code) code = null;
      else {
        code = element('pre', '');
        container.append(code);
      }
      continue;
    }
    if (code) {
      code.append(line + '\n');
      continue;
    }
    const bullet = line.match(/^\s*([-*+] |\d+\. )(.+)/);
    if (bullet) {
      const tag = /^\d/.test(bullet[1]) ? 'ol' : 'ul';
      if (list?.localName !== tag) {
        list = element(tag, '');
        container.append(list);
      }
      const item = element('li', '');
      inlineText(item, bullet[2]);
      list.append(item);
      continue;
    }
    list = null;
    if (!line.trim()) continue;
    const heading = line.match(/^#{1,6}\s+(.+)/);
    const block = element(heading ? 'h3' : 'p', '');
    inlineText(block, heading ? heading[1] : line);
    container.append(block);
  }
}

function answerBlock(text) {
  const entry = element('article', 'answer');
  const label = element('strong', 'agent-name');
  label.append(icon('spark'), 'RAON');
  const content = element('div', 'answer-body');
  if (text) formatAnswer(content, text);
  entry.append(label, content);
  return entry;
}

function pendingBlock(question) {
  const entry = answerBlock();
  entry.dataset.question = question.id;
  const body = entry.querySelector('.answer-body');
  const pending = pendingAnswers.get(question.room);
  if (pending?.id === question.id) {
    body.classList.add('streaming');
    body.textContent = pending.text || '답변을 작성하고 있어요…';
  } else {
    const reason = answerErrors.get(question.id) || '아직 답변을 받지 못했어요.';
    const retry = element('button', 'retry', '다시 시도');
    retry.disabled = !!pending;
    retry.onclick = () => askRaon(question);
    body.append(element('span', 'error', reason), retry);
  }
  return entry;
}

async function receiveAnswer(id, target, onDelta) {
  const response = await fetch('/api/answer?server=' + target, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }), signal: AbortSignal.timeout(130000)
  });
  let buffer = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.answer || event.error) return event;
      if (event.delta) onDelta(event.delta);
    }
  }
  if (buffer) return JSON.parse(buffer);
  throw new Error('답변 스트림이 종료됐습니다.');
}

async function askRaon(question) {
  const target = server;
  const key = question.room;
  if (pendingAnswers.has(key)) return;
  const pending = { id: question.id, text: '' };
  pendingAnswers.set(key, pending);
  answerErrors.delete(question.id);
  form.querySelector('.send').disabled = true;
  drawThread();
  const thread = $('#thread');
  const atBottom = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 60;
  try {
    const result = await receiveAnswer(question.id, target, delta => {
      pending.text += delta;
      if (page !== 'chat' || room.id !== key) return;
      const body = thread.querySelector('.streaming');
      if (!body) return;
      const follow = atBottom();
      body.textContent = pending.text;
      if (follow) thread.scrollTop = thread.scrollHeight;
    });
    if (result.error) answerErrors.set(question.id, result.error);
    // 대기 중 DM으로 이동하거나 다른 메시지를 보내도 해당 대화에만 답변을 붙인다.
    if (result.answer && server === target) {
      const index = agent.messages.findIndex(item => item.id === question.id);
      if (index >= 0 && agent.messages[index].unanswered) {
        agent.messages[index].unanswered = 0;
        agent.messages.splice(index + 1, 0, result.answer);
      }
    }
  } catch {
    answerErrors.set(question.id, '서버에서 답변을 받지 못했어요.');
  } finally {
    pendingAnswers.delete(key);
    if (room.id === key) {
      form.querySelector('.send').disabled = false;
      if (page === 'chat') {
        const follow = atBottom();
        const offset = thread.scrollTop;
        drawThread();
        if (!follow) thread.scrollTop = offset;
      }
    } else if (page === 'messages' || page === 'search') drawResults();
  }
}

function popover(button, open) {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  panel.hidden = !open;
  button.setAttribute('aria-expanded', open);
}

for (const button of [workspace, $('#emoji')]) {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  button.onclick = () => popover(button, panel.hidden);
  document.addEventListener('click', event => {
    if (!button.contains(event.target) && !panel.contains(event.target)) popover(button, false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      popover(button, false);
      button.focus();
    }
  });
}

function openDialog(id) {
  const dialog = document.getElementById(id);
  const fields = dialog.querySelector('form').elements;
  if (id === 'settings') {
    fields.nickname.value = data.settings.nickname;
    for (const box of dialog.querySelectorAll('[type=checkbox]')) {
      box.checked = !!data.settings[box.name];
    }
  } else {
    fields.channel.value = '';
  }
  dialog.querySelector('input').setCustomValidity('');
  dialog.showModal();
}

async function changeChannel(route, body) {
  const dialog = $('#create-channel');
  const field = dialog.querySelector('input');
  try {
    $('.shell').inert = true;
    dialog.querySelector('.pill').disabled = true;
    const result = await request(route, body);
    applyState(result.state, server);
    dialog.close();
    openRoom(data.channels.find(item => item.id === result.id));
  } catch (error) {
    if (dialog.open) {
      field.setCustomValidity(error.message);
      field.reportValidity();
    } else notice('채널에 참여하지 못했어요. 다시 시도해 주세요.');
  } finally {
    $('.shell').inert = false;
    dialog.querySelector('.pill').disabled = false;
  }
}

async function saveSettings(settings) {
  const dialog = $('#settings');
  try {
    $('.shell').inert = true;
    dialog.querySelector('.pill').disabled = true;
    const result = await request('settings', settings);
    data.settings = result.settings;
    drawSidebar();
    markActive();
    if (page === 'chat') drawThread();
    dialog.close();
    notice('설정을 저장했어요.');
  } catch {
    const field = dialog.querySelector('input');
    if (dialog.open) {
      field.setCustomValidity('설정을 저장하지 못했어요. 다시 시도해 주세요.');
      field.reportValidity();
      field.setCustomValidity('');
    } else notice('설정을 저장하지 못했어요. 다시 시도해 주세요.');
  } finally {
    $('.shell').inert = false;
    dialog.querySelector('.pill').disabled = false;
  }
}

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('[type=button]').onclick = () => dialog.close();
  const field = dialog.querySelector('input');
  field.oninput = () => field.setCustomValidity('');
  dialog.onsubmit = event => {
    event.preventDefault();
    if (!field.value.trim()) {
      field.setCustomValidity('이름을 입력해 주세요.');
      field.reportValidity();
      return;
    }
    if (dialog.id === 'create-channel') {
      changeChannel('channels', { name: field.value.trim() });
    } else {
      const values = { nickname: field.value.trim() };
      for (const box of dialog.querySelectorAll('[type=checkbox]')) values[box.name] = box.checked;
      saveSettings(values);
    }
  };
}

for (const button of document.querySelectorAll('button[aria-label]')) button.title = button.getAttribute('aria-label');
for (const button of document.querySelectorAll('[data-dialog]')) button.onclick = () => openDialog(button.dataset.dialog);
for (const button of document.querySelectorAll('[data-toggle]')) {
  const key = button.dataset.toggle;
  button.onclick = () => saveSettings({ ...data.settings, [key]: !data.settings[key] });
}
for (const button of document.querySelectorAll('[data-page]')) {
  button.onclick = () => {
    if (button.matches('.sidebar [data-page="home"], .emblem') && agent.messages.length) {
      openRoom(agent);
      input.focus({ preventScroll: true });
      return;
    }
    showPage(button.dataset.page);
    if (page === 'search') filter.focus();
    if (page === 'home') input.focus({ preventScroll: true });
  };
}

$('#back').onclick = () => {
  if (page === 'chat' && previous) showPage(previous.page, previous.query);
  else showPage('home');
};
filter.oninput = drawResults;
publicSearch.onfocus = () => showPage('explore', publicSearch.value);
publicSearch.oninput = () => {
  if (page !== 'explore') return showPage('explore', publicSearch.value);
  filter.value = publicSearch.value;
  drawResults();
};
publicSearch.onkeydown = event => {
  if (event.key === 'Enter') filter.focus();
};

// 대화방을 이동하거나 저장에 실패해도 작성 중인 내용과 첨부는 유지한다.
function editDraft(file) {
  drafts.set(room.id, { text: input.value, file, requestId: crypto.randomUUID() });
  drawAttachment();
}

function drawAttachment() {
  const file = drafts.get(room.id)?.file;
  $('#attachment').hidden = !file;
  $('#attachment span').textContent = file?.name || '';
}

input.oninput = () => editDraft(drafts.get(room.id)?.file);
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing && !event.shiftKey && event.keyCode !== 229) {
    event.preventDefault();
    form.requestSubmit();
  }
};
$('#attach').onclick = () => $('#file').click();
$('#file').onchange = event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  if (file.size > 4194304) return notice('파일은 4MB까지 첨부할 수 있어요.');
  editDraft(file);
};
$('#attachment button').onclick = () => editDraft(null);
for (const emoji of ['😀', '😂', '🥹', '👍', '❤️', '🎉', '🔥', '👀']) {
  const button = element('button', '', emoji);
  button.type = 'button';
  button.onclick = () => {
    input.setRangeText(emoji, input.selectionStart, input.selectionEnd, 'end');
    input.oninput();
    popover($('#emoji'), false);
    input.focus();
  };
  $('#emojis').append(button);
}

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, content: reader.result.split(',')[1] });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

form.onsubmit = event => {
  event.preventDefault();
  submitMessage(drafts.get(room.id));
};

async function submitMessage(draft, choice = false) {
  if (pendingAnswers.has(room.id) || $('.shell').inert) return;
  if (!draft || (!draft.text.trim() && !draft.file)) return;
  const id = room.id;
  $('.shell').inert = true;
  try {
    const file = draft.file ? await readFile(draft.file) : null;
    const promptId = room === agent ? data.dmPrompt?.answerId ?? null : undefined;
    const result = await request('messages', { room: id, text: draft.text, file, requestId: draft.requestId, promptId });
    $('#notice').hidden = true;
    if (!choice && !result.stale) drafts.delete(id);
    applyState(result.state, server);
    openRoom(data.rooms.find(item => item.id === id));
    if (result.stale) return notice('전송 요청이 바뀌었어요. 최신 대화를 확인해 주세요.');
    if (room === agent && draft.text.trim()) {
      const question = agent.messages.find(message => message.id === result.id);
      if (question?.unanswered) askRaon(question);
    }
  } catch {
    notice('메시지를 저장하지 못했어요. 입력 내용은 유지됩니다. 다시 보내 주세요.');
  } finally {
    $('.shell').inert = false;
    input.focus({ preventScroll: true });
  }
}

async function start() {
  $('.shell').inert = true;
  try {
    const selected = Number(new URLSearchParams(location.search).get('server'));
    const target = Number.isInteger(selected) && selected >= 0 ? selected : 0;
    applyState(await request('state', null, target), target);
    showPage('home');
    $('.shell').inert = false;
  } catch {
    $('#welcome').replaceChildren(element('p', 'empty', 'Concord 폴더에서 node server.js를 실행해 주세요.'));
    const retry = element('button', 'pill', '다시 연결');
    retry.onclick = () => location.reload();
    $('#welcome').append(retry);
    form.hidden = true;
    $('.shell').inert = false;
    $('.rail').inert = true;
    $('.sidebar').inert = true;
  }
}

if (location.protocol === 'file:') location.replace('http://127.0.0.1:4173/');
else start();


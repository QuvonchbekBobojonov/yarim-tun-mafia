import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import WebSocket from 'ws';
import { openServer } from '../server/index.js';
import { PHASE_MS } from '../server/game.js';
import { groupAnnouncements, openGroupAnnouncements } from '../server/group-announcements.js';
import { WEBHOOK_PATH, webhookSecret } from '../server/telegram.js';

test('authenticated private /start replies once with a Mini App button and retries a failed send', async t => {
  const botToken = 'test-telegram-token';
  const origin = 'https://game.example.com';
  const sent = [];
  let fail = false;
  const app = openServer({
    origin, botToken, botUsername: 'test_bot', database: ':memory:', production: true,
    async sendTelegram(method, body) {
      assert.equal(method, 'sendMessage');
      if (fail) throw new Error('Transient connection failure');
      sent.push(body);
    }
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(app.close);

  function post(update, secret = webhookSecret(botToken)) {
    return fetch('http://127.0.0.1:' + app.server.address().port + WEBHOOK_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify(update)
    });
  }

  const message = { chat: { type: 'private', id: 5000 }, text: '/start' };
  assert.equal((await post({ update_id: 1, message }, 'wrong')).status, 403);
  assert.equal((await post({ update_id: 1, message: { ...message, text: '/started' } })).status, 200);
  assert.equal((await post({ update_id: 1, message: { ...message, chat: { type: 'group', id: -5 } } })).status, 200);
  assert.equal(sent.length, 0);

  const deliveries = await Promise.all([post({ update_id: 1, message }), post({ update_id: 1, message })]);
  assert.ok(deliveries.every(delivery => delivery.status === 200));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].chat_id, 5000);
  assert.match(sent[0].text, /Yarim Tun/);
  assert.deepEqual(sent[0].reply_markup.inline_keyboard, [[
    { text: 'O‘yinni ochish', web_app: { url: origin } }
  ], [{ text: 'Guruhga qo‘shish', url: 'https://t.me/test_bot?startgroup=mafia' }]]);

  const next = { update_id: 2, message: { ...message, text: '/start@test_bot payload' } };
  fail = true;
  assert.equal((await post(next)).status, 503);
  fail = false;
  assert.equal((await post(next)).status, 200);
  assert.equal(sent.length, 2);
  for (const [index, text] of ['/help', '/rules@test_bot', '/privacy'].entries()) {
    assert.equal((await post({ update_id: 3 + index, message: { ...message, text } })).status, 200);
  }
  assert.match(sent[2].text, /\/start deb yozing/);
  assert.match(sent[3].text, /Teng ovozda/);
  assert.equal(sent[4].reply_markup.inline_keyboard[0][0].url, origin + '/privacy.html');
});

test('a Telegram topic shares one lobby and receives public announcements from the live round', { timeout: 5000 }, async t => {
  const botToken = 'test-telegram-token';
  const origin = 'https://game.example.com';
  const sent = [];
  let clock = Date.now();
  const app = openServer({
    origin, botToken, botUsername: 'test_bot', database: ':memory:', production: true,
    now: () => clock, rolePicker: max => max - 1, legacyBotUsername: 'legacy_test_bot',
    async sendTelegram(_method, body) { sent.push(body); }
  });
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  t.after(app.close);
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const message = {
    chat: { id: -10033, type: 'supergroup' },
    from: { id: 5000, first_name: 'Aziza', is_bot: false },
    is_topic_message: true,
    message_thread_id: 3,
    text: '/start'
  };
  const webhook = (id, body) => fetch(base + WEBHOOK_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': webhookSecret(botToken) },
    body: JSON.stringify({ update_id: id, message: body })
  });
  await webhook(1, message);
  await webhook(1, message);
  await webhook(2, { ...message, text: '/mafia@other_bot' });
  await webhook(3, { ...message, from: { id: 6000, first_name: 'Otabek' }, text: '/start@legacy_test_bot mafia' });
  await webhook(4, { ...message, message_thread_id: 4, text: '/mafia@test_bot' });
  assert.equal(sent.length, 3);
  assert.equal(sent[0].chat_id, -10033);
  assert.equal(sent[0].message_thread_id, 3);
  assert.equal(sent[2].message_thread_id, 4);
  const button = body => body.reply_markup.inline_keyboard[0][0].url;
  assert.match(button(sent[0]), /^https:\/\/t\.me\/test_bot\?startapp=room_[0-9A-F]{8}&mode=fullscreen$/);
  assert.equal(button(sent[0]), button(sent[1]));
  assert.notEqual(button(sent[0]), button(sent[2]));

  const startParam = new URL(button(sent[0])).searchParams.get('startapp');
  const code = startParam.slice(5);
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  async function connect(id, name, photoUrl) {
    const signed = new URLSearchParams({
      auth_date: String(Math.floor(clock / 1000)),
      start_param: startParam,
      user: JSON.stringify({ id, first_name: name, photo_url: photoUrl })
    });
    signed.sort();
    const payload = [...signed].map(([key, value]) => key + '=' + value).join('\n');
    signed.set('hash', createHmac('sha256', secret).update(payload).digest('hex'));
    const session = await fetch(base + '/api/session', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ initData: signed.toString() })
    });
    assert.equal(session.status, 200);
    const socket = new WebSocket(base.replace('http', 'ws') + '/ws', {
      origin, headers: { cookie: session.headers.get('set-cookie').split(';')[0] }
    });
    await once(socket, 'open');
    return socket;
  }
  async function command(socket, action, matches = () => true) {
    const state = new Promise((resolve, reject) => {
      function onMessage(raw) {
        const event = JSON.parse(raw);
        if (event.type === 'state' && !matches(event.room)) return;
        socket.off('message', onMessage);
        if (event.type === 'error') reject(new Error(event.message));
        else resolve(event.room);
      }
      socket.on('message', onMessage);
    });
    socket.send(JSON.stringify(action));
    return state;
  }

  const member = await connect(6000, 'Otabek');
  const room = await command(member, { type: 'join', code });
  assert.equal(room.group, true);
  assert.equal(room.host, 'tg-5000');
  assert.deepEqual(room.players.map(player => player.name), ['Aziza', 'Otabek']);

  for (let id = 6001; id <= 6003; id++) {
    await command(await connect(id, 'Player ' + id), { type: 'join', code });
  }
  const avatar = 'https://t.me/i/userpic/320/aziza.svg';
  const host = await connect(5000, 'Aziza', avatar);
  const lobby = await command(host, { type: 'join', code });
  assert.equal(lobby.players.find(player => player.id === 'tg-5000').avatar, avatar);
  let state = await command(host, { type: 'start' });
  const begin = sent.at(-1);
  assert.match(begin.text, /Yarim Tun boshlandi.*5 o‘yinchi/);
  assert.match(begin.text, /1-raund: tun boshlandi/);
  assert.equal(button(begin), button(sent[0]));

  async function next(phase) {
    clock += PHASE_MS[state.phase];
    state = await command(host, { type: 'resume', code }, room => room.phase === phase);
    assert.equal(state.phase, phase);
  }
  await next('discussion');
  assert.match(sent.at(-1).text, /Kun boshlandi.*90 soniya/);
  const notices = sent.length;
  await next('voting');
  assert.equal(sent.length, notices + 1);
  assert.match(sent.at(-1).text, /1-raund: ovoz berish boshlandi/);
  assert.match(sent.at(-1).text, /30 soniya qoldi/);
  assert.equal(button(sent.at(-1)), button(sent[0]));
  await command(member, { type: 'vote', round: state.round, deadline: state.deadline, target: 'tg-5000' });
  await next('ended');
  assert.match(sent.at(-1).text, /1-raund yakunlandi\. Aziza o‘yindan chiqdi/);
  assert.match(sent.at(-1).text, /Shahar g‘alaba qildi/);
  state = await command(host, { type: 'rematch' }, room => room.phase === 'night');
  await next('discussion');
  await next('voting');
  await next('night');
  assert.match(sent.at(-1).text, /1-raund yakunlandi\. Hech kim o‘yindan chiqmadi/);
  assert.match(sent.at(-1).text, /2-raund: tun boshlandi/);
  for (const notice of sent.slice(3)) {
    assert.equal(notice.chat_id, -10033);
    assert.equal(notice.message_thread_id, 3);
  }
});

test('a Telegram rate limit delays later announcements in the same topic', async t => {
  const db = new DatabaseSync(':memory:');
  let clock = 1000;
  let fail = true;
  const sent = [];
  const announcements = openGroupAnnouncements(db, async (_method, body) => {
    if (fail) throw Object.assign(new Error('Rate limited'), { status: 429, retryAfter: 4 });
    sent.push(body.text);
  }, () => clock);
  t.after(async () => {
    await announcements.close();
    db.close();
  });
  announcements.enqueue({ id: 'one', groupKey: '-19:3', expires: 20000, body: { text: 'Tun' } });
  announcements.enqueue({ id: 'two', groupKey: '-19:3', expires: 10000, body: { text: 'Ovoz berish', votingDeadline: 10000 } });
  announcements.enqueue({ id: 'expired', groupKey: '-19:3', expires: 4500, body: { text: 'Kechikkan ovoz berish', votingDeadline: 4500 } });
  announcements.flush();
  await setImmediate();

  fail = false;
  clock = 4999;
  announcements.flush();
  await setImmediate();
  assert.deepEqual(sent, []);

  clock = 5000;
  announcements.flush();
  await setImmediate();
  assert.deepEqual(sent, ['Tun', 'Ovoz berish\nOvoz berish uchun 5 soniya qoldi.']);
});

test('a topic receives the voting reminder only during the last ten seconds', async t => {
  const db = new DatabaseSync(':memory:');
  let clock = 1000;
  const sent = [];
  const queue = openGroupAnnouncements(db, async (_method, body) => sent.push(body), () => clock);
  t.after(async () => {
    await queue.close();
    db.close();
  });
  const room = { groupKey: '-19:3', code: 'ABCDEF12', match: 1, deadline: 31000 };
  const notices = groupAnnouncements(room, 'discussion', 2, clock, 'test_bot');
  for (const notice of notices) queue.enqueue(notice);
  queue.flush();
  await setImmediate();
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /30 soniya qoldi/);

  clock = 20999;
  queue.flush();
  await setImmediate();
  assert.equal(sent.length, 1);

  clock = 21000;
  queue.flush();
  await setImmediate();
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, /ovoz berish tugayapti/);
  assert.match(sent[1].text, /10 soniya qoldi/);
  assert.equal(sent[1].message_thread_id, 3);
  assert.deepEqual(sent[1].reply_markup, sent[0].reply_markup);

  clock = 31000;
  queue.enqueue(notices[1]);
  queue.flush();
  await setImmediate();
  assert.equal(sent.length, 2);
});

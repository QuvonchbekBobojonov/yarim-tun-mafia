import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import WebSocket from 'ws';
import { openServer } from '../server/index.js';
import { readTelegram } from '../server/auth.js';
import { PHASE_MS } from '../server/game.js';

const origin = 'http://localhost:4173';

async function gameFixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'yarim-tun-test-'));
  let clock = Date.now();
  let app;
  let url;
  const peers = [];
  async function boot() {
    app = openServer({
      origin, production: false, sessionKey: 'test-key', database: join(dir, 'rooms.sqlite'),
      now: () => clock, rolePicker: max => max - 1
    });
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    url = 'http://127.0.0.1:' + app.server.address().port;
  }
  await boot();
  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });

  async function connect(peer) {
    const socket = new WebSocket(url.replace('http', 'ws') + '/ws', { origin, headers: { cookie: peer.cookie } });
    peer.socket = socket;
    peer.state = null;
    peer.error = null;
    socket.on('message', raw => {
      const event = JSON.parse(raw);
      if (event.type === 'state') peer.state = event.room;
      if (event.type === 'error') peer.error = event;
    });
    await once(socket, 'open');
    return peer;
  }

  async function add(index) {
    const response = await fetch(url + '/api/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ nickname: 'Player ' + index })
    });
    assert.equal(response.status, 200);
    const { user } = await response.json();
    const peer = { ...user, cookie: response.headers.get('set-cookie').split(';')[0] };
    peers.push(peer);
    return connect(peer);
  }

  async function waitFor(peer, condition, label) {
    for (let attempt = 0; attempt < 150; attempt += 1) {
      if (condition(peer.state, peer.error)) return peer.state;
      await new Promise(resolve => setTimeout(resolve, 8));
    }
    assert.fail('Timed out: ' + label);
  }

  function send(peer, command) {
    peer.error = null;
    peer.socket.send(JSON.stringify(command));
  }

  async function room(count, durations) {
    const host = await add(1);
    send(host, { type: 'create', requestId: 'first-room', inPerson: Boolean(durations) });
    const first = await waitFor(host, state => state?.phase === 'lobby', 'new room');
    for (let i = 2; i <= count; i += 1) {
      const peer = await add(i);
      send(peer, { type: 'join', code: first.code });
      await waitFor(peer, state => state?.players.length === i, 'join ' + i);
    }
    await waitFor(host, state => state?.players.length === count, 'full lobby');
    if (durations) {
      send(host, { type: 'live-settings', durations });
      await waitFor(host, state => state?.durations?.night === durations.night, 'live room settings');
    }
    send(host, { type: 'start' });
    await Promise.all(peers.map(peer => waitFor(peer, state => state?.phase === 'night', 'start')));
    return first.code;
  }

  async function next(host, code, phase) {
    clock += PHASE_MS[host.state.phase];
    send(host, { type: 'resume', code });
    await waitFor(host, state => state?.phase === phase, 'phase ' + phase);
    await Promise.all(peers.filter(peer => peer.socket.readyState === WebSocket.OPEN)
      .map(peer => waitFor(peer, state => state?.phase === phase, 'broadcast ' + phase)));
  }

  function action(peer, command) {
    send(peer, { ...command, round: peer.state.round, deadline: peer.state.deadline });
  }

  async function choose(peer, type, target) {
    action(peer, { type, target: target.id });
    await waitFor(peer, state => state?.selection === target.id, type + ' ' + target.id);
  }

  async function restart() {
    await app.close();
    await boot();
  }

  return { peers, room, waitFor, send, next, action, choose, connect, restart };
}

test('players join a shared in-person room normally and only the host controls the common timer', async t => {
  const game = await gameFixture(t);
  const code = await game.room(5, { night: 45, discussion: 60, voting: 25 });
  const [host, member] = game.peers;
  assert.equal(member.state.inPerson, true);
  assert.equal(member.state.phaseDuration, 45000);
  assert.equal(member.state.players.filter(player => player.role).length, 1);

  function control(player, type) {
    const { round, phase, deadline } = player.state;
    game.send(player, { type, round, phase, deadline });
  }
  control(member, 'live-pause');
  await game.waitFor(member, (_state, error) => error?.action === 'live-pause', 'member cannot pause');
  control(host, 'live-pause');
  await game.waitFor(member, state => state?.pausedFor === 45000 && state.deadline === null, 'pause broadcast');
  control(host, 'live-extend');
  await game.waitFor(host, state => state?.pausedFor === 60000, 'extra time');
  await game.restart();
  for (const peer of game.peers) {
    await game.connect(peer);
    game.send(peer, { type: 'resume', code });
    await game.waitFor(peer, state => state?.pausedFor === 60000, 'paused room restored');
  }
  control(host, 'live-resume');
  await game.waitFor(host, state => state?.deadline != null && state.phaseDuration === 60000, 'resume timer');
  control(host, 'live-next');
  await game.waitFor(host, state => state?.phase === 'discussion', 'skip night');
  control(host, 'live-next');
  await game.waitFor(member, state => state?.phase === 'voting' && state.phaseDuration === 25000, 'shared voting');
  await game.choose(member, 'vote', host);
  control(host, 'live-next');
  await game.waitFor(member, state => state?.phase === 'ended' && state.winner === 'town', 'vote resolves');
});

test('five players finish a match with a protected target, private investigation, tie, chat and rematch', async t => {
  const game = await gameFixture(t);
  const code = await game.room(5);
  const [mafia, detective, doctor, citizen, other] = game.peers;
  assert.deepEqual(game.peers.map(peer => peer.state.role), ['mafia', 'detective', 'doctor', 'citizen', 'citizen']);
  assert.equal(citizen.state.players.filter(player => player.role).length, 1);
  await game.choose(mafia, 'night', citizen);
  await game.choose(doctor, 'night', citizen);
  await game.choose(detective, 'night', mafia);
  assert.equal(citizen.state.selection, undefined);
  await game.next(mafia, code, 'discussion');
  assert.ok(mafia.state.players.every(player => player.alive));
  assert.equal(detective.state.inspection.mafia, true);
  assert.equal(citizen.state.inspection, undefined);
  game.action(citizen, { type: 'chat', text: 'Qiziq tun bo‘ldi' });
  await game.waitFor(other, state => state?.chat[0]?.text === 'Qiziq tun bo‘ldi', 'chat broadcast');

  await game.restart();
  for (const peer of game.peers) {
    await game.connect(peer);
    game.send(peer, { type: 'resume', code });
    await game.waitFor(peer, state => state?.phase === 'discussion' && state.chat.length === 1, 'restored room');
  }
  assert.equal(detective.state.inspection.mafia, true);
  await game.next(mafia, code, 'voting');
  await game.choose(mafia, 'vote', citizen);
  await game.choose(doctor, 'vote', mafia);
  const revision = doctor.state.revision;
  game.action(doctor, { type: 'vote', target: mafia.id });
  await game.next(mafia, code, 'night');
  assert.equal(mafia.state.event.playerName, undefined);
  assert.equal(mafia.state.revision, revision + 1, 'Repeated ballot did not commit another action');
  assert.equal(mafia.state.round, 2);

  await game.next(mafia, code, 'discussion');
  await game.next(mafia, code, 'voting');
  await game.choose(citizen, 'vote', mafia);
  await game.next(mafia, code, 'ended');
  assert.equal(mafia.state.winner, 'town');
  assert.ok(citizen.state.players.every(player => player.role));
  const oldMatch = mafia.state.match;
  game.send(mafia, { type: 'rematch' });
  await game.waitFor(citizen, state => state?.phase === 'night' && state.match !== oldMatch, 'rematch');
  assert.equal(citizen.state.players.length, 5);
  assert.equal(citizen.state.chat.length, 0);
});

test('ten players complete a Mafia victory and reconnect as a spectator', async t => {
  const game = await gameFixture(t);
  const code = await game.room(10);
  const [boss, detective, doctor, partner, first, second, third, fourth, fifth, sixth] = game.peers;
  assert.equal(partner.state.role, 'mafia');
  assert.equal(boss.state.players.find(player => player.id === partner.id).role, 'mafia');
  assert.equal(detective.state.players.find(player => player.id === partner.id).role, undefined);
  await game.choose(boss, 'night', first);
  await game.choose(partner, 'night', second);
  await game.next(boss, code, 'discussion');
  assert.ok(boss.state.players.every(player => player.alive), 'Mafia tie does not eliminate a player');
  await game.next(boss, code, 'voting');
  await game.choose(boss, 'vote', first);
  await game.next(boss, code, 'night');
  assert.equal(first.state.players.find(player => player.id === first.id).alive, false);
  const closed = once(first.socket, 'close');
  first.socket.close();
  await closed;
  await game.connect(first);
  game.send(first, { type: 'resume', code });
  await game.waitFor(first, state => state?.round === 2, 'reconnect');
  assert.equal(first.state.players.find(player => player.id === first.id).alive, false);
  game.action(first, { type: 'night', target: boss.id });
  await game.waitFor(first, (_state, error) => error?.action === 'night', 'spectator rejected');
  await game.choose(boss, 'night', second);
  await game.choose(partner, 'night', second);
  await game.next(boss, code, 'discussion');
  game.action(first, { type: 'chat', text: 'Spectator' });
  await game.waitFor(first, (_state, error) => error?.action === 'chat', 'spectator chat rejected');
  await game.next(boss, code, 'voting');
  await game.choose(boss, 'vote', third);
  await game.next(boss, code, 'night');
  await game.choose(boss, 'night', fourth);
  await game.next(boss, code, 'discussion');
  await game.next(boss, code, 'voting');
  await game.choose(boss, 'vote', fifth);
  await game.next(boss, code, 'night');
  await game.choose(boss, 'night', sixth);
  await game.next(boss, code, 'ended');
  assert.equal(boss.state.winner, 'mafia');
  assert.equal(doctor.state.players.filter(player => player.alive).length, 4);
});

test('Telegram session authentication validates a signed identity and expiration', () => {
  const token = 'test-bot-token';
  const time = 1_790_000_000_000;
  const values = new URLSearchParams({
    user: JSON.stringify({ id: 1234, first_name: 'Otabek' }),
    start_param: 'room_AABB1234', auth_date: String(time / 1000)
  });
  values.sort();
  const payload = [...values].map(([key, value]) => key + '=' + value).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  values.set('hash', createHmac('sha256', secret).update(payload).digest('hex'));
  assert.deepEqual(readTelegram(values.toString(), token, time), {
    user: { id: 'tg-1234', name: 'Otabek', avatar: undefined }, startParam: 'room_AABB1234'
  });
  assert.equal(readTelegram(values.toString(), token, time + 601_000), null);
  values.set('start_param', 'room_11111111');
  assert.equal(readTelegram(values.toString(), token, time), null);
});

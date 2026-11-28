import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { applyAction, createRoom, GameError, nextDeadline, playerView, tick } from './game.js';
import { newDevUser, readSession, readTelegram, sessionCookie } from './auth.js';
import { groupAnnouncements, openGroupAnnouncements } from './group-announcements.js';
import { callTelegram, installTelegramWebhook } from './telegram.js';

const ROOM_CODE = /^[A-F0-9]{8}$/;
const RETAIN_MS = 24 * 60 * 60 * 1000;

export function openServer(settings) {
  const { origin, botToken, botUsername, production, database, now = Date.now, rolePicker } = settings;
  const sessionKey = settings.sessionKey ?? botToken ?? randomBytes(32);
  const validOrigin = value => value === origin || (!production && value === origin.replace('localhost', '127.0.0.1'));
  if (database !== ':memory:') mkdirSync(dirname(resolve(database)), { recursive: true });
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      updated INTEGER NOT NULL
    );
  `);
  const save = db.prepare(`INSERT INTO rooms (code, state, updated) VALUES (?, ?, ?)
    ON CONFLICT (code) DO UPDATE SET state=excluded.state, updated=excluded.updated`);
  const deleteRoom = db.prepare('DELETE FROM rooms WHERE code = ?');
  const rooms = new Map();
  const timers = new Map();
  const sockets = new Map();
  const presence = new Map();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12kb' }));
  const sendTelegram = settings.sendTelegram ?? ((method, data) => callTelegram(botToken, method, data));
  const announcements = botToken && botUsername ? openGroupAnnouncements(db, sendTelegram, now) : null;
  const pruneTelegram = botToken && botUsername && installTelegramWebhook(app, db, {
    botToken, botUsername, origin, legacyBotUsername: settings.legacyBotUsername,
    groupRoom: openGroupRoom,
    send: sendTelegram
  });
  const server = createServer(app);
  const ws = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  const session = req => readSession(req.headers.cookie, sessionKey);
  const connectedIds = code => new Set([...(presence.get(code)?.values() ?? [])].map(client => client.user.id));
  const send = (socket, data) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
  };

  function broadcast(room) {
    const people = connectedIds(room.code);
    for (const [socket, client] of presence.get(room.code) ?? []) {
      const view = playerView(room, client.user.id, people, now());
      if (view) send(socket, { type: 'state', room: view });
    }
  }

  function persist(room, updated = now(), notices = []) {
    if (notices.length && announcements) {
      db.exec('BEGIN');
      try {
        save.run(room.code, JSON.stringify(room), updated);
        for (const notice of notices) announcements.enqueue(notice);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      announcements.flush();
    } else save.run(room.code, JSON.stringify(room), updated);
    rooms.set(room.code, { room, updated });
    schedule(room);
  }

  function newRoom(user, metadata = {}) {
    let code;
    do {
      code = randomBytes(4).toString('hex').toUpperCase();
    } while (rooms.has(code));
    const room = { ...createRoom(code, user), ...metadata };
    persist(room);
    return room;
  }

  function openGroupRoom(groupKey, user) {
    for (const { room, updated } of rooms.values()) {
      if (room.groupKey !== groupKey || (!presence.has(room.code) && updated < now() - RETAIN_MS)) continue;
      advance(room);
      if (room.phase !== 'ended') return { code: room.code, created: false, open: room.phase === 'lobby' };
    }
    return { code: newRoom(user, { groupKey }).code, created: true, open: true };
  }

  function advance(room, notifyClients = true) {
    let notices;
    const transitioned = announcements && room.groupKey ? (previous, round, at) => {
      notices = groupAnnouncements(room, previous, round, at, botUsername);
    } : undefined;
    if (!tick(room, now(), transitioned)) return false;
    persist(room, rooms.get(room.code)?.updated, notices);
    if (notifyClients) broadcast(room);
    return true;
  }

  function schedule(room) {
    clearTimeout(timers.get(room.code));
    timers.delete(room.code);
    const deadline = nextDeadline(room);
    if (deadline === null) return;
    const timer = setTimeout(() => {
      advance(room);
      if (timers.get(room.code) === timer) schedule(room);
    }, Math.max(1, deadline - now()));
    timer.unref();
    timers.set(room.code, timer);
  }

  function removeRoom(code) {
    clearTimeout(timers.get(code));
    timers.delete(code);
    rooms.delete(code);
    deleteRoom.run(code);
  }

  for (const row of db.prepare('SELECT code, state, updated FROM rooms').all()) {
    if (row.updated < now() - RETAIN_MS) {
      deleteRoom.run(row.code);
      continue;
    }
    const room = JSON.parse(row.state);
    rooms.set(row.code, { room, updated: row.updated });
    if (!advance(room, false)) schedule(room);
  }

  const cleanup = setInterval(() => {
    for (const [code, entry] of rooms) {
      if (!presence.has(code) && entry.updated < now() - RETAIN_MS) removeRoom(code);
    }
    if (pruneTelegram) pruneTelegram();
  }, 60 * 60 * 1000);
  cleanup.unref();

  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.get('/api/config', (_req, res) => res.json({ botUsername, local: !production }));
  app.get('/api/session', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const user = session(req);
    res.json({ user: user ? { id: user.id, name: user.name } : null });
  });
  app.post('/api/session', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!validOrigin(req.headers.origin)) return res.status(403).json({ message: 'So‘rov manbasi tasdiqlanmadi.' });
    const telegram = botToken && readTelegram(req.body?.initData, botToken, now());
    const nickname = typeof req.body?.nickname === 'string' ? req.body.nickname.trim() : '';
    const user = telegram?.user ?? (!production && nickname.length >= 2 && nickname.length <= 28
      ? newDevUser(nickname) : null);
    if (!user) return res.status(401).json({ message: 'Kirish tasdiqlanmadi. Mini App’ni Telegram orqali qayta oching.' });
    res.setHeader('Set-Cookie', sessionCookie(user, sessionKey, production));
    return res.json({ user: { id: user.id, name: user.name }, startParam: telegram?.startParam ?? null });
  });
  app.use(express.static(resolve('dist'), { index: false, maxAge: production ? '1h' : 0 }));
  app.get('/', (_req, res) => res.sendFile(resolve('dist/index.html'), { maxAge: 0 }));

  function detach(socket, client, update = true) {
    if (!client.code) return;
    const code = client.code;
    client.code = null;
    const clients = presence.get(code);
    clients?.delete(socket);
    if (!clients?.size) presence.delete(code);
    const room = rooms.get(code)?.room;
    if (room && update) broadcast(room);
  }

  function attach(socket, client, room) {
    const member = room.players.find(item => item.id === client.user.id);
    if (member && member.avatar !== client.user.avatar) {
      member.avatar = client.user.avatar;
      persist(room, rooms.get(room.code)?.updated);
    }
    if (client.code !== room.code) detach(socket, client);
    if (!presence.has(room.code)) presence.set(room.code, new Map());
    presence.get(room.code).set(socket, client);
    client.code = room.code;
    broadcast(room);
  }

  function handle(socket, client, command) {
    if (!command || typeof command.type !== 'string') throw new GameError('Noma’lum amal.');
    if (command.type === 'home') {
      detach(socket, client);
      return;
    }
    if (command.type === 'create') {
      const creationId = typeof command.requestId === 'string' ? command.requestId.slice(0, 64) : null;
      if (creationId) {
        const existing = [...rooms.values()].find(entry => entry.room.creationId === creationId
          && entry.room.players.some(item => item.id === client.user.id));
        if (existing) {
          attach(socket, client, existing.room);
          return;
        }
      }
      attach(socket, client, newRoom(client.user, { creationId, ...(command.inPerson === true ? { inPerson: true } : {}) }));
      return;
    }
    const joining = command.type === 'join' || command.type === 'resume';
    const code = joining && typeof command.code === 'string' ? command.code.trim().toUpperCase() : client.code;
    const room = ROOM_CODE.test(code ?? '') ? rooms.get(code)?.room : null;
    if (!room) throw new GameError('Xona topilmadi. Kodni tekshiring.');
    advance(room);
    if (command.type === 'resume') {
      if (!room.players.some(item => item.id === client.user.id)) throw new GameError('Bu xonada joyingiz topilmadi.');
    } else {
      if (['night', 'vote', 'chat'].includes(command.type)
        && (command.round !== room.round || command.deadline !== room.deadline)) {
        throw new GameError('Bosqich yakunlandi. Joriy bosqichni tekshiring.');
      }
      const previous = room.phase;
      const at = now();
      if (applyAction(room, client.user, command, at, rolePicker)) {
        const starting = command.type === 'start' || command.type === 'rematch';
        const notices = starting && announcements ? groupAnnouncements(room, previous, room.round, at, botUsername) : [];
        if (room.players.length) persist(room, at, notices);
        else removeRoom(room.code);
      }
    }
    if (joining) attach(socket, client, room);
    else if (command.type === 'leave') {
      for (const [other, viewer] of presence.get(room.code) ?? []) {
        if (viewer.user.id === client.user.id) {
          detach(other, viewer, false);
          send(other, { type: 'left' });
        }
      }
      broadcast(room);
    } else broadcast(room);
  }

  server.on('upgrade', (req, socket, head) => {
    const user = req.url === '/ws' && validOrigin(req.headers.origin) && session(req);
    if (!user) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    ws.handleUpgrade(req, socket, head, client => ws.emit('connection', client, user));
  });

  ws.on('connection', (socket, user) => {
    const client = { user, code: null, alive: true, windowStart: Date.now(), count: 0 };
    sockets.set(socket, client);
    socket.on('pong', () => { client.alive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      detach(socket, client);
      sockets.delete(socket);
    });
    socket.on('message', payload => {
      if (Date.now() - client.windowStart > 5000) {
        client.windowStart = Date.now();
        client.count = 0;
      }
      if (++client.count > 30) return socket.close(1008, 'Too many commands');
      let command;
      try {
        command = JSON.parse(payload.toString());
        handle(socket, client, command);
      } catch (error) {
        if (!(error instanceof GameError || error instanceof SyntaxError)) console.error(error);
        send(socket, {
          type: 'error',
          action: command?.type,
          message: error instanceof GameError ? error.message : 'Amal bajarilmadi. Qayta urinib ko‘ring.'
        });
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const [socket, client] of sockets) {
      if (!client.alive || client.user.expires <= Math.floor(Date.now() / 1000)) socket.terminate();
      else {
        client.alive = false;
        socket.ping();
      }
    }
  }, 25_000);
  heartbeat.unref();

  async function close() {
    clearInterval(heartbeat);
    clearInterval(cleanup);
    for (const timer of timers.values()) clearTimeout(timer);
    for (const socket of sockets.keys()) socket.terminate();
    await new Promise(resolveClose => server.close(resolveClose));
    await announcements?.close();
    db.close();
  }

  return { server, close };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const production = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT ?? 4173);
  const origin = new URL(process.env.PUBLIC_URL ?? 'http://localhost:' + port).origin;
  const botToken = process.env.TELEGRAM_BOT_TOKEN || undefined;
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, '') || undefined;
  if (production && (!botToken || !botUsername || !origin.startsWith('https://'))) {
    throw new Error('Production requires TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and an HTTPS PUBLIC_URL.');
  }
  const { server, close } = openServer({
    origin, botToken, botUsername, production, sessionKey: process.env.SESSION_SECRET || undefined,
    legacyBotUsername: process.env.TELEGRAM_BOT_LEGACY_USERNAME?.replace(/^@/, ''),
    database: process.env.DATABASE_PATH ?? 'data/yarim-tun.sqlite'
  });
  server.listen(port, process.env.HOST ?? (production ? '0.0.0.0' : '127.0.0.1'), () => {
    console.log('Yarim Tun: ' + origin);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => void close());
  }
}

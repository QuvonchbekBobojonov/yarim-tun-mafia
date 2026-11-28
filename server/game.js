import { randomInt } from 'node:crypto';
import { dealRoles, winningTeam } from './roles.js';

export const PHASE_MS = { night: 35_000, discussion: 90_000, voting: 30_000 };
const DAVRA_SECONDS = { night: 60, discussion: 90, voting: 30 };
const MIN_SECONDS = { night: 30, discussion: 15, voting: 10 };
const MAX_CHAT = 60;

export class GameError extends Error {}

function requireGame(condition, message) {
  if (!condition) throw new GameError(message);
}

function player(user) {
  return { id: user.id, name: user.name, avatar: user.avatar, alive: true };
}

export function createRoom(code, user) {
  return {
    code, host: user.id, players: [player(user)], phase: 'lobby', round: 0,
    deadline: null, revision: 0, match: 0, actions: {}, votes: {}, chat: [],
    winner: null, event: null
  };
}

function setPhase(room, phase, at) {
  room.phase = phase;
  const duration = PHASE_MS[phase] ? (room.inPerson ? (room.durations ?? DAVRA_SECONDS)[phase] * 1000 : PHASE_MS[phase]) : 0;
  room.deadline = duration ? at + duration : null;
  if (room.inPerson) {
    room.phaseDuration = duration;
    room.pausedFor = null;
  }
}

function topTarget(ballots) {
  const counts = new Map();
  for (const target of ballots) counts.set(target, (counts.get(target) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  return ranked.length && ranked[0][1] !== ranked[1]?.[1] ? ranked[0][0] : null;
}

function elimination(room, target, kind, at) {
  const out = room.players.find(item => item.id === target && item.alive);
  if (out) out.alive = false;
  room.event = { kind, playerName: out?.name, at };
  const winner = winningTeam(room.players);
  if (winner) {
    room.winner = winner;
    setPhase(room, 'ended', at);
    return true;
  }
  return false;
}

export function tick(room, now, onTransition) {
  let changed = false;
  while (room.deadline !== null && now >= room.deadline) {
    changed = true;
    const at = room.deadline;
    const previous = room.phase;
    const round = room.round;
    if (room.phase === 'night') {
      const active = room.players.filter(item => item.alive);
      const detective = active.find(item => item.role === 'detective');
      const inspected = active.find(item => item.id === room.actions[detective?.id]);
      if (detective && inspected) {
        detective.inspection = { name: inspected.name, mafia: inspected.role === 'mafia', round: room.round };
      }
      const doctor = active.find(item => item.role === 'doctor');
      const target = topTarget(active.filter(item => item.role === 'mafia')
        .map(item => room.actions[item.id]).filter(Boolean));
      const saved = target && target === room.actions[doctor?.id];
      room.actions = {};
      if (!elimination(room, saved ? null : target, 'night', at)) setPhase(room, 'discussion', at);
    } else if (room.phase === 'discussion') {
      setPhase(room, 'voting', at);
    } else if (room.phase === 'voting') {
      const target = topTarget(Object.values(room.votes));
      room.votes = {};
      if (!elimination(room, target, 'vote', at)) {
        room.round += 1;
        setPhase(room, 'night', at);
      }
    } else {
      throw new Error('Unexpected timed game phase');
    }
    onTransition?.(previous, round, at);
  }
  if (changed) room.revision += 1;
  return changed;
}

export function nextDeadline(room) {
  return room.deadline;
}

export function applyAction(room, user, command, now, pick = randomInt) {
  const member = room.players.find(item => item.id === user.id);
  if (command.type === 'join') {
    if (member) return false;
    requireGame(room.phase === 'lobby', 'Bu o‘yin allaqachon boshlangan.');
    requireGame(room.players.length < 10, 'Xona to‘lgan.');
    room.players.push(player(user));
  } else {
    requireGame(member, 'Avval xonaga kiring.');
    switch (command.type) {
      case 'leave':
        requireGame(room.phase === 'lobby' || room.phase === 'ended', 'O‘yin davomida joyingiz saqlanadi.');
        room.players = room.players.filter(item => item.id !== user.id);
        if (room.host === user.id) room.host = room.players[0]?.id ?? null;
        break;
      case 'start':
      case 'rematch': {
        const phase = command.type === 'start' ? 'lobby' : 'ended';
        requireGame(room.host === user.id && room.phase === phase, 'O‘yinni xona egasi boshlaydi.');
        requireGame(room.players.length >= 5, 'O‘yinni boshlash uchun kamida 5 kishi kerak.');
        const roles = dealRoles(room.players.length, pick);
        room.players = room.players.map((item, i) => ({ ...player(item), role: roles[i] }));
        room.round = 1;
        room.match = room.revision + 1;
        room.actions = {};
        room.votes = {};
        room.chat = [];
        room.winner = null;
        room.event = null;
        setPhase(room, 'night', now);
        break;
      }
      case 'live-settings': {
        requireGame(room.inPerson && room.host === user.id && room.phase === 'lobby', 'Vaqtni kutish xonasida xona egasi sozlaydi.');
        const durations = command.durations;
        requireGame(Object.keys(DAVRA_SECONDS).every(kind =>
          Number.isInteger(durations?.[kind]) && durations[kind] >= MIN_SECONDS[kind] && durations[kind] <= 600),
        'Har bir bosqich uchun to‘g‘ri vaqt kiriting.');
        room.durations = { night: durations.night, discussion: durations.discussion, voting: durations.voting };
        break;
      }
      case 'live-pause':
      case 'live-resume':
      case 'live-extend':
      case 'live-next': {
        requireGame(room.inPerson && room.host === user.id && PHASE_MS[room.phase], 'Taymerni xona egasi boshqaradi.');
        requireGame(command.round === room.round && command.phase === room.phase && command.deadline === room.deadline,
          'Bosqich o‘zgardi. Qayta urinib ko‘ring.');
        if (command.type === 'live-next') {
          room.deadline = now;
          return tick(room, now);
        }
        if (command.type === 'live-pause') {
          if (room.deadline === null) return false;
          room.pausedFor = Math.max(0, room.deadline - now);
          room.deadline = null;
        } else if (command.type === 'live-resume') {
          if (room.deadline !== null) return false;
          room.deadline = now + room.pausedFor;
          room.pausedFor = null;
        } else {
          const extra = 15_000;
          if (room.deadline === null) room.pausedFor += extra;
          else room.deadline += extra;
          room.phaseDuration += extra;
        }
        break;
      }
      case 'night':
      case 'vote': {
        const night = command.type === 'night';
        requireGame(member.alive && room.phase === (night ? 'night' : 'voting'), 'Hozir bu amalni bajarib bo‘lmaydi.');
        requireGame(room.deadline !== null, 'Taymer pauzada. O‘yin davom etishini kuting.');
        const target = room.players.find(item => item.id === command.target && item.alive);
        requireGame(target && (member.id !== target.id || (night && member.role === 'doctor')), 'Boshqa o‘yinchini tanlang.');
        if (night) {
          requireGame(member.role !== 'citizen', 'Bu rolda tungi amal mavjud emas.');
          requireGame(member.role !== 'mafia' || target.role !== 'mafia', 'Mafiya sherigini tanlab bo‘lmaydi.');
        }
        const entries = night ? room.actions : room.votes;
        if (entries[user.id] === target.id) return false;
        entries[user.id] = target.id;
        break;
      }
      case 'chat': {
        requireGame(member.alive && room.phase === 'discussion', 'Faqat tirik o‘yinchilar muhokama vaqtida yozishi mumkin.');
        const text = typeof command.text === 'string' ? command.text.trim() : '';
        requireGame(text.length > 0 && text.length <= 300, 'Xabar 1–300 belgidan iborat bo‘lsin.');
        const last = room.chat.findLast(message => message.userId === user.id);
        requireGame(!last || now - last.at >= 900, 'Keyingi xabar uchun bir oz kuting.');
        room.chat.push({ id: room.revision + 1, userId: user.id, name: member.name, text, at: now });
        room.chat = room.chat.slice(-MAX_CHAT);
        break;
      }
      default:
        throw new GameError('Noma’lum amal.');
    }
  }
  room.revision += 1;
  return true;
}

export function playerView(room, id, onlineIds, now) {
  const self = room.players.find(item => item.id === id);
  if (!self) return null;
  const players = room.players.map(item => ({
    id: item.id, name: item.name, avatar: item.avatar, alive: item.alive, online: onlineIds.has(item.id),
    ...(room.phase === 'ended' || item.id === id || (self.role === 'mafia' && item.role === 'mafia')
      ? { role: item.role } : {})
  }));
  return {
    code: room.code, host: room.host, phase: room.phase, round: room.round,
    revision: room.revision, match: room.match, deadline: room.deadline, serverNow: now, players,
    role: self.role, inspection: self.inspection, event: room.event,
    selection: room.phase === 'night' ? room.actions[id] : room.votes[id],
    winner: room.winner, chat: room.chat, group: Boolean(room.groupKey),
    ...(room.inPerson ? { inPerson: true, durations: room.durations ?? DAVRA_SECONDS,
      phaseDuration: room.phaseDuration, pausedFor: room.pausedFor } : {})
  };
}

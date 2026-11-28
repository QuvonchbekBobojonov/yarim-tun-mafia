import { dealRoles, winningTeam } from '../../../server/roles.js';
import type { Role } from '../game/model';

export type TimedKind = 'night' | 'discussion' | 'voting';
export type Durations = Record<TimedKind, number>;
type Player = { name: string; role: Role; alive: boolean };
type TimedStage = { kind: TimedKind; duration: number; pausedFor: number; deadline: number | null };
type Stage = TimedStage
  | { kind: 'handoff' | 'reveal'; index: number }
  | { kind: 'ready' | 'night-result' | 'vote-result' }
  | { kind: 'ended'; winner: 'town' | 'mafia' };

export type LiveGame = {
  players: Player[];
  durations: Durations;
  round: number;
  stage: Stage;
  result: string | null;
};

export type Action = { type: 'reveal' | 'hide' | 'advance' | 'tick' | 'pause' | 'resume' | 'extend' }
  | { type: 'result'; player: number | null };

export const defaultDurations: Durations = { night: 60, discussion: 90, voting: 30 };
export const minimumDurations: Durations = { night: 30, discussion: 15, voting: 10 };
export const timerLabels: Record<TimedKind, string> = { night: 'Tun', discussion: 'Muhokama', voting: 'Ovoz berish' };
export const timerKinds = Object.keys(timerLabels) as TimedKind[];

function randomPick(max: number) {
  const limit = Math.floor(0x100000000 / max) * max;
  const value = new Uint32Array(1);
  do {
    crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % max;
}

export function newLiveGame(names: string[], durations: Durations, pick = randomPick): LiveGame {
  const roles = dealRoles(names.length, pick);
  return {
    players: names.map((name, index) => ({ name: name.trim() || (index + 1) + '-o‘yinchi', role: roles[index], alive: true })),
    durations, round: 1, stage: { kind: 'handoff', index: 0 }, result: null
  };
}

export function isTimed(stage: Stage): stage is TimedStage {
  return 'deadline' in stage;
}

export function timeLeft(stage: TimedStage, now: number) {
  return Math.max(0, stage.deadline === null ? stage.pausedFor : stage.deadline - now);
}

function timed(kind: TimedKind, game: LiveGame, now: number): TimedStage {
  const duration = game.durations[kind] * 1000;
  return { kind, duration, pausedFor: 0, deadline: now + duration };
}

export function transition(game: LiveGame, action: Action, now: number): LiveGame {
  const { stage } = game;
  if (action.type === 'reveal' && stage.kind === 'handoff') return { ...game, stage: { ...stage, kind: 'reveal' } };
  if (action.type === 'hide' && stage.kind === 'reveal') {
    const index = stage.index + 1;
    return { ...game, stage: index < game.players.length ? { kind: 'handoff', index } : { kind: 'ready' } };
  }
  if (action.type === 'result' && (stage.kind === 'night-result' || stage.kind === 'vote-result')) {
    if (action.player !== null && !game.players[action.player]?.alive) return game;
    const players = game.players.map((player, index) => index === action.player ? { ...player, alive: false } : player);
    const winner = winningTeam(players);
    const result = action.player === null ? 'Hech kim o‘yindan chiqmadi.' : players[action.player].name + ' o‘yindan chiqdi.';
    if (winner) return { ...game, players, result, stage: { kind: 'ended', winner } };
    if (stage.kind === 'night-result') return { ...game, players, result, stage: timed('discussion', game, now) };
    return { ...game, players, result, round: game.round + 1, stage: timed('night', game, now) };
  }
  if (action.type === 'advance' && stage.kind === 'ready') return { ...game, stage: timed('night', game, now) };
  if (!isTimed(stage)) return game;
  if (action.type === 'pause' && stage.deadline !== null && now < stage.deadline) {
    return { ...game, stage: { ...stage, deadline: null, pausedFor: timeLeft(stage, now) } };
  }
  if (action.type === 'resume' && stage.deadline === null) {
    return { ...game, stage: { ...stage, deadline: now + stage.pausedFor, pausedFor: 0 } };
  }
  if (action.type === 'extend') {
    const extra = 15_000;
    return { ...game, stage: {
      ...stage, duration: stage.duration + extra,
      deadline: stage.deadline === null ? null : now + timeLeft(stage, now) + extra,
      pausedFor: stage.deadline === null ? stage.pausedFor + extra : 0
    } };
  }
  if (action.type === 'advance' || (action.type === 'tick' && stage.deadline !== null && now >= stage.deadline)) {
    if (stage.kind === 'night') return { ...game, stage: { kind: 'night-result' } };
    if (stage.kind === 'discussion') return { ...game, stage: timed('voting', game, now) };
    return { ...game, stage: { kind: 'vote-result' } };
  }
  return game;
}

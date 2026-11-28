import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDurations, newLiveGame, timeLeft, transition } from '../src/features/live/game.ts';

test('live cards pass through each player before the host can start the timer', () => {
  let game = newLiveGame(['Ali', 'Vali', ' ', 'Mavluda', 'Asal', 'Zebo', 'Lola', 'Nodira'], defaultDurations, max => max - 1);
  assert.equal(game.players.filter(player => player.role === 'mafia').length, 2);
  assert.equal(game.players[2].name, '3-o‘yinchi');
  assert.equal(transition(game, { type: 'advance' }, 0), game);
  for (let i = 0; i < game.players.length; i++) {
    assert.deepEqual(game.stage, { kind: 'handoff', index: i });
    game = transition(game, { type: 'reveal' }, 0);
    assert.deepEqual(game.stage, { kind: 'reveal', index: i });
    game = transition(game, { type: 'hide' }, 0);
  }
  assert.equal(game.stage.kind, 'ready');
  assert.equal(transition(game, { type: 'advance' }, 1000).stage.deadline, 61000);
});

test('live timer pauses, adds time and resumes, then host can resolve a round and select a result', () => {
  let game = newLiveGame(['Ali', 'Vali', 'Diyor', 'Asal', 'Zebo'], defaultDurations, max => max - 1);
  game.stage = { kind: 'ready' };
  const act = (action, now) => { game = transition(game, action, now); };
  act({ type: 'advance' }, 1000);
  act({ type: 'pause' }, 11000);
  assert.equal(timeLeft(game.stage, 150000), 50000);
  act({ type: 'tick' }, 150000);
  assert.equal(game.stage.kind, 'night');
  act({ type: 'extend' }, 150000);
  act({ type: 'resume' }, 200000);
  assert.equal(game.stage.deadline, 265000);
  act({ type: 'tick' }, 265000);
  assert.equal(game.stage.kind, 'night-result');
  act({ type: 'result', player: null }, 266000);
  assert.equal(game.stage.kind, 'discussion');
  act({ type: 'advance' }, 267000);
  assert.equal(game.stage.kind, 'voting');
  act({ type: 'tick' }, 297000);
  assert.equal(game.stage.kind, 'vote-result');
  act({ type: 'result', player: null }, 298000);
  assert.equal(game.round, 2);
  assert.equal(game.stage.kind, 'night');
  act({ type: 'advance' }, 299000);
  act({ type: 'result', player: 0 }, 300000);
  assert.equal(game.players[0].alive, false);
  assert.deepEqual(game.stage, { kind: 'ended', winner: 'town' });
});

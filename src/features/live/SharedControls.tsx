import type { FormEvent } from 'react';
import { Clock3, Pause, Play, Plus, SkipForward, Volume2, VolumeX } from 'lucide-react';
import type { Command, Room } from '../game/model';
import { minimumDurations, timerKinds, timerLabels, type Durations } from './game';
import { narratorLines, useNarrator, type Cue } from './useNarrator';

function cueFor(room: Room, seconds: number): Cue | null {
  if (room.pausedFor != null) return null;
  if (room.phase === 'lobby') return 'welcome';
  if (room.phase === 'ended') return room.winner ?? null;
  if (room.phase !== 'night') return room.phase;
  const elapsed = (room.phaseDuration ?? 0) / 1000 - seconds;
  const third = (room.durations?.night ?? 60) / 3;
  if (elapsed >= 2 * third) return 'doctor';
  return elapsed >= third ? 'detective' : 'night';
}

export function SharedControls({ room, seconds, connected, send }: {
  room: Room; seconds: number; connected: boolean; send: (command: Command) => boolean;
}) {
  const cue = cueFor(room, seconds);
  const narrator = useNarrator(cue);
  const paused = room.pausedFor != null;
  const expected = { phase: room.phase, round: room.round, deadline: room.deadline };

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const durations = Object.fromEntries(timerKinds.map(kind => [kind, Number(fields.get(kind))])) as Durations;
    send({ type: 'live-settings', durations });
  }

  return <section className="panel live-panel shared-live-controls">
    <div className="live-panel-heading"><Clock3 size={19} /><h3>Boshlovchi boshqaruvi</h3></div>
    <div className="shared-live-audio">
      <button type="button" className="button secondary" aria-pressed={narrator.enabled} onClick={() => void narrator.toggle()}>
        {narrator.enabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
        {narrator.enabled ? 'Diktor yoqilgan' : 'Diktorni yoqish'}
      </button>
      {narrator.enabled && cue && <button type="button" className="button text-button" onClick={narrator.repeat}>Qayta eshitish</button>}
    </div>
    {narrator.error && <p className="form-error" role="status">{narrator.error}</p>}
    {cue && room.phase !== 'lobby' && <p className="muted">{narratorLines[cue]}</p>}
    {room.phase === 'lobby' && <form className="live-panel" onSubmit={save}>
      {timerKinds.map(kind => <label className="live-duration" key={kind}>
        <span>{timerLabels[kind]}</span>
        <input name={kind} type="number" inputMode="numeric" min={minimumDurations[kind]} max={600} step={1}
          aria-label={timerLabels[kind] + ' davomiyligi, soniya'} defaultValue={room.durations?.[kind]} required />
        <small>soniya</small>
      </label>)}
      <button className="button secondary full" type="submit" disabled={!connected}>Vaqtni saqlash</button>
      {room.durations && <p className="muted" role="status">
        Saqlangan vaqt: tun {room.durations.night}, muhokama {room.durations.discussion}, ovoz {room.durations.voting} soniya.
      </p>}
    </form>}
    {room.phase !== 'lobby' && room.phase !== 'ended' && <div className="shared-live-timer">
      <button type="button" className="button secondary" disabled={!connected}
        onClick={() => send({ type: paused ? 'live-resume' : 'live-pause', ...expected })}>
        {paused ? <Play size={17} /> : <Pause size={17} />} {paused ? 'Davom etish' : 'Pauza'}
      </button>
      <button type="button" className="button secondary" disabled={!connected}
        onClick={() => send({ type: 'live-extend', ...expected })}><Plus size={17} /> 15 soniya</button>
      <button type="button" className="button primary full" disabled={!connected}
        onClick={() => send({ type: 'live-next', ...expected })}><SkipForward size={17} /> Keyingi bosqich</button>
    </div>}
  </section>;
}

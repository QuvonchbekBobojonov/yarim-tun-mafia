import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Clock3, Eye, EyeOff, Layers3, Minus, Moon, Pause, Play, Plus, RotateCcw, SkipForward, Sun, Trophy, UsersRound, Volume2, VolumeX, Vote } from 'lucide-react';
import { RoleImage, roleInfo } from '../game';
import { defaultDurations, isTimed, minimumDurations, newLiveGame, timeLeft, timerKinds, timerLabels, transition,
  type Action, type Durations, type LiveGame, type TimedKind } from './game';
import { narratorLines, useNarrator, type Cue } from './useNarrator';
import './live.css';

const SAVE_KEY = 'yarim-tun-davra-v1';
const stageIcons = { night: Moon, discussion: Sun, voting: Vote };

function restoreGame(): LiveGame | null {
  try {
    const value = sessionStorage.getItem(SAVE_KEY);
    if (!value) return null;
    const game = JSON.parse(value) as LiveGame;
    return game.players.length >= 5 && game.players.length <= 10 && game.stage ? game : null;
  } catch {
    return null;
  }
}

function currentCue(game: LiveGame | null, now: number): Cue | null {
  if (!game) return 'welcome';
  const stage = game.stage;
  if (stage.kind === 'ready') return 'welcome';
  if (stage.kind === 'handoff' || stage.kind === 'reveal') return null;
  if (stage.kind === 'ended') return stage.winner;
  if (stage.kind !== 'night') return stage.kind;
  const elapsed = stage.duration - timeLeft(stage, now);
  const third = game.durations.night * 1000 / 3;
  if (elapsed >= 2 * third) return 'doctor';
  return elapsed >= third ? 'detective' : 'night';
}

function clockText(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function Setup({ start }: { start: (names: string[], durations: Durations) => void }) {
  const [names, setNames] = useState<string[]>(Array(5).fill(''));
  const [durations, setDurations] = useState(defaultDurations);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values = Object.fromEntries(timerKinds.map(kind => [kind, Number(fields.get(kind))])) as Durations;
    start(names, values);
  }

  return <form className="live-grid" onSubmit={submit}>
    <section className="panel live-panel">
      <div className="live-panel-heading"><UsersRound size={19} /><h3>O‘yinchilar</h3></div>
      <div className="live-count">
        <button className="button secondary icon-button" type="button" aria-label="O‘yinchini kamaytirish" disabled={names.length <= 5}
          onClick={() => setNames(list => list.slice(0, -1))}><Minus size={17} /></button>
        <strong aria-live="polite">{names.length} kishi</strong>
        <button className="button secondary icon-button" type="button" aria-label="O‘yinchi qo‘shish" disabled={names.length >= 10}
          onClick={() => setNames(list => [...list, ''])}><Plus size={17} /></button>
      </div>
      <div className="live-names">
        {names.map((name, index) => <input key={index} aria-label={index + 1 + '-o‘yinchi ismi'} placeholder={index + 1 + '-o‘yinchi'}
          value={name} maxLength={28} onChange={event => setNames(list => list.map((value, i) => i === index ? event.target.value : value))} />)}
      </div>
    </section>
    <section className="panel live-panel">
      <div className="live-panel-heading"><Clock3 size={19} /><h3>Bosqich vaqti</h3></div>
      {timerKinds.map(kind => {
        const Icon = stageIcons[kind];
        return <label className="live-duration" key={kind}>
          <span><Icon size={17} /> {timerLabels[kind]}</span>
          <input name={kind} type="number" inputMode="numeric" min={minimumDurations[kind]} max={600} step={1} required
            aria-label={timerLabels[kind] + ' davomiyligi, soniya'} value={durations[kind] || ''}
            onChange={event => setDurations(values => ({ ...values, [kind]: Number(event.target.value) }))} />
          <small>soniya</small>
        </label>;
      })}
      <button className="button primary full" type="submit"><Layers3 size={18} /> Kartalarni tarqatish</button>
    </section>
  </form>;
}

function Deal({ game, act }: { game: LiveGame; act: (action: Action) => void }) {
  const { stage } = game;
  if (stage.kind !== 'handoff' && stage.kind !== 'reveal') return null;
  const player = game.players[stage.index];
  return <section className={'panel live-deal ' + (stage.kind === 'reveal' ? 'role-revealed ' + player.role : '')} key={stage.kind + stage.index}>
    {stage.kind === 'handoff' ? <>
      <span className="wax-seal"><Layers3 size={28} /></span>
      <span className="overline">KARTA {stage.index + 1} / {game.players.length}</span>
      <h2>Navbat {player.name}da</h2>
      <p className="muted">Kartani faqat shu o‘yinchi ko‘rsin.</p>
      <button className="button primary full" type="button" onClick={() => act({ type: 'reveal' })}><Eye size={18} /> Rolni ochish</button>
    </> : <>
      <RoleImage role={player.role} />
      <span className="overline">{player.name}</span>
      <h2>{roleInfo[player.role].name}</h2>
      <p className="muted">{roleInfo[player.role].detail}</p>
      <button className="button primary full" type="button" onClick={() => act({ type: 'hide' })}><EyeOff size={18} /> Kartani yopish</button>
    </>}
  </section>;
}

function Results({ game, act }: { game: LiveGame; act: (action: Action) => void }) {
  const isNight = game.stage.kind === 'night-result';
  return <section className="panel live-panel live-results">
    <div className="live-panel-heading">{isNight ? <Moon size={19} /> : <Vote size={19} />}
      <h3>{isNight ? 'Tun natijasi' : 'Ovoz natijasi'}</h3></div>
    <p className="muted">{isNight ? 'Shifokor himoyasini hisobga olib, o‘yindan chiqqan o‘yinchini belgilang.'
      : 'Eng ko‘p ovoz olgan o‘yinchini belgilang. Ovozlar teng bo‘lsa, hech kim chiqmaydi.'}</p>
    <div className="live-outcomes">
      {game.players.map((player, index) => player.alive && <button className="button secondary" key={index} type="button"
        onClick={() => act({ type: 'result', player: index })}>{player.name}</button>)}
    </div>
    <button className="button primary full" type="button" onClick={() => act({ type: 'result', player: null })}>Hech kim chiqmadi</button>
  </section>;
}

function HostRoles({ players }: { players: LiveGame['players'] }) {
  const [visible, setVisible] = useState(false);
  return <section className="panel live-panel live-host-roles">
    <button className="button secondary full" type="button" aria-expanded={visible} onClick={() => setVisible(value => !value)}>
      {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      {visible ? 'Rollarni yashirish' : 'Boshlovchi uchun rollar'}
    </button>
    {visible && <>
      <p className="muted">Bu ro‘yxatni faqat boshlovchi ko‘rsin.</p>
      <ul className="live-final-roles">{players.map((player, index) =>
        <li key={index} className={player.alive ? undefined : 'eliminated'}>{player.name}<span>{roleInfo[player.role].name}</span></li>)}</ul>
    </>}
  </section>;
}

export function LiveRoom({ exit }: { exit: () => void }) {
  const [game, setGame] = useState(restoreGame);
  const [now, setNow] = useState(Date.now);
  const stage = game?.stage;
  const deadline = stage && isTimed(stage) ? stage.deadline : null;
  const paused = Boolean(stage && isTimed(stage) && stage.deadline === null);
  const cue = currentCue(game, now);
  const narrator = useNarrator(paused ? null : cue);

  useEffect(() => {
    if (!game) sessionStorage.removeItem(SAVE_KEY);
    else {
      const saved = game.stage.kind === 'reveal' ? { ...game, stage: { ...game.stage, kind: 'handoff' } } : game;
      sessionStorage.setItem(SAVE_KEY, JSON.stringify(saved));
    }
  }, [game]);

  useEffect(() => {
    if (deadline === null) return;
    function update() {
      const time = Date.now();
      setNow(time);
      if (deadline !== null && time >= deadline) setGame(current => current ? transition(current, { type: 'tick' }, time) : current);
    }
    update();
    const interval = window.setInterval(update, 200);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
    };
  }, [deadline]);

  function act(action: Action) {
    const time = Date.now();
    setNow(time);
    setGame(current => current ? transition(current, action, time) : current);
  }

  const dealing = stage?.kind === 'handoff' || stage?.kind === 'reveal';
  return <div className="live-room">
    <div className="live-bar">
      <button type="button" className="button text-button" onClick={exit}><ArrowLeft size={17} /> Bosh sahifa</button>
      {!dealing && <button type="button" className="button secondary" aria-pressed={narrator.enabled} onClick={() => void narrator.toggle()}>
        {narrator.enabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
        {narrator.enabled ? 'Diktor yoqilgan' : 'Diktorni yoqish'}
      </button>}
    </div>
    {!game ? <>
      <div className="live-intro">
        <div className="overline">YARIM TUN</div>
        <h2>Jonli davrada</h2>
        <p>Bitta telefonni navbat bilan uzating. Kartalar tarqatilgach, boshlovchi tun va ovoz natijalarini belgilaydi.</p>
      </div>
      <Setup start={(names, durations) => { setGame(newLiveGame(names, durations)); }} />
    </> : dealing ? <Deal game={game} act={act} /> : <>
      <div className={'live-intro live-' + game.stage.kind}>
        <div className="overline">{game.round}-RAUND</div>
        <h2>{isTimed(game.stage) ? timerLabels[game.stage.kind] : game.stage.kind === 'ready' ? 'Kartalar tarqatildi'
          : game.stage.kind === 'ended' ? (game.stage.winner === 'mafia' ? 'Mafiya g‘alaba qildi' : 'Shahar g‘alaba qildi') : 'Natijani belgilang'}</h2>
        {cue && <p>{game.stage.kind === 'ready' ? 'Telefonni boshlovchiga qaytaring.' : narratorLines[cue]}</p>}
        {narrator.enabled && cue && !paused && <button type="button" className="button text-button live-repeat" onClick={narrator.repeat}>
          <Volume2 size={16} /> Qayta eshitish
        </button>}
      </div>
      {game.result && <p className="event-panel" role="status">{game.result}</p>}
      {game.stage.kind === 'ready' && <button type="button" className="button primary full" onClick={() => act({ type: 'advance' })}>
        <Play size={18} /> O‘yinni boshlash
      </button>}
      {isTimed(game.stage) && <section className="panel live-panel live-timer">
        <span className="overline">{paused ? 'PAUZA' : 'QOLGAN VAQT'}</span>
        <output role="timer" aria-live="off">{clockText(timeLeft(game.stage, now))}</output>
        <div className="live-timer-controls">
          <button type="button" className="button secondary" onClick={() => act({ type: paused ? 'resume' : 'pause' })}>
            {paused ? <Play size={17} /> : <Pause size={17} />} {paused ? 'Davom etish' : 'Pauza'}
          </button>
          <button type="button" className="button secondary" onClick={() => act({ type: 'extend' })}><Plus size={17} /> 15 soniya</button>
          <button type="button" className="button primary" onClick={() => act({ type: 'advance' })}><SkipForward size={17} /> Keyingi bosqich</button>
        </div>
      </section>}
      {(game.stage.kind === 'night-result' || game.stage.kind === 'vote-result') && <Results game={game} act={act} />}
      {game.stage.kind !== 'ended' && <HostRoles key={game.round + ':' + game.stage.kind} players={game.players} />}
      {game.stage.kind === 'ended' && <section className="panel live-panel">
        <div className="live-panel-heading"><Trophy size={19} /><h3>O‘yin yakuni</h3></div>
        <ul className="live-final-roles">{game.players.map((player, index) => <li key={index}>{player.name}<span>{roleInfo[player.role].name}</span></li>)}</ul>
        <button type="button" className="button primary full" onClick={() => setGame(newLiveGame(game.players.map(player => player.name), game.durations))}>
          <RotateCcw size={17} /> Yangi partiya
        </button>
        <button type="button" className="button secondary full" onClick={() => setGame(null)}>O‘yinchilar va vaqtni o‘zgartirish</button>
      </section>}
    </>}
    {narrator.error && !dealing && <p className="form-error" role="status">{narrator.error}</p>}
  </div>;
}

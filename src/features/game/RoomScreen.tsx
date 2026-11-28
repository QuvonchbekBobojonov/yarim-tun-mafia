import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Clock3, Copy, Crown, Eye, Link2, MessageCircle, Moon, Send, Sun, Trophy, UsersRound, Vote } from 'lucide-react';
import { phaseInfo, roleInfo, type Command, type Player, type Role, type Room, type User } from './model';
import { inviteUrl, isTelegram, shareInvite, telegram } from './telegram';
import { SharedControls } from '../live/SharedControls';

export function RoleImage({ role, className = '' }: { role: Role; className?: string }) {
  return <img className={className} src={'/art/' + role + '.webp'} alt="" />;
}

function useClock(room: Room) {
  const [, refresh] = useState(0);
  const offset = useMemo(() => room.serverNow - Date.now(), [room.serverNow]);
  useEffect(() => {
    const deadline = room.deadline;
    if (deadline === null) return;
    const timer = window.setInterval(() => refresh(value => value + 1), 200);
    return () => window.clearInterval(timer);
  }, [room.deadline, room.serverNow]);
  const remaining = room.deadline === null ? (room.pausedFor ?? 0) : room.deadline - Date.now() - offset;
  return Math.max(0, Math.ceil(remaining / 1000));
}

function PlayerAvatar({ name, url }: { name: string; url?: string }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  return <span className="avatar" aria-hidden="true">
    {name.slice(0, 1).toUpperCase()}
    {url && url !== failedUrl && <img src={url} alt="" referrerPolicy="no-referrer"
      onError={() => setFailedUrl(url)} />}
  </span>;
}

function PlayerRow({ player, room, own, onSelect }: {
  player: Player; room: Room; own: boolean; onSelect?: () => void;
}) {
  const contents = <>
    <PlayerAvatar name={player.name} url={player.avatar} />
    <span className="player-name">
      <strong>{player.name}{own && <small> · Siz</small>}</strong>
      <small>{!player.alive ? 'Tomoshabin' : !player.online ? 'Aloqadan tashqarida'
        : player.id === room.host ? 'Xona egasi' : 'Onlayn'}</small>
    </span>
    {player.role && !own && <span className="player-role">{roleInfo[player.role].name}</span>}
    {room.selection === player.id ? <Check size={18} />
      : player.id === room.host && <Crown size={17} className="gold-text" />}
  </>;
  return onSelect
    ? <button type="button" className="player-row selectable" aria-pressed={room.selection === player.id} onClick={onSelect}>{contents}</button>
    : <div className={'player-row' + (!player.alive ? ' eliminated' : '')}>{contents}</div>;
}

function Discussion({ room, own, connected, send }: {
  room: Room; own: Player; connected: boolean; send: (command: Command) => boolean;
}) {
  const [draft, setDraft] = useState('');
  const messages = useRef<HTMLDivElement>(null);
  const writable = room.phase === 'discussion' && own.alive;
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [room.chat.length, room.chat.at(-1)?.id]);
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (text && send({ type: 'chat', text, round: room.round, deadline: room.deadline })) setDraft('');
  }
  return <section className="panel chat-panel" aria-label="Muhokama yozishmasi">
    <h3><MessageCircle size={17} /> Yozishma</h3>
    <p className="muted">Ovozli gaplashish uchun Telegram guruh qo‘ng‘irog‘idan foydalaning.</p>
    <div className="messages" ref={messages} role="log" aria-label="Xabarlar">
      {!room.chat.length && <p>Hozircha xabar yo‘q.</p>}
      {room.chat.map(message => <article key={message.id}>
        <PlayerAvatar name={message.name} url={room.players.find(player => player.id === message.userId)?.avatar} />
        <div>
          <strong>{message.name}</strong>
          <p>{message.text}</p>
        </div>
      </article>)}
    </div>
    {writable ? <form className="chat-form" onSubmit={submit}>
      <input aria-label="Xabar" placeholder="Xabar yozing…" maxLength={300} value={draft}
        onChange={event => setDraft(event.target.value)} disabled={!connected} />
      <button className="button primary icon-button" title="Yuborish" aria-label="Xabarni yuborish" disabled={!connected || !draft.trim()}>
        <Send size={17} />
      </button>
    </form> : <p className="muted">Xabar yozish tirik o‘yinchilar uchun muhokama vaqtida ochiladi.</p>}
  </section>;
}

export function RoomScreen({ room, user, connected, botUsername, send, home, viewRole, notify }: {
  room: Room; user: User; connected: boolean; botUsername?: string;
  send: (command: Command) => boolean; home: () => void;
  viewRole: () => void; notify: (message: string) => void;
}) {
  const seconds = useClock(room);
  const own = room.players.find(player => player.id === user.id);
  const phase = phaseInfo[room.phase];
  const isHost = room.host === user.id;
  const isLobby = room.phase === 'lobby';
  const ended = room.phase === 'ended';
  const night = room.phase === 'night';
  const voting = room.phase === 'voting';
  const paused = room.pausedFor != null;
  const phaseSeconds = room.phaseDuration === undefined ? phase.seconds : room.phaseDuration / 1000;
  const invite = inviteUrl(room.code, botUsername);
  const [copied, setCopied] = useState(false);
  const [startPending, setStartPending] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);
  useEffect(() => {
    if (!startPending) return;
    const timer = window.setTimeout(() => setStartPending(false), 1800);
    return () => window.clearTimeout(timer);
  }, [startPending]);
  if (!own) return null;
  const canChoose = own.alive && (voting || (night && room.role !== 'citizen'));
  const actionLabel = voting ? 'Ovoz beriladigan o‘yinchini tanlang'
    : room.role && night ? roleInfo[room.role].action : undefined;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
    } catch {
      notify('Nusxalash imkoni bo‘lmadi. Xona kodi: ' + room.code);
    }
  }

  async function share() {
    try {
      if (isTelegram) shareInvite(invite);
      else {
        await navigator.clipboard.writeText(invite);
        notify('Taklif havolasi nusxalandi.');
      }
    } catch {
      notify('Qo‘shilish uchun xona kodini ulashing: ' + room.code);
    }
  }

  return <div className={'room-screen phase-' + room.phase}>
    <div className="room-top">
      <button className="button text-button" type="button" onClick={() => {
        if (isLobby || ended) send({ type: 'leave' });
        else home();
      }} disabled={!connected && (isLobby || ended)}>
        <ArrowLeft size={17} /> {isLobby || ended ? 'Xonadan chiqish' : 'Bosh sahifa'}
      </button>
      {room.role && <button type="button" className="button secondary small" onClick={viewRole}><Eye size={17} /> Rolim</button>}
    </div>

    <div className="phase-banner" key={room.phase + room.round}>
      <div>
        <span className="overline">{isLobby ? (room.inPerson ? 'JONLI DAVRA XONASI' : room.group ? 'TELEGRAM GURUH XONASI' : 'MAFIA XONASI') : `${room.round}-RAUND`}</span>
        <h2>{ended ? (room.winner === 'mafia' ? 'Mafiya g‘alaba qildi' : 'Shahar g‘alaba qildi') : phase.title}</h2>
        {isLobby && <p>Do‘stlaringizga xona kodi yoki taklif havolasini yuboring.</p>}
        {!own.alive && !ended && <p>Siz tomoshabinsiz. Partiyani kuzatishda davom eting.</p>}
      </div>
      {room.deadline !== null && <span className="phase-motion" aria-hidden="true" />}
      {ended && <Trophy className="phase-icon" size={48} />}
      {(room.deadline !== null || paused) && <div className="time-pill" aria-label={(paused ? 'Taymer pauzada. ' : '') + 'Qolgan vaqt ' + seconds + ' soniya'}>
        {night ? <Moon size={21} /> : voting ? <Vote size={21} /> : <Sun size={21} />}
        <strong>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong>
      </div>}
      {phaseSeconds > 0 && <div className="time-track" aria-hidden="true"><span style={{ width: Math.min(100, 100 * seconds / phaseSeconds) + '%' }} /></div>}
    </div>

    {room.event && <div className={'event-panel event-' + room.event.kind} key={room.event.at} role="status">
      {room.event.kind === 'night' ? <Sun size={18} /> : <Vote size={18} />}
      <span>{room.event.kind === 'night' ? 'Tun natijasi' : 'Ovoz natijasi'} · {
        room.event.playerName ? room.event.playerName + ' o‘yindan chiqdi.' : 'Hech kim o‘yindan chiqmadi.'
      }</span>
      <span className="result-motion" aria-hidden="true" />
    </div>}
    {room.inspection && <div className="event-panel investigation" role="status"><Eye size={18} />
      <span>{room.inspection.round}-tun tekshiruvi · {room.inspection.name} {room.inspection.mafia ? 'Mafiya a’zosi.' : 'Mafiya tarkibida yo‘q.'}</span>
    </div>}

    <div className="room-grid">
      <section className="panel players">
        <h3><UsersRound size={18} /> {canChoose ? actionLabel : 'O‘yinchilar'} <span>{room.players.length}/10</span></h3>
        {paused && <p className="muted" role="status">Taymer pauzada.</p>}
        {canChoose && !paused && <p className="muted">{room.selection ? 'Tanlov saqlandi. Taymer tugaguncha uni o‘zgartirishingiz mumkin.' : 'Tanlov qilish uchun o‘yinchini bosing.'}</p>}
        {night && !canChoose && own.alive && <p className="muted">Tong otguncha kuting.</p>}
        <div className="player-list">
          {room.players.map(player => {
            const selectable = connected && !paused && canChoose && player.alive
              && (player.id !== user.id || (night && room.role === 'doctor'))
              && !(night && room.role === 'mafia' && player.role === 'mafia');
            return <PlayerRow key={player.id} player={player} room={room} own={player.id === user.id}
              onSelect={selectable ? () => {
                if (send({ type: voting ? 'vote' : 'night', target: player.id, round: room.round, deadline: room.deadline })) {
                  telegram?.HapticFeedback?.selectionChanged();
                }
              } : undefined} />;
          })}
        </div>
      </section>
      {isLobby ? <section className="panel invite-panel">
        <h3><Link2 size={18} /> Taklif</h3>
        <p className="muted">Xona kodi</p>
        <button type="button" className="room-code" onClick={copyCode} aria-label="Xona kodini nusxalash">
          {room.code} {copied ? <Check size={18} /> : <Copy size={17} />}
        </button>
        <button type="button" className="button secondary full" onClick={share}><Link2 size={16} /> Taklif havolasini ulashish</button>
      </section> : room.inPerson ? <section className="panel">
        <h3><UsersRound size={18} /> Jonli davra</h3>
        <p className="muted">Muhokamani davrada ovoz chiqarib olib boring. Tungi amallar va ovozlar telefonda belgilanadi.</p>
      </section> : <Discussion key={room.match} room={room} own={own} connected={connected} send={send} />}
    </div>
    {room.inPerson && isHost && <SharedControls room={room} seconds={seconds} connected={connected} send={send} />}
    {(isLobby || ended) && <div className="room-bottom">
      {isHost ? <button className="button primary" type="button" disabled={!connected || startPending || room.players.length < 5}
        onClick={() => setStartPending(send({ type: ended ? 'rematch' : 'start' }))}>
        {ended ? 'Yangi partiya' : 'O‘yinni boshlash'}
      </button> : <span className="muted"><Clock3 size={15} /> Xona egasini kuting</span>}
      {isHost && room.players.length < 5 && <span className="muted">Yana {5 - room.players.length} o‘yinchi kerak</span>}
    </div>}
  </div>;
}

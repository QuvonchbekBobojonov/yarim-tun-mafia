import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowRight, BookOpen, Clock3, Crosshair, KeyRound, Layers3, MoonStar, Plus, Search, Send, ShieldPlus, UserRound, UsersRound, X } from 'lucide-react';
import '@fontsource/cinzel/latin-600.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import { getInvite, roleInfo, RoleImage, RoomScreen, useGame, type Entry, type Role } from './features/game';
import { LiveRoom } from './features/live/LiveRoom';
import './style.css';

const roleIcons = { mafia: Crosshair, detective: Search, doctor: ShieldPlus, citizen: UserRound };
const roles = Object.keys(roleInfo) as Role[];

function Wordmark() {
  return <div className="wordmark"><span className="brand-mark"><MoonStar size={21} /></span><span>YARIM TUN</span></div>;
}

function Modal({ children, title, close, className = '' }: {
  children: ReactNode; title: string; close: () => void; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const content = useRef<HTMLDivElement>(null);
  return <dialog ref={dialog} className={'modal ' + className} aria-label={title}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === dialog.current) close(); }}>
    <div ref={content} className="modal-inner">
      <button className="button icon-button close-modal" type="button" aria-label="Yopish" onClick={close}><X size={20} /></button>
      {children}
    </div>
  </dialog>;
}

function RoleDetails({ role, own = false, close }: { role: Role; own?: boolean; close: () => void }) {
  const [revealed, setRevealed] = useState(!own);
  const Icon = roleIcons[role];
  return <Modal title={own ? 'Sizning rolingiz' : roleInfo[role].name} close={close} className="role-modal">
    {revealed ? <article className={'role-revealed ' + role}>
      <RoleImage role={role} />
      <div className="role-details">
        {own && <span className="overline">SIZNING ROLINGIZ</span>}
        <h2><Icon size={21} /> {roleInfo[role].name}</h2>
        <p>{roleInfo[role].detail}</p>
        {own && <button className="button primary full" onClick={close}>O‘yinga qaytish</button>}
      </div>
    </article> : <div className="role-sealed">
      <span className="wax-seal"><MoonStar size={31} /></span>
      <h2>Sizning rolingiz</h2>
      <p>Kartani oching va rolingizni sir tuting.</p>
      <button className="button primary full" onClick={() => setRevealed(true)}>Rolni ochish</button>
    </div>}
  </Modal>;
}

function Rules({ close }: { close: () => void }) {
  return <Modal title="O‘yin qoidalari" close={close}>
    <div className="modal-body">
      <span className="modal-emblem"><BookOpen size={22} /></span>
      <h2>O‘yin qoidalari</h2>
      <ol className="rules-list">
        <li><strong>Rolingizni biling.</strong> 5–7 kishiga bitta, 8–10 kishiga ikkita Mafiya tushadi. Har o‘yinda bitta Detektiv va bitta Shifokor bor. Qolganlar Tinch aholi.</li>
        <li><strong>Tun · 35 soniya.</strong> Mafiya nishon, Shifokor himoya, Detektiv esa tekshiruv uchun o‘yinchi tanlaydi.</li>
        <li><strong>Muhokama · 90 soniya.</strong> Tirik o‘yinchilar yozishadi yoki Telegram qo‘ng‘irog‘ida gaplashadi.</li>
        <li><strong>Ovoz berish · 30 soniya.</strong> Eng ko‘p ovoz olgan o‘yinchi chiqadi. Tenglikda hech kim chiqmaydi.</li>
        <li><strong>G‘alaba.</strong> Mafiya a’zolari qolmasa, shahar yutadi. Mafiya soni qolgan tirik o‘yinchilarga tenglashsa yoki oshsa, Mafiya yutadi.</li>
      </ol>
    </div>
  </Modal>;
}

function Home({ create, join, rules, showRole, busy, openInvite, group, live }: {
  create: () => void; join: () => void; rules: () => void; showRole: (role: Role) => void;
  busy: boolean; openInvite: string | null; group?: () => void; live: () => void;
}) {
  return <>
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-art" />
      <div className="hero-rain" aria-hidden="true" />
      <div className="hero-content">
        <div className="overline hero-kicker"><i /> DO‘STLAR BILAN MAFIA</div>
        <h1 id="hero-title">Yarim <em>Tun</em></h1>
        <p>Shahar uyquga ketadi. Tong otguncha do‘stlaringiz orasida kim Mafiya ekanini aniqlang.</p>
        <div className="hero-actions">
          {openInvite ? <button className="button primary" type="button" disabled={busy} onClick={join}>
            <span className="hero-action-icon"><KeyRound size={17} /></span> Taklifga qo‘shilish
          </button> : <>
            <button className="button primary" type="button" disabled={busy} onClick={create}>
              <span className="hero-action-icon"><Plus size={18} /></span> Xona yaratish
            </button>
            <button className="button secondary" type="button" disabled={busy} onClick={join}>
              <span className="hero-action-icon"><KeyRound size={16} /></span> Kod bilan kirish
            </button>
            {group && <button className="button group-link" type="button" onClick={group}>
              <span className="hero-action-icon"><Send size={16} /></span> Telegram guruhida o‘ynash
            </button>}
          </>}
        </div>
        <div className="hero-meta"><span><UsersRound size={16} /> 5–10 o‘yinchi</span><span><Clock3 size={16} /> 3 bosqichli raund</span></div>
      </div>
    </section>
    {!openInvite && <button type="button" className="live-entry" onClick={live}>
      <span className="brand-mark"><Layers3 size={19} /></span>
      <span><strong>Jonli davrada</strong><small>Yashirin kartalar · Taymer · Ovozli diktor</small></span>
    </button>}
    <section className="roles-section" aria-labelledby="roles-title">
      <div className="section-heading">
        <h2 id="roles-title">O‘yindagi rollar</h2>
        <button className="button text-button" type="button" onClick={rules}>Qanday o‘ynaladi <ArrowRight size={16} /></button>
      </div>
      <div className="role-grid">
        {roles.map(role => {
          const Icon = roleIcons[role];
          return <button type="button" className={'role-card ' + role} key={role} onClick={() => showRole(role)}>
            <RoleImage role={role} />
            <span className="role-shade" />
            <span className="role-label">
              <span className="role-icon"><Icon size={17} /></span>
              <span><strong>{roleInfo[role].name}</strong><small>{roleInfo[role].tagline}</small></span>
            </span>
          </button>;
        })}
      </div>
    </section>
  </>;
}

function App() {
  const game = useGame();
  const [live, setLive] = useState(() => sessionStorage.getItem('yarim-tun-mode') === 'live');
  const [liveChoice, setLiveChoice] = useState(false);
  const [rules, setRules] = useState(false);
  const [groupHelp, setGroupHelp] = useState(false);
  const [role, setRole] = useState<Role | null>(null);
  const [showOwn, setShowOwn] = useState(false);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [login, setLogin] = useState<Entry | null>(null);
  const [nickname, setNickname] = useState('');
  const [formError, setFormError] = useState('');
  const [signing, setSigning] = useState(false);
  const rolePrompt = useRef('');
  const codeShown = game.room?.code;
  const matchShown = game.room?.match;
  const ownRole = game.room?.role;

  function selectLive(open: boolean) {
    setLive(open);
    if (open) sessionStorage.setItem('yarim-tun-mode', 'live');
    else sessionStorage.removeItem('yarim-tun-mode');
  }

  useEffect(() => {
    if (!codeShown || !ownRole || !matchShown) return;
    const key = codeShown + ':' + matchShown;
    if (rolePrompt.current === key || sessionStorage.getItem('yarim-tun-role') === key) return;
    rolePrompt.current = key;
    sessionStorage.setItem('yarim-tun-role', key);
    setShowOwn(true);
  }, [codeShown, matchShown, ownRole]);

  function request(entry: Entry) {
    if (game.user) game.enter(entry);
    else if (game.config?.local) {
      setFormError('');
      setLogin(entry);
    } else game.setNotice('O‘yinga kirish uchun Mini App’ni Telegram botidan oching.');
  }

  function join() {
    if (game.invite) request({ type: 'join', code: game.invite });
    else {
      setCode('');
      setFormError('');
      setJoining(true);
    }
  }

  function submitCode(event: FormEvent) {
    event.preventDefault();
    const invite = getInvite(code.trim());
    if (!invite) {
      setFormError('8 belgili xona kodini kiriting.');
      return;
    }
    setJoining(false);
    request({ type: 'join', code: invite });
  }

  async function submitNickname(event: FormEvent) {
    event.preventDefault();
    if (!login || signing) return;
    const name = nickname.trim();
    if (name.length < 2) {
      setFormError('Ism kamida 2 belgidan iborat bo‘lsin.');
      return;
    }
    setSigning(true);
    setFormError('');
    try {
      await game.signIn(name, login);
      setLogin(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Kirishda xatolik yuz berdi.');
    } finally {
      setSigning(false);
    }
  }

  const busy = game.loading || (game.entryLoading && game.link !== 'offline');
  return <div className="site">
    <header className="site-header">
      <div className="container header-inner">
        <Wordmark />
        <button className="button header-rules" type="button" onClick={() => setRules(true)}><BookOpen size={16} /> Qoidalar</button>
      </div>
    </header>
    <main className="container main">
      {game.room && game.user ? <RoomScreen key={game.room.code} room={game.room} user={game.user}
        connected={game.link === 'connected'} botUsername={game.config?.botUsername} send={game.send}
        home={game.home} viewRole={() => setShowOwn(true)} notify={game.setNotice} /> :
        live && !game.invite ? <LiveRoom exit={() => selectLive(false)} /> :
        <Home create={() => request({ type: 'create' })} join={join} rules={() => setRules(true)}
          showRole={setRole} busy={busy} openInvite={game.invite}
          group={game.config?.botUsername ? () => setGroupHelp(true) : undefined}
          live={() => setLiveChoice(true)} />}
    </main>
    {(game.notice || game.link === 'offline') && <div className="toast" role="status">
      <span>{game.notice || 'Aloqa uzildi. Qayta ulanmoqda…'}</span>
      {game.notice && <button className="button icon-button" type="button" aria-label="Xabarni yopish" onClick={() => game.setNotice('')}><X size={17} /></button>}
    </div>}
    {rules && <Rules close={() => setRules(false)} />}
    {liveChoice && <Modal title="Jonli davrada" close={() => setLiveChoice(false)}>
      <div className="modal-body live-mode-choice">
        <span className="modal-emblem"><Layers3 size={22} /></span>
        <h2>Jonli davrada</h2>
        <p className="muted">Do‘stlaringiz odatdagidek xona kodi yoki taklif bilan o‘z telefonidan qo‘shiladi.</p>
        <button type="button" className="button primary full" onClick={() => {
          setLiveChoice(false);
          request({ type: 'create', inPerson: true });
        }}><Plus size={18} /> Jonli xona yaratish</button>
        <button type="button" className="button secondary full" onClick={() => {
          setLiveChoice(false);
          selectLive(true);
        }}>Bitta telefonda</button>
      </div>
    </Modal>}
    {groupHelp && game.config?.botUsername && <Modal title="Telegram guruhida o‘ynash" close={() => setGroupHelp(false)}>
      <div className="modal-body">
        <span className="modal-emblem"><UsersRound size={22} /></span>
        <h2>Guruhda o‘ynash</h2>
        <ol className="rules-list">
          <li>Botni Telegram guruhiga qo‘shing.</li>
          <li>Guruhga <strong>/start</strong> yuboring va chiqqan tugmani bosing.</li>
          <li>5–10 kishi yig‘ilgach, xona egasi partiyani boshlaydi.</li>
        </ol>
        <a className="button primary full" href={'https://t.me/' + game.config.botUsername + '?startgroup=mafia'}>Botni guruhga qo‘shish</a>
      </div>
    </Modal>}
    {role && <RoleDetails key={role} role={role} close={() => setRole(null)} />}
    {showOwn && ownRole && <RoleDetails key={matchShown} role={ownRole} own close={() => setShowOwn(false)} />}
    {joining && <Modal title="Xonaga kirish" close={() => setJoining(false)}>
      <form className="modal-body" onSubmit={submitCode}>
        <span className="modal-emblem"><KeyRound size={22} /></span>
        <h2>Xonaga kirish</h2>
        <label htmlFor="room-code">Xona kodi</label>
        <input id="room-code" placeholder="Masalan, 9C34BF5A" value={code} maxLength={13} autoComplete="off" autoCapitalize="characters"
          onChange={event => setCode(event.target.value.toUpperCase())} autoFocus />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="button primary full">Xonaga qo‘shilish</button>
      </form>
    </Modal>}
    {login && <Modal title="Ismingizni kiriting" close={() => { if (!signing) setLogin(null); }}>
      <form className="modal-body" onSubmit={submitNickname}>
        <span className="modal-emblem"><UserRound size={22} /></span>
        <h2>Ismingizni kiriting</h2>
        <label htmlFor="nickname">Bu ism sinov xonasida ko‘rinadi.</label>
        <input id="nickname" value={nickname} placeholder="Ismingiz" maxLength={28} autoComplete="nickname"
          onChange={event => setNickname(event.target.value)} autoFocus />
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="button primary full" disabled={signing}>{signing ? 'Ulanmoqda…' : 'Davom etish'}</button>
      </form>
    </Modal>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);

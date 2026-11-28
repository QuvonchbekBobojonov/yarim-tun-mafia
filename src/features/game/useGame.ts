import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command, Entry, Room, User } from './model';
import { getInvite, startTelegram, telegram } from './telegram';

type Config = { local: boolean; botUsername?: string };
type Session = { user: User | null; startParam?: string | null; message?: string };
type Link = 'idle' | 'connecting' | 'connected' | 'offline';
const ROOM_KEY = 'yarim-tun-room';

async function createSession(body: { initData: string } | { nickname: string }) {
  const response = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return await response.json() as Session;
}

export function useGame() {
  const [config, setConfig] = useState<Config | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [link, setLink] = useState<Link>('idle');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [invite, setInvite] = useState<string | null>(null);
  const [entryLoading, setEntryLoading] = useState(false);
  const active = useRef<Room | null>(null);
  const queued = useRef<Entry | null>(null);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    let done = false;
    const stopTelegram = startTelegram();
    async function initialize() {
      try {
        const [configResponse, sessionResponse] = await Promise.all([fetch('/api/config'), fetch('/api/session')]);
        const [nextConfig, existing] = await Promise.all([configResponse.json() as Promise<Config>, sessionResponse.json() as Promise<Session>]);
        const telegramSession = telegram?.initData ? await createSession({ initData: telegram.initData }) : null;
        if (done) return;
        const identity = telegramSession?.user ?? existing.user;
        const params = new URLSearchParams(window.location.search);
        const incoming = getInvite(telegramSession?.startParam ?? params.get('tgWebAppStartParam') ?? params.get('room'));
        setConfig(nextConfig);
        setInvite(incoming);
        if (identity) {
          const resume = sessionStorage.getItem(ROOM_KEY);
          if (incoming && incoming !== resume) queued.current = { type: 'join', code: incoming };
          else if (resume) queued.current = { type: 'resume', code: resume };
          if (queued.current) setEntryLoading(true);
          setUser(identity);
        } else if (telegramSession?.message) setNotice(telegramSession.message);
      } catch {
        if (!done) setNotice('Serverga ulanib bo‘lmadi. Sahifani qayta oching.');
      } finally {
        if (!done) setLoading(false);
      }
    }
    void initialize();
    return () => {
      done = true;
      stopTelegram?.();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let disposed = false;
    let retry: number | undefined;
    let failures = 0;
    let hiddenAt = 0;
    function connect() {
      if (disposed || socket.current?.readyState === WebSocket.OPEN || socket.current?.readyState === WebSocket.CONNECTING) return;
      window.clearTimeout(retry);
      setLink('connecting');
      const client = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      socket.current = client;
      client.onopen = () => {
        if (disposed) return;
        failures = 0;
        setLink('connected');
        const entry = queued.current ?? (active.current ? { type: 'resume', code: active.current.code } : null);
        if (entry) client.send(JSON.stringify(entry));
      };
      client.onmessage = event => {
        if (disposed || socket.current !== client) return;
        const update = JSON.parse(event.data) as
          { type: 'state'; room: Room } | { type: 'left' } | { type: 'error'; action?: string; message: string };
        if (update.type === 'state') {
          queued.current = null;
          active.current = update.room;
          setRoom(update.room);
          setEntryLoading(false);
          setInvite(null);
          sessionStorage.setItem(ROOM_KEY, update.room.code);
        } else if (update.type === 'left') {
          active.current = null;
          setRoom(null);
          sessionStorage.removeItem(ROOM_KEY);
        } else {
          if (update.action === queued.current?.type) queued.current = null;
          if (update.action === 'join') setInvite(null);
          setEntryLoading(false);
          setNotice(update.message);
          if (update.action === 'resume') {
            active.current = null;
            setRoom(null);
            sessionStorage.removeItem(ROOM_KEY);
          }
        }
      };
      client.onclose = () => {
        if (disposed || socket.current !== client) return;
        socket.current = null;
        if (++failures === 4) void fetch('/api/session').then(response => response.json() as Promise<Session>)
          .then(session => {
            if (!session.user && !disposed) {
              window.clearTimeout(retry);
              setUser(null);
              setEntryLoading(false);
              setNotice('Sessiya tugadi. Mini App’ni qayta oching.');
            }
          }).catch(() => undefined);
        setLink('offline');
        retry = window.setTimeout(connect, Math.min(750 * 2 ** failures, 7500));
      };
    }
    function resume() {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && Date.now() - hiddenAt >= 10_000 && socket.current?.readyState === WebSocket.OPEN) {
        hiddenAt = 0;
        socket.current.close();
        return;
      }
      hiddenAt = 0;
      connect();
    }
    connect();
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    telegram?.onEvent?.('activated', resume);
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
      telegram?.offEvent?.('activated', resume);
      socket.current?.close();
      socket.current = null;
    };
  }, [user]);

  const send = useCallback((command: Command) => {
    if (socket.current?.readyState !== WebSocket.OPEN) return false;
    setNotice('');
    socket.current.send(JSON.stringify(command));
    return true;
  }, []);

  function enter(command: Entry) {
    setEntryLoading(true);
    setNotice('');
    const entry = command.type === 'create' ? { ...command, requestId: crypto.randomUUID() } : command;
    queued.current = entry;
    send(entry);
  }

  async function signIn(nickname: string, command: Entry) {
    const result = await createSession({ nickname });
    if (!result.user) throw new Error(result.message ?? 'Kirishda xatolik yuz berdi.');
    enter(command);
    setUser(result.user);
  }

  function home() {
    queued.current = null;
    active.current = null;
    setRoom(null);
    setInvite(null);
    setNotice('');
    setEntryLoading(false);
    sessionStorage.removeItem(ROOM_KEY);
    send({ type: 'home' });
  }

  return { config, user, room, link, notice, setNotice, loading, invite, entryLoading, send, enter, signIn, home };
}

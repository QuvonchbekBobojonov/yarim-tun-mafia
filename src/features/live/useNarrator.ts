import { useEffect, useRef, useState } from 'react';

export type Cue = 'welcome' | 'night' | 'detective' | 'doctor' | 'night-result' | 'discussion'
  | 'voting' | 'vote-result' | 'town' | 'mafia';

const cues: Cue[] = ['welcome', 'night', 'detective', 'doctor', 'night-result', 'discussion', 'voting', 'vote-result', 'town', 'mafia'];

export const narratorLines: Record<Cue, string> = {
  welcome: 'Yarim Tun o‘yiniga xush kelibsiz. O‘yin boshlanmoqda.',
  night: 'Tun boshlandi. Hamma ko‘zini yumsin. Mafiya, ko‘zingizni oching va nishonni tanlang.',
  detective: 'Mafiya, ko‘zingizni yuming. Detektiv, ko‘zingizni oching va tekshiradigan o‘yinchini tanlang.',
  doctor: 'Detektiv, ko‘zingizni yuming. Shifokor, ko‘zingizni oching va himoya qiladigan o‘yinchini tanlang.',
  'night-result': 'Hamma ko‘zini yumsin. Boshlovchi, tun natijasini belgilang.',
  discussion: 'Tong otdi! Hamma ko‘zini ochsin. Tirik o‘yinchilar, muhokamani boshlang.',
  voting: 'Ovoz berish boshlandi. Shubha qilgan o‘yinchiga ovoz bering.',
  'vote-result': 'Ovoz berish tugadi. Boshlovchi, natijani belgilang.',
  town: 'O‘yin tugadi. Shahar g‘alaba qildi!',
  mafia: 'O‘yin tugadi. Mafiya g‘alaba qildi!'
};

export function useNarrator(cue: Cue | null) {
  const context = useRef<AudioContext | null>(null);
  const buffers = useRef(new Map<Cue, Promise<AudioBuffer>>());
  const version = useRef(0);
  const current = useRef<AudioBufferSourceNode | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState('');
  const [replay, setReplay] = useState(0);

  function load(audio: AudioContext, clip: Cue) {
    const cached = buffers.current.get(clip);
    if (cached) return cached;
    const buffer = fetch('/audio/live/' + clip + '.mp3').then(response => {
      if (!response.ok) throw new Error('Audio unavailable');
      return response.arrayBuffer();
    }).then(data => audio.decodeAudioData(data)).catch(error => {
      buffers.current.delete(clip);
      throw error;
    });
    buffers.current.set(clip, buffer);
    return buffer;
  }

  async function toggle() {
    if (enabled) {
      setEnabled(false);
      return;
    }
    setError('');
    const token = ++version.current;
    try {
      const audio = context.current ?? new AudioContext();
      context.current = audio;
      await audio.resume();
      if (version.current !== token) return;
      setEnabled(true);
      void Promise.allSettled(cues.map(clip => load(audio, clip)));
    } catch {
      if (version.current === token) setError('Ovoz yoqilmadi. Diktor matni ekranda ko‘rinadi.');
    }
  }

  useEffect(() => {
    const audio = context.current;
    if (!enabled || !cue || !audio) return;
    let active = true;
    void load(audio, cue).then(buffer => {
      if (!active) return;
      if (audio.state !== 'running') throw new Error('Audio paused by the browser');
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      current.current = source;
      source.onended = () => { if (current.current === source) current.current = null; };
      source.start();
      setError('');
    }).catch(() => {
      if (active) setError('Ovoz ijro etilmadi. Diktor matni ekranda ko‘rinadi.');
    });
    return () => {
      active = false;
      current.current?.stop();
      current.current = null;
    };
  }, [cue, enabled, replay]);

  useEffect(() => () => {
    version.current += 1;
    if (context.current && context.current.state !== 'closed') void context.current.close();
  }, []);

  function repeat() {
    void context.current?.resume().then(() => setReplay(count => count + 1)).catch(() => {
      setError('Ovoz ijro etilmadi. Diktor matni ekranda ko‘rinadi.');
    });
  }

  return { enabled, error, toggle, repeat };
}

export type Role = 'mafia' | 'detective' | 'doctor' | 'citizen';
export type Phase = 'lobby' | 'night' | 'discussion' | 'voting' | 'ended';
export type User = { id: string; name: string };
export type Player = User & { avatar?: string; online: boolean; alive: boolean; role?: Role };
export type Room = {
  code: string;
  group?: boolean;
  inPerson?: boolean;
  durations?: Record<'night' | 'discussion' | 'voting', number>;
  phaseDuration?: number;
  pausedFor?: number | null;
  host: string;
  phase: Phase;
  round: number;
  match: number;
  revision: number;
  deadline: number | null;
  serverNow: number;
  players: Player[];
  role?: Role;
  inspection?: { name: string; mafia: boolean; round: number };
  event?: { kind: 'night' | 'vote'; playerName?: string; at: number };
  selection?: string;
  winner?: 'mafia' | 'town';
  chat: { id: number; userId: string; name: string; text: string }[];
};

export type Entry = { type: 'create'; requestId?: string; inPerson?: boolean } | { type: 'join' | 'resume'; code: string };
export type Command =
  | Entry
  | { type: 'start' | 'rematch' | 'leave' | 'home' }
  | { type: 'live-settings'; durations: NonNullable<Room['durations']> }
  | { type: 'live-pause' | 'live-resume' | 'live-extend' | 'live-next'; phase: Phase; round: number; deadline: number | null }
  | { type: 'vote' | 'night'; target: string; round: number; deadline: number | null }
  | { type: 'chat'; text: string; round: number; deadline: number | null };

export const roleInfo: Record<Role, { name: string; tagline: string; detail: string; action?: string }> = {
  mafia: { name: 'Mafiya', tagline: 'Tunda nishon tanlaydi', detail: 'Tunda tinch aholidan birini nishonga oling. Kunduzi rolingizni sir tuting.', action: 'Nishonni tanlang' },
  detective: { name: 'Detektiv', tagline: 'Yashirin rolni tekshiradi', detail: 'Har tun bir o‘yinchini tekshiring. Tongda uning Mafiya ekanini bilib olasiz.', action: 'Tekshiriladigan o‘yinchini tanlang' },
  doctor: { name: 'Shifokor', tagline: 'Bir o‘yinchini himoya qiladi', detail: 'Har tun bir o‘yinchini Mafiyadan himoya qiling. O‘zingizni ham tanlashingiz mumkin.', action: 'Himoya qilinadigan o‘yinchini tanlang' },
  citizen: { name: 'Tinch aholi', tagline: 'Muhokamada dalil izlaydi', detail: 'Kunduzi boshqalarni tinglang, shubhalaringizni ayting va ovoz bering.' }
};

export const phaseInfo: Record<Phase, { title: string; seconds: number }> = {
  lobby: { title: 'Kutish xonasi', seconds: 0 },
  night: { title: 'Tun', seconds: 35 },
  discussion: { title: 'Muhokama', seconds: 90 },
  voting: { title: 'Ovoz berish', seconds: 30 },
  ended: { title: 'O‘yin yakuni', seconds: 0 }
};

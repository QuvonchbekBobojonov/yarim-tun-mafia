import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const COOKIE = 'yarim_tun';
const SESSION_SECONDS = 12 * 60 * 60;

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function same(left, right) {
  return left.length === right.length && timingSafeEqual(left, right);
}

export function readTelegram(initData, token, now = Date.now()) {
  if (typeof initData !== 'string' || initData.length > 8192) return null;
  const query = new URLSearchParams(initData);
  if (new Set(query.keys()).size !== [...query.keys()].length) return null;
  const hash = query.get('hash');
  const date = Number(query.get('auth_date'));
  const age = Math.floor(now / 1000) - date;
  if (!hash || !/^[0-9a-f]{64}$/.test(hash) || !Number.isInteger(date) || age < -30 || age > 600) return null;
  query.delete('hash');
  query.sort();
  const check = [...query].map(([key, value]) => key + '=' + value).join('\n');
  if (!same(hmac(hmac('WebAppData', token), check), Buffer.from(hash, 'hex'))) return null;
  try {
    const user = JSON.parse(query.get('user') ?? 'null');
    if (!Number.isSafeInteger(user?.id) || user.id < 1 || typeof user.first_name !== 'string') return null;
    const avatar = typeof user.photo_url === 'string' && /^https:\/\/t\.me\//i.test(user.photo_url)
      ? user.photo_url : undefined;
    const lastName = typeof user.last_name === 'string' ? user.last_name : '';
    return {
      user: { id: 'tg-' + user.id, name: (user.first_name + ' ' + lastName).trim().slice(0, 64) || 'O‘yinchi', avatar },
      startParam: query.get('start_param') ?? null
    };
  } catch {
    return null;
  }
}

export function newDevUser(name) {
  return { id: 'local-' + randomUUID(), name };
}

export function sessionCookie(user, key, secure) {
  const claims = Buffer.from(JSON.stringify({ ...user, expires: Math.floor(Date.now() / 1000) + SESSION_SECONDS }))
    .toString('base64url');
  const signature = hmac(key, claims).toString('base64url');
  return COOKIE + '=' + claims + '.' + signature + '; Max-Age=' + SESSION_SECONDS
    + '; HttpOnly; SameSite=Lax; Path=/' + (secure ? '; Secure' : '');
}

export function readSession(header, key) {
  const cookie = (header ?? '').split(/;\s*/).find(entry => entry.startsWith(COOKIE + '='));
  if (!cookie) return null;
  const [claim, signature, ...extra] = cookie.slice(COOKIE.length + 1).split('.');
  if (extra.length || !claim || !signature || !same(hmac(key, claim), Buffer.from(signature, 'base64url'))) return null;
  try {
    const user = JSON.parse(Buffer.from(claim, 'base64url').toString('utf8'));
    return user.expires > Math.floor(Date.now() / 1000) ? user : null;
  } catch {
    return null;
  }
}

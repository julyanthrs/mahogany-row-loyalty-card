import { randomBytes, randomInt, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { Oops } from './errors.js';

const kdf = promisify(scrypt);
export const token = (n = 32) => randomBytes(n).toString('base64url');
export const sha = (s) => createHash('sha256').update(s).digest('hex');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes, so staff can type it
export const cardCode = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export async function hashSecret(secret) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await kdf(secret, salt, 64)).toString('hex')}`;
}
export async function checkSecret(secret, stored) {
  if (!stored) return false;
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await kdf(secret, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'));
}

const DAY = 864e5;
export async function startSession(db, role, memberId, now, { staff = null, device = null, agent = null } = {}) {
  const t = token();
  const ttl = role === 'member' ? 400 * DAY : role === 'owner' ? 7 * DAY : 30 * DAY;
  await db.run('DELETE FROM sessions WHERE expires_at < ?', now);
  await db.run('INSERT INTO sessions (token_hash, role, member_id, expires_at, staff_id, device, agent, created_at, seen_at) VALUES (?,?,?,?,?,?,?,?,?)', sha(t), role, memberId, now + ttl, staff, device, agent, now, now);
  return { token: t, ttl };
}
export async function readSession(db, t, now) {
  return t ? db.get('SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?', sha(t), now) : undefined;
}

// "Windows, Edge" or "iPad, Safari": enough to tell the devices in a list apart.
export function agentName(ua = '') {
  const on = [[/iPad/, 'iPad'], [/iPhone/, 'iPhone'], [/Android.*Mobile/, 'Android phone'], [/Android/, 'Android tablet'], [/Windows/, 'Windows computer'], [/CrOS/, 'Chromebook'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux computer']].find(([r]) => r.test(ua));
  const by = [[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']].find(([r]) => r.test(ua));
  return [on?.[1] || 'Unknown device', by?.[1]].filter(Boolean).join(', ');
}

// Counts attempts per key in memory. Enough for one small server.
export function limiter(max, windowMs, message) {
  const hits = new Map();
  const live = (key, now) => (hits.get(key) || []).filter((t) => now - t < windowMs);
  return {
    check(key, now) {
      if (live(key, now).length >= max) throw new Oops(429, message);
    },
    hit(key, now) {
      if (hits.size > 5000) for (const k of hits.keys()) if (!live(k, now).length) hits.delete(k);
      hits.set(key, [...live(key, now), now]);
    },
    clear: (key) => hits.delete(key),
  };
}

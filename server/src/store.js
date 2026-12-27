// Small helpers over D1, so that the rest of the server reads as what it does.

export const one = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

export const getValue = async (db, key) => (await one(db, 'SELECT value FROM kv WHERE key = ?', key))?.value;
export const setValue = (db, key, value) =>
  run(db, 'INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, value);

// True for the first caller only. Keeps timed jobs and repeated alerts from running twice.
export const claimOnce = async (db, key, now) =>
  (await run(db, 'INSERT INTO ran (key, at) VALUES (?, ?) ON CONFLICT DO NOTHING', key, now)).meta.changes === 1;

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0 O 1 I L, people type these codes
export const newCode = (length) =>
  Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => ALPHABET[n % ALPHABET.length]).join('');

const toHex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
export const newSecret = () => toHex(crypto.getRandomValues(new Uint8Array(32)).buffer);
export const hash = async (text) => toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
export async function hmac(key, text) {
  const raw = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const imported = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', imported, new TextEncoder().encode(text));
}
export const hmacHex = async (key, text) => toHex(await hmac(key, text));

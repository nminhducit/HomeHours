// Stands in for Cloudflare and Telegram, so that the whole server runs inside one test process.

import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { hmac, hmacHex } from '../src/store.js';
import server from '../src/index.js';

export const HANOI = 7 * 3600;
export const at = (local) => Date.parse(`${local}Z`) / 1000 - HANOI; // '2026-12-28T19:00' in Hanoi -> seconds
export const HOME_NETWORK = { country: 'VN', asn: 7552, asOrganization: 'Viettel Group' };

function fakeD1() {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql) => {
    const statement = database.prepare(sql);
    let values = [];
    const api = {
      bind(...given) { values = given; return api; },
      first: async () => statement.get(...values) ?? null,
      all: async () => ({ results: statement.all(...values) }),
      run: async () => { const { changes, lastInsertRowid } = statement.run(...values); return { meta: { changes: Number(changes), last_row_id: Number(lastInsertRowid) } }; },
    };
    return api;
  };
  return { prepare, batch: (statements) => Promise.all(statements.map((statement) => statement.run())) };
}

export function startServer(startTime) {
  const telegram = []; // every call the server made: {method, ...payload}
  let clock = at(startTime), nextMessage = 100, update = 0;
  const env = {
    DB: fakeD1(), BOT_TOKEN: '1:test', HOOK_SECRET: 'hook', CLAIM: 'claim-code', NOW: () => clock,
    ASSETS: { fetch: async (request) => new Response(new URL(request.url).pathname === '/HomeHours.exe' ? new Uint8Array([77, 90, 0, 1]) : 'setup page') },
  };
  globalThis.fetch = async (url, { body }) => {
    const method = url.split('/').pop();
    telegram.push({ method, ...JSON.parse(body) });
    return Response.json({ ok: true, result: method === 'getMe' ? { username: 'HomeTestBot' } : { message_id: nextMessage++ } });
  };

  const request = async (path, { method = 'POST', body, headers, cf } = {}) => {
    const made = new Request(`https://hours.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    Object.defineProperty(made, 'cf', { value: cf });
    return server.fetch(made, env, {});
  };
  const hook = (payload) => request('/telegram', { body: { update_id: ++update, ...payload }, headers: { 'x-telegram-bot-api-secret-token': 'hook' } });

  const api = {
    env, telegram, request,
    get now() { return clock; },
    pass(seconds) { clock += seconds; },
    goTo(local) { clock = at(local); },
    timer: () => server.scheduled({}, env),
    query: async (sql, ...values) => (await env.DB.prepare(sql).bind(...values).all()).results,

    // A parent writes to the bot. Returns the text of the answer.
    async says(text, chat = 1, name = 'Mẹ') {
      const before = telegram.length;
      await hook({ message: { text, chat: { id: chat, type: 'private' }, from: { id: chat, first_name: name } } });
      return telegram.slice(before).filter((call) => call.method === 'sendMessage' && call.chat_id === chat).pop();
    },
    async taps(data, chat = 1) {
      const before = telegram.length;
      await hook({ callback_query: { id: 'tap', data, from: { id: chat }, message: { message_id: 7, text: 'cũ', chat: { id: chat, type: 'private' } } } });
      return telegram.slice(before);
    },
    async signIn(chat) {
      const fields = { auth_date: String(clock), user: JSON.stringify({ id: chat }) };
      const text = Object.entries(fields).map(([key, value]) => `${key}=${value}`).sort().join('\n');
      const signed = new URLSearchParams({ ...fields, hash: await hmacHex(await hmac('WebAppData', env.BOT_TOKEN), text) }).toString();
      return (await (await request('/web/enter', { body: { telegram: signed } })).json()).token;
    },
    web: (token, method, path, body) => request(`/web/${path}`, { method, body, headers: { authorization: `Bearer ${token}` } }),
  };
  return api;
}

// A family with one parent and one paired PC, which is where most tests begin.
export async function startFamily(startTime, childName = 'An') {
  const family = startServer(startTime);
  await family.says('/start claim-code');
  await family.taps('setlang:vi'); // onboarding now asks for a language before pairing
  const code = /\/s\/(\w{8})/.exec(family.telegram.at(-1).text)[1];
  const paired = await (await family.request('/agent/pair', { cf: HOME_NETWORK, body: { code, pc: 'LAPTOP-AN', offset: 420, version: '1.0.0', accounts: [{ sid: 'S-1', name: childName, programs: [{ id: 'signer:VNG GROUP JSC', name: 'Zalo' }] }] } })).json();
  family.paired = paired;
  family.revs = { 'S-1': 1 };
  family.sync = async (body = {}, cf = HOME_NETWORK) => {
    const response = await family.request('/agent/sync', { cf, headers: { authorization: `Bearer ${paired.device}.${paired.secret}` }, body: { offset: 420, version: '1.0.0', revs: family.revs, ...body } });
    const answer = await response.json();
    for (const child of answer.children ?? []) { family.revs[child.sid] = child.rev; family.rules = child.rules; }
    return answer;
  };
  family.rules = paired.children[0].rules;
  await family.sync({ session: { sid: 'S-1', mode: 'play', left: 40, app: 'Google Chrome (chrome)', title: 'Toán lớp 5 - OLM' } });
  return family;
}

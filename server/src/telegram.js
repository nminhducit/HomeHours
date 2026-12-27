// Talking to Telegram.

import { all } from './store.js';

export const escape = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function call(env, method, payload) {
  const response = await fetch(`${env.TELEGRAM_API ?? 'https://api.telegram.org'}/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
  });
  const answer = await response.json().catch(() => ({ ok: false, description: `HTTP ${response.status}` }));
  if (!answer.ok) console.error(`Telegram ${method}: ${answer.description}`);
  return answer.result;
}

const body = (text, buttons) => ({
  text, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
  ...(buttons && { reply_markup: { inline_keyboard: buttons } }),
});

export const send = (env, chat, text, buttons) => call(env, 'sendMessage', { chat_id: chat, ...body(text, buttons) });
export const edit = (env, chat, message, text, buttons) =>
  call(env, 'editMessageText', { chat_id: chat, message_id: message, ...body(text, buttons ?? []) });

// Returns [[chat, message]] so that the message can be changed later for everyone.
export async function tellParents(env, text, buttons) {
  const parents = await all(env.DB, 'SELECT chat FROM parent');
  const sent = await Promise.all(parents.map(async ({ chat }) => [chat, (await send(env, chat, text, buttons))?.message_id]));
  return sent.filter(([, message]) => message);
}

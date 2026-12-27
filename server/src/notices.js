// Which events a PC reports are worth a message on the parents' phones. The sentences themselves live in
// i18n (per language); the PC sends only the kind and a short detail, so wording changes without touching PCs.

import { t } from './i18n.js';
import { claimOnce } from './store.js';
import { escape, tellParents } from './telegram.js';

const LOUD = new Set(['bad_site', 'bypass', 'vpn', 'network', 'companion', 'safe_mode', 'gap', 'clock', 'admin_rights', 'admin_signin', 'elevated', 'removed', 'account', 'silent']);

export const describeEvent = (kind, what, lang = 'vi') => (t(lang).events[kind] ?? ((text) => `${kind}: ${text}`))(what);

// The same thing again within ten minutes stays in the log only.
export async function alertParents(env, now, deviceId, name, kind, text, buttons) {
  if (!LOUD.has(kind)) return;
  if (!await claimOnce(env.DB, `alert:${deviceId}:${kind}:${text}:${Math.floor(now / 600)}`, now)) return;
  await tellParents(env, `⚠️ <b>${escape(name)}</b>: ${escape(text)}`, buttons);
}

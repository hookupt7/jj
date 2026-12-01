'use strict';
// Promotions read from plain Shopify data, so everything can be managed from the
// Shopify app on a phone:
//   sale      -> a variant "Compare-at price" above its price
//   collab    -> product tag  collab:<Brand name>  (or a collection whose handle starts with collab-)
//   drop      -> product tag  eos-drop:<date>  e.g. eos-drop:2026-12-24T20:00 (Lagos time if no zone)
//                or collection metafield eos.drop_at, or the admin "Drop date" field

const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const titleCase = (s) => String(s || '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (m) => m.toUpperCase());

/** Parse a date written by a person. No zone -> Africa/Lagos (UTC+1, no DST). Returns ISO or null. */
function parseWhen(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00';
  s = s.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{1,2}(:\d{2}){0,2}$/.test(s)) {
    const [d, t] = s.split('T'); const parts = t.split(':');
    s = `${d}T${parts[0].padStart(2, '0')}:${parts[1] || '00'}:${parts[2] || '00'}+01:00`;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

const COLLAB_TAG = /^collab\s*:\s*(.+)$/i;
const DROP_TAG = /^eos-drop\s*:\s*(.+)$/i;
const COLLAB_COLLECTION = /^collab-(.+)$/;

/** Collab from tags or from collection handles. */
function collabOf(tags = [], collections = []) {
  const t = tags.map((x) => COLLAB_TAG.exec(x)).find(Boolean);
  if (t) { const name = t[1].trim(); return { slug: slugify(name), name: /[A-Z]/.test(name) ? name : titleCase(name) }; }
  const c = collections.map((x) => ({ x, m: COLLAB_COLLECTION.exec(x.handle) })).find((y) => y.m);
  if (c) return { slug: slugify(c.m[1]), name: c.x.title ? c.x.title.replace(/^\s*EOS\s*[x×]\s*/i, '').replace(/\s*[x×]\s*EOS\s*$/i, '').trim() : titleCase(c.m[1]) };
  return null;
}

/** Drop date: product tag wins, then a collection's drop date. */
function dropAtOf(tags = [], collections = []) {
  const t = tags.map((x) => DROP_TAG.exec(x)).find(Boolean);
  if (t) { const iso = parseWhen(t[1]); if (iso) return iso; }
  const c = collections.map((x) => parseWhen(x.dropAt)).filter(Boolean).sort().pop();
  return c || null;
}

/** Biggest percentage off across variants (rounded down so we never overstate it). */
function salePctOf(variants = []) {
  let best = 0;
  for (const v of variants) if (v.compareAt && v.compareAt > v.price) best = Math.max(best, Math.floor(((v.compareAt - v.price) / v.compareAt) * 100));
  return best || 0;
}

/** Locked = a drop date in the future on a piece that is not a pre-order. */
const isLocked = (drop, now = Date.now()) => Boolean(drop && drop.dropAt && !drop.preorder && Date.parse(drop.dropAt) > now);

const isInternalTag = (t) => DROP_TAG.test(t);

module.exports = { slugify, titleCase, parseWhen, collabOf, dropAtOf, salePctOf, isLocked, isInternalTag, COLLAB_COLLECTION };

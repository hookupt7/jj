// Cart (localStorage), drawer, wishlist and recently viewed.
import { $, $$, api, boot, esc, ngn, store, toast, lockScroll, trapFocus, waLink } from './core.js';
import { stageUrl, corsAttr } from './media.js';

const KEY = 'eos:cart:v1';
const listeners = new Set();
let lines = store.get(KEY, []).filter((l) => l && l.variantId && l.quantity > 0);

const save = () => { store.set(KEY, lines); listeners.forEach((fn) => fn(lines)); updateBadges(); };
export const cart = {
  get lines() { return lines; },
  count() { return lines.reduce((s, l) => s + l.quantity, 0); },
  subtotal() { return lines.reduce((s, l) => s + l.price * l.quantity, 0); },
  add(item, qty = 1) {
    justAdded = item.variantId;
    const max = item.max === null || item.max === undefined ? 20 : Math.min(20, item.max);
    const ex = lines.find((l) => l.variantId === item.variantId);
    if (ex) {
      if (ex.quantity + qty > max) { ex.quantity = max; save(); toast(max ? `Only ${max} available` : 'Sold out', { error: true }); return false; }
      ex.quantity += qty;
    } else lines.push({ ...item, quantity: Math.min(qty, max), max: item.max ?? null });
    save();
    return true;
  },
  setQty(variantId, qty) {
    const l = lines.find((x) => x.variantId === variantId); if (!l) return;
    const max = l.max === null || l.max === undefined ? 20 : Math.min(20, l.max);
    l.quantity = Math.max(0, Math.min(max, qty));
    if (!l.quantity) lines = lines.filter((x) => x !== l);
    save();
  },
  remove(variantId) { lines = lines.filter((l) => l.variantId !== variantId); save(); },
  clear() { lines = []; save(); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  // Refresh prices/stock against Shopify.
  async validate() {
    if (!lines.length || !boot.shopifyConfigured) return;
    try {
      const r = await api('/api/cart/validate', { method: 'POST', body: { lines: lines.map((l) => ({ variantId: l.variantId })) } });
      let changed = false;
      r.lines.forEach((fresh) => {
        const l = lines.find((x) => x.variantId === fresh.variantId); if (!l) return;
        if (fresh.gone) { l.warn = 'No longer available'; l.unavailable = true; changed = true; return; }
        const before = `${l.warn || ''}|${l.unavailable ? 1 : 0}`;
        const repriced = fresh.price !== l.price;
        if (repriced) l.price = fresh.price;
        l.unavailable = !fresh.available; l.max = fresh.stock;
        l.warn = !fresh.available ? 'Sold out' : (fresh.stock !== null && l.quantity > fresh.stock ? `Only ${fresh.stock} left` : (repriced ? 'Price updated since you added it' : ''));
        if (repriced || before !== `${l.warn || ''}|${l.unavailable ? 1 : 0}`) changed = true;
        if (fresh.stock !== null && fresh.stock > 0 && l.quantity > fresh.stock) { l.quantity = fresh.stock; changed = true; }
      });
      save(); if (changed) renderDrawer();
    } catch (_) { /* keep local cart */ }
  },
};

/* ---------- wishlist + recently viewed ---------- */
const WKEY = 'eos:wish:v1';
let wish = store.get(WKEY, []);
export const wishlist = {
  list: () => wish,
  has: (h) => wish.includes(h),
  toggle(h) {
    wish = wish.includes(h) ? wish.filter((x) => x !== h) : [h, ...wish].slice(0, 60);
    store.set(WKEY, wish); updateBadges();
    return wish.includes(h);
  },
};
export const recent = {
  list: () => store.get('eos:recent:v1', []),
  push(h) { store.set('eos:recent:v1', [h, ...recent.list().filter((x) => x !== h)].slice(0, 12)); },
};

let lastCount = null;
function updateBadges() {
  const n = cart.count();
  $$('[data-cart-count]').forEach((b) => {
    b.textContent = n; b.hidden = !n;
    if (lastCount !== null && n > lastCount) { b.classList.remove('is-bump'); void b.offsetWidth; b.classList.add('is-bump'); }
  });
  $$('[data-cart-count-text]').forEach((b) => { b.textContent = n ? `(${n})` : ''; });
  $$('[data-cart-open]').forEach((b) => b.setAttribute('aria-label', n ? `Bag, ${n} item${n === 1 ? '' : 's'}` : 'Bag'));
  lastCount = n;
  const w = wish.length;
  $$('[data-wish-count]').forEach((b) => { b.textContent = w; b.hidden = !w; });
}

/* ---------- WhatsApp order (fallback to the site checkout) ---------- */
export function bagMessage(extra) {
  const rows = lines.map((l) => `- ${l.quantity} x ${l.title}${l.variantTitle ? ` (${l.variantTitle})` : ''}: ${ngn(l.price * l.quantity)}`);
  return ['Hi EOS, I would like to order:', '', ...rows, '', `Subtotal: ${ngn(cart.subtotal())}`, '', extra || 'Please confirm availability, delivery and payment details.'].join('\n');
}
export const bagWaHref = (extra) => waLink(bagMessage(extra));

/* ---------- drawer ---------- */
let release = null;
let justAdded = null;
let undo = null; // { line, index, timer }
export function openDrawer() {
  const d = $('#cart-drawer'); if (!d) return;
  renderDrawer({ enter: true });
  d.hidden = false; lockScroll(true);
  requestAnimationFrame(() => d.classList.add('is-open'));
  release = trapFocus($('.drawer__panel', d), closeDrawer);
  cart.validate();
}
export function closeDrawer() {
  const d = $('#cart-drawer'); if (!d || d.hidden) return;
  d.classList.remove('is-open'); lockScroll(false);
  if (release) { release(); release = null; }
  clearUndo();
  setTimeout(() => { if (!d.classList.contains('is-open')) d.hidden = true; }, 560);
}

export function lineItemHtml(l, { editable = true, index = 0 } = {}) {
  const max = l.max === null || l.max === undefined ? 20 : Math.min(20, l.max);
  return `<div class="line-item${l.variantId === justAdded ? ' is-new' : ''}${l.unavailable ? ' is-off' : ''}" data-line="${esc(l.variantId)}" style="--i:${index}">
    <a class="line-item__media" href="/product/${esc(l.handle)}" tabindex="-1" aria-hidden="true">${l.image ? `<img class="line-item__img" src="${esc(stageUrl(l.image, 360))}" alt="" width="84" height="105" decoding="async"${corsAttr(l.image)}>` : '<span class="line-item__img"></span>'}</a>
    <div class="line-item__info">
      <div class="line-item__top"><div><a class="line-item__t" href="/product/${esc(l.handle)}">${esc(l.title)}</a>${l.variantTitle ? `<div class="line-item__v">${esc(l.variantTitle)}</div>` : ''}</div>
      <span class="line-item__p" data-line-price>${ngn(l.price * l.quantity)}</span></div>
      ${editable ? `<div class="line-item__row"><div class="qty" role="group" aria-label="Quantity"><button type="button" data-qty="-1" aria-label="${l.quantity > 1 ? 'Decrease quantity' : 'Remove'}"><svg><use href="#i-minus"/></svg></button><output aria-live="polite" data-line-qty>${l.quantity}</output><button type="button" data-qty="1" aria-label="Increase quantity" ${l.quantity >= max ? 'disabled' : ''}><svg><use href="#i-plus"/></svg></button></div>${l.quantity > 1 ? `<span class="line-item__each">${ngn(l.price)} each</span>` : ''}<button class="text-btn" type="button" data-remove>Remove</button></div>` : `<div class="line-item__v">Qty ${l.quantity}</div>`}
      ${l.warn ? `<p class="line-item__warn">${esc(l.warn)}</p>` : ''}
    </div>
  </div>`;
}

export function deliveryNote() {
  const sh = (boot.settings && boot.settings.shipping) || {};
  const set = ['lagos', 'southWest', 'other'].filter((k) => sh[k] !== null && sh[k] !== undefined);
  return set.length ? 'Calculated at checkout' : 'Confirmed on WhatsApp';
}

/* Count a money figure from its old value to the new one. */
const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function tweenMoney(el, to) {
  if (!el) return;
  const from = Number(el.dataset.v || to);
  el.dataset.v = String(to);
  if (from === to || reduce()) { el.textContent = ngn(to); return; }
  const t0 = performance.now(); const dur = 420;
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
    el.textContent = ngn(Math.round(from + (to - from) * e));
    if (k < 1 && el.dataset.v === String(to)) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function footHtml() {
  const blocked = lines.some((l) => l.unavailable);
  const sub = cart.subtotal();
  const shopify = boot.checkoutMode === 'shopify';
  return `<dl class="totals"><div><dt>Subtotal</dt><dd data-bag-sub data-v="${sub}">${ngn(sub)}</dd></div><div class="is-muted"><dt>Delivery</dt><dd>${esc(deliveryNote())}</dd></div></dl>
    <button class="btn btn--blood btn--wide bag__cta" type="button" data-go-checkout ${blocked ? 'disabled' : ''}><span class="bag__cta-l">${blocked ? 'Remove sold out pieces' : shopify ? 'Secure checkout' : 'Checkout'}</span>${blocked ? '' : `<span class="bag__cta-t" data-bag-cta-total>${ngn(sub)}</span>`}<span class="spin" aria-hidden="true"></span></button>
    <a class="bag__wa" href="${esc(bagWaHref())}" target="_blank" rel="noopener" data-bag-wa><svg><use href="#i-whatsapp"/></svg><span>Or order on WhatsApp</span></a>
    <p class="drawer__note">${shopify ? 'Discount codes, delivery and payment are completed on the secure checkout.' : 'Discount codes are applied at checkout. Payment is confirmed with you on WhatsApp. We ship within Nigeria and worldwide.'}</p>`;
}

function emptyHtml() {
  return `<div class="drawer__empty bag-empty">
    <svg class="bag-empty__sigil" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" pathLength="1"/><circle cx="60" cy="60" r="40" pathLength="1"/><path d="M60 14 L87 98 L16 46 L104 46 L33 98 Z" pathLength="1"/></svg>
    <p>Your bag is empty.</p>
    <span class="bag-empty__sub">Every piece is made in small runs. When it is gone, it is gone.</span>
    <a class="btn btn--ghost" href="/shop"><span>Enter the shop</span><svg class="btn__arrow"><use href="#i-arrow"/></svg></a></div>`;
}

function undoHtml() {
  return undo ? `<div class="bag-undo" role="status"><span>Removed ${esc(undo.line.title)}</span><button class="text-btn" type="button" data-undo>Undo</button></div>` : '';
}

export function renderDrawer({ enter = false } = {}) {
  const body = $('[data-cart-items]'); const foot = $('[data-cart-foot]');
  if (!body) return;
  updateBadges();
  body.classList.toggle('is-enter', enter);
  if (!lines.length) {
    body.innerHTML = undoHtml() + emptyHtml();
    foot.innerHTML = '';
    return;
  }
  body.innerHTML = undoHtml() + lines.map((l, i) => lineItemHtml(l, { index: i })).join('');
  foot.innerHTML = footHtml();
  if (justAdded) { const id = justAdded; setTimeout(() => { if (justAdded === id) justAdded = null; }, 1600); }
}

/* Update one row in place (keeps the drawer still while the quantity changes). */
function refreshRow(id) {
  const row = $(`#cart-drawer [data-line="${CSS.escape(id)}"]`);
  const l = lines.find((x) => x.variantId === id);
  if (!row || !l) { renderDrawer(); return; }
  const fresh = document.createElement('div'); fresh.innerHTML = lineItemHtml(l, { index: 0 });
  const nf = fresh.firstElementChild;
  ['.line-item__row', '.line-item__warn'].forEach((sel) => { const a = $(sel, row); const b = $(sel, nf); if (a && b) a.replaceWith(b); else if (a) a.remove(); else if (b) $('.line-item__info', row).appendChild(b); });
  const q = $('[data-line-qty]', row); if (q) q.classList.add('is-tick');
  tweenMoney($('[data-line-price]', row), l.price * l.quantity);
  refreshFoot();
}
function refreshFoot() {
  updateBadges();
  const foot = $('[data-cart-foot]'); if (!foot) return;
  if (!$('[data-bag-sub]', foot)) { foot.innerHTML = footHtml(); return; }
  const sub = cart.subtotal();
  tweenMoney($('[data-bag-sub]', foot), sub);
  const ct = $('[data-bag-cta-total]', foot); if (ct) { ct.dataset.v = ct.dataset.v || String(sub); tweenMoney(ct, sub); }
  const wa = $('[data-bag-wa]', foot); if (wa) wa.href = bagWaHref();
}

function clearUndo() { if (undo) { clearTimeout(undo.timer); undo = null; } }
function removeLine(id) {
  const index = lines.findIndex((x) => x.variantId === id); if (index < 0) return;
  const line = { ...lines[index] };
  const row = $(`#cart-drawer [data-line="${CSS.escape(id)}"]`);
  const done = () => {
    cart.remove(id);
    clearUndo();
    undo = { line, index, timer: setTimeout(() => { undo = null; const u = $('#cart-drawer .bag-undo'); if (u) { u.classList.add('is-out'); setTimeout(() => u.remove(), 300); } }, 5000) };
    renderDrawer();
  };
  if (!row || reduce()) { done(); return; }
  row.style.height = `${row.offsetHeight}px`;
  void row.offsetHeight;
  row.classList.add('is-leaving');
  row.style.height = '0px';
  setTimeout(done, 380);
}
function undoRemove() {
  if (!undo) return;
  const { line, index } = undo; clearUndo();
  if (!lines.some((x) => x.variantId === line.variantId)) { lines.splice(Math.min(index, lines.length), 0, line); justAdded = line.variantId; save(); }
  renderDrawer();
}

export async function goCheckout(btn) {
  if (!lines.length) return;
  if (boot.checkoutMode === 'shopify') {
    try {
      if (btn) { btn.classList.add('is-busy'); btn.disabled = true; }
      const r = await api('/api/checkout/shopify', { method: 'POST', body: { lines: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), discountCode: (() => { try { return localStorage.getItem('eos.code') || undefined; } catch (_) { return undefined; } })() } });
      location.href = r.checkoutUrl;
    } catch (e) {
      toast(e.status === 409 ? e.message : 'Checkout could not open. Try again, or order on WhatsApp.', { error: true, ms: 5000 });
      if (btn) { btn.classList.remove('is-busy'); btn.disabled = false; }
      if (e.status === 409) cart.validate();
    }
    return;
  }
  if (btn) btn.classList.add('is-busy');
  location.href = '/checkout';
}

export function initCart() {
  updateBadges();
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-cart-open]')) { e.preventDefault(); openDrawer(); return; }
    if (e.target.closest('[data-cart-close]')) { closeDrawer(); return; }
    const go = e.target.closest('[data-go-checkout]'); if (go) { goCheckout(go); return; }
    const row = e.target.closest('#cart-drawer [data-line]');
    if (row) {
      const id = row.dataset.line;
      const q = e.target.closest('[data-qty]');
      if (q && !q.disabled) {
        const l = lines.find((x) => x.variantId === id);
        if (l && l.quantity + Number(q.dataset.qty) < 1) { removeLine(id); return; }
        if (l) { const max = l.max === null || l.max === undefined ? 20 : Math.min(20, l.max); if (l.quantity + Number(q.dataset.qty) > max) { toast(`Only ${max} available`, { error: true }); return; } cart.setQty(id, l.quantity + Number(q.dataset.qty)); refreshRow(id); }
        return;
      }
      if (e.target.closest('[data-remove]')) { removeLine(id); return; }
    }
    if (e.target.closest('#cart-drawer [data-undo]')) { undoRemove(); return; }
    const w = e.target.closest('[data-wish]');
    if (w) {
      e.preventDefault();
      const on = wishlist.toggle(w.dataset.wish);
      w.classList.toggle('is-on', on); w.setAttribute('aria-pressed', String(on));
      w.setAttribute('aria-label', `${on ? 'Remove from' : 'Save to'} wishlist`);
      toast(on ? 'Saved to your wishlist' : 'Removed from your wishlist');
    }
  });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { lines = store.get(KEY, []).filter((l) => l && l.variantId && l.quantity > 0); updateBadges(); renderDrawer(); } });
  // Back/forward cache (iOS Safari): the page can come back with a stale bag.
  window.addEventListener('pageshow', (e) => { if (e.persisted) { lines = store.get(KEY, []).filter((l) => l && l.variantId && l.quantity > 0); updateBadges(); const b = $$('[data-go-checkout]'); b.forEach((x) => x.classList.remove('is-busy')); } });
}

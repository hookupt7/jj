// Promotions on the storefront: sale badges, drops (countdown + locked buying), collab
// labels, the bag's discount-code field and automatic promos, Sale/Collab links, and
// WhatsApp as a second channel on the sign-up and restock forms.
// Self-contained: it reads the DOM the other modules render and never changes their logic.
import { $, $$, api, html, esc, ngn, toast, setBusy } from './core.js';
import { cart } from './cart.js';

const CODE_KEY = 'eos.code';
const WAT = { timeZone: 'Africa/Lagos' };

/* ---------- shared helpers ---------- */
export const dropTime = (p) => (p && p.drop && p.drop.dropAt && !p.drop.preorder ? Date.parse(p.drop.dropAt) || 0 : 0);
export const isLocked = (p) => dropTime(p) > Date.now();

export function dropDate(ms) {
  return `${new Date(ms).toLocaleString('en-GB', { ...WAT, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} WAT`;
}

export function leftText(ms) {
  if (ms <= 0) return 'Live now';
  const d = Math.floor(ms / 864e5); const h = Math.floor((ms % 864e5) / 36e5); const m = Math.floor((ms % 36e5) / 6e4); const s = Math.floor((ms % 6e4) / 1e3);
  const pad = (n) => String(n).padStart(2, '0');
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** Corner flag for a product card. Order: upcoming drop, sold out, pre-order, % off. */
export function cardFlag(p) {
  const at = dropTime(p);
  if (at > Date.now()) return `<span class="pc__flag pc__flag--drop" data-drop-at="${at}"><span data-drop-left>${leftText(at - Date.now())}</span></span>`;
  if (!p.available && !(p.drop && p.drop.preorder)) return '<span class="pc__flag pc__flag--out">Sold out</span>';
  if (p.drop && p.drop.preorder) return '<span class="pc__flag">Pre-order</span>';
  if (p.salePct >= 1) return `<span class="pc__flag pc__flag--sale">-${p.salePct}%</span>`;
  if (p.onSale) return '<span class="pc__flag pc__flag--sale">Sale</span>';
  return '';
}

/** Price markup for cards: was price struck through + current price. */
export function cardPrice(p, fallback) {
  return p.compareAt ? `<s>${ngn(p.compareAt)}</s> <span class="pc__now">${ngn(p.price)}</span>` : fallback;
}

/* ---------- live countdowns (cards + product page) ---------- */
let ticking = 0;
function tick() {
  const now = Date.now();
  $$('[data-drop-at]').forEach((el) => {
    const left = Number(el.dataset.dropAt) - now;
    const t = $('[data-drop-left]', el) || el;
    const txt = leftText(left);
    if (t.textContent !== txt) t.textContent = txt;
    if (left <= 0 && !el.dataset.dropDone) { el.dataset.dropDone = '1'; el.classList.add('is-live'); document.dispatchEvent(new CustomEvent('eos:drop-live')); }
  });
}
function startTicking() { if (!ticking) { ticking = setInterval(tick, 1000); tick(); } }

/* ---------- product page ---------- */
const parseNaira = (t) => Number(String(t || '').replace(/[^\d.]/g, '')) || 0;

async function productPage() {
  if (html.dataset.page !== 'product') return;
  const handle = decodeURIComponent(location.pathname.split('/')[2] || '');
  if (!handle) return;
  let p;
  try { p = (await api(`/api/products/${encodeURIComponent(handle)}`)).product; } catch (_) { return; }
  if (!p) return;

  const waitFor = (sel) => new Promise((res) => {
    const el = $(sel); if (el) { res(el); return; }
    const mo = new MutationObserver(() => { const e = $(sel); if (e) { mo.disconnect(); res(e); } });
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => { mo.disconnect(); res(null); }, 20000);
  });
  const price = await waitFor('.pdp [data-price]');
  if (!price) return;

  // % off next to the price, recalculated whenever the chosen option changes the price.
  const badge = () => {
    // Before an option is chosen the page shows the plain price; add the was-price when every
    // variant at that price carries the same compare-at price.
    if (!$('s', price) && p.compareAt) {
      const shown = parseNaira(price.textContent.replace(($('.price-off', price) || {}).textContent || '', ''));
      const at = (p.variants || []).filter((v) => v.price === shown);
      const cmp = at.length && at.every((v) => v.compareAt && v.compareAt === at[0].compareAt) ? at[0].compareAt : 0;
      if (cmp) price.insertAdjacentHTML('afterbegin', `<s>${ngn(cmp)}</s> `);
    }
    const s = $('s', price);
    const old = $('.price-off', price);
    if (!s) { if (old) old.remove(); return; }
    const was = parseNaira(s.textContent);
    const now = parseNaira(price.textContent.replace(s.textContent, '').replace(old ? old.textContent : '', ''));
    const pct = was > now && now > 0 ? Math.round(((was - now) / was) * 100) : 0;
    const txt = pct ? `-${pct}%` : '';
    if (old && old.textContent === txt) return;
    if (old) old.remove();
    if (txt) price.insertAdjacentHTML('beforeend', ` <em class="price-off">${txt}</em>`);
  };
  new MutationObserver(badge).observe(price, { childList: true, characterData: true, subtree: true });
  badge();

  // Collab lockup above the title.
  const title = $('.pdp__title');
  if (p.collab && title && !$('.pdp-collab')) {
    title.insertAdjacentHTML('beforebegin', `<a class="pdp-collab" href="/collab/${esc(p.collab.slug)}"><span>EOS</span><i aria-hidden="true">&#215;</i><span>${esc(p.collab.name)}</span></a>`);
  }

  // Drop: countdown panel + every add button held until the drop opens.
  const at = dropTime(p);
  if (at > Date.now()) {
    html.classList.add('is-drop-locked');
    const row = $('.pdp [data-add]');
    const panel = `<div class="drop-lock" data-drop-at="${at}" role="timer" aria-live="off">
      <span class="drop-lock__k">Drops</span><strong class="drop-lock__left" data-drop-left>${leftText(at - Date.now())}</strong><span class="drop-lock__d">${esc(dropDate(at))}</span></div>`;
    const host = row && (row.closest('.pdp__buy') || row);
    if (host) host.insertAdjacentHTML('beforebegin', panel);
    const label = () => {
      if (!html.classList.contains('is-drop-locked')) return;
      $$('.pdp__add-label, [data-buybar-add] span').forEach((l) => { if (l.textContent !== 'Not yet open') l.textContent = 'Not yet open'; });
    };
    const lab = $('.pdp__add-label'); if (lab) new MutationObserver(label).observe(lab, { childList: true, characterData: true, subtree: true });
    label();
    document.addEventListener('click', (e) => {
      if (!html.classList.contains('is-drop-locked')) return;
      const b = e.target.closest('[data-add], [data-buybar-add], [data-qd-add]');
      if (!b) return;
      e.preventDefault(); e.stopImmediatePropagation();
      toast(`This piece drops ${dropDate(at)}.`);
    }, true);
    document.addEventListener('eos:drop-live', () => {
      if (Date.now() < at) return;
      html.classList.remove('is-drop-locked');
      const d = $('.drop-lock'); if (d) d.remove();
      $$('.pdp__add-label').forEach((l) => { l.textContent = 'Add to bag'; });
      toast('The drop is open.');
    });
    startTicking();
  }
}

/* ---------- cards: hold quick add on upcoming drops ---------- */
function holdQuickAdd() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick-add]'); if (!b) return;
    const card = b.closest('.pc'); const f = card && $('[data-drop-at]', card);
    if (f && Number(f.dataset.dropAt) > Date.now()) { e.preventDefault(); e.stopImmediatePropagation(); toast(`Drops ${dropDate(Number(f.dataset.dropAt))}.`); }
  }, true);
  // Countdown flags appear whenever a grid renders.
  new MutationObserver(() => { if ($('[data-drop-at]')) startTicking(); }).observe(document.body, { childList: true, subtree: true });
  if ($('[data-drop-at]')) startTicking();
}

/* ---------- Sale + Collabs links (only when there is something to show) ---------- */
async function promoNav() {
  const [sale, collabs] = await Promise.all([
    api('/api/products?sale=1&per=1').then((r) => r.total || 0).catch(() => 0),
    api('/api/collabs').then((r) => r.items || []).catch(() => []),
  ]);
  const links = [];
  if (sale) links.push(['/sale', 'Sale', 'sale']);
  if (collabs.length) links.push(['/collabs', 'Collabs', 'collabs']);
  if (!links.length) return;
  const mk = ([href, label, key], cls = '') => `<a href="${href}" data-nav="${key}" class="${cls}">${label}</a>`;
  const nav = $('.site-nav'); const mm = $('[data-mm-types]'); const foot = $('.site-footer__col[aria-label="Shop links"]');
  links.forEach((l) => {
    if (nav && html.dataset.page !== 'home' && !$(`a[href="${l[0]}"]`, nav)) nav.insertAdjacentHTML('beforeend', mk(l, l[2] === 'sale' ? 'nav-sale' : ''));
    if (mm && !$(`a[href="${l[0]}"]`, mm)) mm.insertAdjacentHTML('beforeend', mk(l, l[2] === 'sale' ? 'nav-sale' : ''));
    if (foot && !$(`a[href="${l[0]}"]`, foot)) foot.insertAdjacentHTML('beforeend', mk(l));
  });
  const here = location.pathname.split('/')[1];
  $$(`.site-nav a[data-nav="${here === 'collab' ? 'collabs' : here}"]`).forEach((a) => a.setAttribute('aria-current', 'page'));
}

/* ---------- bag: discount code + automatic promos ---------- */
const getCode = () => { try { return localStorage.getItem(CODE_KEY) || ''; } catch (_) { return ''; } };
const setCode = (c) => { try { if (c) localStorage.setItem(CODE_KEY, c); else localStorage.removeItem(CODE_KEY); } catch (_) { /* private mode */ } };
let autoPromos = null;
let codeState = null; // { code, applied, message }

function bagPromoHtml() {
  const code = getCode();
  const autos = (autoPromos || []).map((a) => `<li><svg aria-hidden="true"><use href="#i-penta"/></svg><span>${esc(a.title)}</span></li>`).join('');
  const st = codeState && (codeState.code === code || !codeState.code) ? codeState : null;
  return `<div class="bag-promo" data-bag-promo>
    ${autos ? `<ul class="bag-promo__auto" aria-label="Running offers">${autos}</ul>` : ''}
    <details class="bag-promo__code"${code || codeState ? ' open' : ''}><summary>${code ? `Code <b>${esc(code)}</b>` : 'Have a discount code?'}</summary>
      <form class="bag-promo__form" data-bag-code novalidate>
        <label class="sr" for="bag-code">Discount code</label>
        <input id="bag-code" name="code" value="${esc(code)}" placeholder="Enter code" maxlength="60" autocomplete="off" autocapitalize="characters" spellcheck="false">
        <button class="btn btn--line" type="submit">${code ? 'Update' : 'Apply'}</button>
        ${code ? '<button class="text-btn" type="button" data-bag-code-clear>Remove</button>' : ''}
      </form>
      <p class="form-msg${st ? (st.applied ? ' is-ok' : ' is-error') : ''}" data-bag-code-msg role="status">${st ? esc(st.message) : code ? 'Applied to your total at checkout.' : ''}</p>
    </details>
  </div>`;
}

function paintBagPromo() {
  const foot = $('[data-cart-foot]'); if (!foot || !foot.children.length) return;
  const old = $('[data-bag-promo]', foot);
  const tmp = document.createElement('div'); tmp.innerHTML = bagPromoHtml();
  const next = tmp.firstElementChild;
  if (old) { if (old.outerHTML !== next.outerHTML) old.replaceWith(next); return; }
  const cta = $('.bag__cta', foot) || $('[data-go-checkout]', foot);
  if (cta) cta.insertAdjacentElement('beforebegin', next); else foot.insertAdjacentElement('afterbegin', next);
}

async function checkCode(code, btn) {
  const msg = $('[data-bag-code-msg]');
  if (msg) { msg.className = 'form-msg'; msg.textContent = 'Checking\u2026'; }
  setBusy(btn, true);
  try {
    const r = await api('/api/discount/check', { method: 'POST', body: { code, lines: cart.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) } });
    const message = r.applied ? (r.discount ? `${String(r.message).replace(/\.?$/, '.')} You save ${ngn(r.discount)}.` : r.message) : r.message;
    codeState = { code: r.code, applied: r.applied, message };
    setCode(r.valid ? r.code : '');
    if (!r.valid) codeState.code = '';
  } catch (e) {
    codeState = { code, applied: false, message: e.status === 429 ? e.message : 'That code could not be checked right now. You can still enter it at checkout.' };
  } finally { setBusy(btn, false); }
  paintBagPromo();
  const m = $('[data-bag-code-msg]');
  if (m && codeState && !codeState.code) { m.className = 'form-msg is-error'; m.textContent = codeState.message; }
}

function bagPromo() {
  const foot = $('[data-cart-foot]'); if (!foot) return;
  if (!cart.lines.length) setCode('');
  new MutationObserver(() => { if (!$('[data-bag-promo]', foot) && foot.children.length) paintBagPromo(); }).observe(foot, { childList: true });
  api('/api/promos').then((r) => { autoPromos = r.automatic || []; paintBagPromo(); }).catch(() => { autoPromos = []; });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-bag-code]'); if (!f) return;
    e.preventDefault();
    const v = f.code.value.trim().toUpperCase();
    if (!v) { setCode(''); codeState = null; paintBagPromo(); return; }
    if (!/^[A-Z0-9_-]{2,60}$/.test(v)) { const m = $('[data-bag-code-msg]'); m.className = 'form-msg is-error'; m.textContent = 'Codes use letters and numbers only.'; return; }
    checkCode(v, $('button[type="submit"]', f));
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-bag-code-clear]')) { setCode(''); codeState = null; paintBagPromo(); }
  });
  // Forget the code once the bag is emptied (order placed or cleared).
  window.addEventListener('storage', () => { if (!cart.lines.length) setCode(''); });
  paintBagPromo();
}

/* ---------- WhatsApp as a second channel on sign-up and restock forms ---------- */
const PHONE_RE = /^\+?[\d\s()-]{8,20}$/;
function channelSwitch(form) {
  if (form.dataset.channels) return;
  const email = form.querySelector('input[name="email"]'); if (!email) return;
  form.dataset.channels = '1';
  const id = `ch-${Math.random().toString(36).slice(2, 8)}`;
  email.insertAdjacentHTML('afterend', `<label class="sr" for="${id}">WhatsApp number</label><input id="${id}" class="${email.className}" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" placeholder="WhatsApp, e.g. +234 803 123 4567" maxlength="24" hidden>`);
  const sw = document.createElement('div');
  sw.className = 'ch-switch'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'How should we reach you?');
  sw.innerHTML = '<button type="button" data-ch="email" aria-pressed="true">Email</button><button type="button" data-ch="whatsapp" aria-pressed="false">WhatsApp</button>';
  const anchor = form.querySelector('.notify__t') || null;
  if (anchor) anchor.insertAdjacentElement('afterend', sw); else form.insertAdjacentElement('afterbegin', sw);
}
function channelForms() {
  const scan = () => $$('form[data-notify], form[data-newsletter]').forEach(channelSwitch);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.ch-switch [data-ch]'); if (!b) return;
    const form = b.closest('form'); const wa = b.dataset.ch === 'whatsapp';
    form.dataset.channel = wa ? 'whatsapp' : 'email';
    $$('.ch-switch [data-ch]', form).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const em = form.querySelector('input[name="email"]'); const ph = form.querySelector('input[name="whatsapp"]');
    em.hidden = wa; ph.hidden = !wa; em.required = !wa; ph.required = wa;
    (wa ? ph : em).focus();
  });
  // WhatsApp submissions are handled here; email ones fall through to the existing handlers.
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('form[data-notify], form[data-newsletter]');
    if (!form || form.dataset.channel !== 'whatsapp') return;
    e.preventDefault(); e.stopImmediatePropagation();
    const msg = form.querySelector('[data-form-msg]'); const btn = form.querySelector('button[type="submit"]');
    const phone = form.whatsapp.value.trim();
    msg.className = 'form-msg';
    if (!PHONE_RE.test(phone)) { msg.textContent = 'Enter your WhatsApp number with its country code.'; msg.classList.add('is-error'); form.whatsapp.focus(); return; }
    setBusy(btn, true);
    try {
      const notify = form.hasAttribute('data-notify');
      const r = await api(notify ? '/api/notify' : '/api/newsletter', { method: 'POST', body: notify
        ? { whatsapp: phone, handle: form.handle.value, variant: form.variant.value, website: form.website ? form.website.value : '' }
        : { whatsapp: phone, source: form.dataset.source || 'site', website: form.website ? form.website.value : '' } });
      msg.textContent = notify ? 'Noted. We will message you on WhatsApp when it returns.' : r && r.already ? 'You are already on the list.' : 'You are in. First word on drops comes to your WhatsApp.';
      msg.classList.add('is-ok'); form.whatsapp.value = '';
    } catch (err) { msg.textContent = err.message || 'That did not go through. Try again.'; msg.classList.add('is-error'); }
    finally { setBusy(btn, false); }
  }, true);
}

export function initPromos() {
  const run = (fn) => { try { const r = fn(); if (r && r.catch) r.catch((e) => console.warn('[eos] promo', e)); } catch (e) { console.warn('[eos] promo', e); } };
  run(holdQuickAdd);
  run(promoNav);
  run(bagPromo);
  run(channelForms);
  run(productPage);
}

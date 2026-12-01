import { $, $$, api, boot, esc, ngn, notConfigured, debounce, store } from '../core.js';
import { cart, lineItemHtml, goCheckout, bagWaHref } from '../cart.js';

const S = boot.settings || {};
const zoneOf = (code) => (code === 'LA' ? 'lagos' : ['OG', 'OY', 'OS', 'ON', 'EK'].includes(code) ? 'southWest' : 'other');
const ZONES = { lagos: 'Lagos', southWest: 'South West', other: 'Other states' };
const DRAFT = 'eos:checkout:v1'; // saved delivery details (never payment data)
const SAVE_FIELDS = ['fullName', 'phone', 'email', 'countryCode', 'stateCode', 'region', 'city', 'address', 'postalCode'];

function guessCountry(list) {
  const lang = (navigator.languages && navigator.languages[0]) || navigator.language || '';
  const m = /-([A-Z]{2})$/i.exec(lang);
  const c = m && m[1].toUpperCase();
  return c && list.some((x) => x.code === c) ? c : 'NG';
}

export default function checkout() {
  const root = $('[data-checkout]'); if (!root) return;
  if (!cart.lines.length) {
    root.querySelector('.checkout__grid').innerHTML = '<div class="empty bag-empty"><svg class="bag-empty__sigil" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54" pathLength="1"/><circle cx="60" cy="60" r="40" pathLength="1"/><path d="M60 14 L87 98 L16 46 L104 46 L33 98 Z" pathLength="1"/></svg><h2>Your bag is empty</h2><p>Choose your pieces first, then come back to seal the order.</p><a class="btn btn--ghost" href="/shop"><span>Enter the shop</span><svg class="btn__arrow"><use href="#i-arrow"/></svg></a></div>';
    return;
  }
  if (boot.checkoutMode === 'shopify') { goCheckout(); return; }

  const form = $('[data-checkout-form]', root); const msg = $('[data-form-msg]', form);
  const codeForm = $('[data-code-form]', root); const codeMsg = $('[data-code-msg]', root);
  const totals = $('[data-summary-totals]', root);
  const fallback = $('[data-co-fallback]', form);
  const countries = boot.countries || [{ code: 'NG', name: 'Nigeria' }];
  let code = ''; let quoteCtrl = null;

  /* ---- countries + states ---- */
  const top = countries.slice(0, 12); const rest = countries.slice(12);
  $('[data-countries]', form).innerHTML = `<optgroup label="Popular">${top.map((c) => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</optgroup><optgroup label="All countries">${rest.map((c) => `<option value="${c.code}">${esc(c.name)}</option>`).join('')}</optgroup>`;
  $('[data-states]', form).insertAdjacentHTML('beforeend', boot.states.map((s) => `<option value="${s.code}">${esc(s.name)}</option>`).join(''));
  $('[data-payment-text]', form).textContent = (S.payment && S.payment.instructions) || '';

  // Restore saved details (same device), else guess the country.
  const saved = store.get(DRAFT, {});
  SAVE_FIELDS.forEach((n) => { if (saved[n] && form.elements[n]) form.elements[n].value = saved[n]; });
  if (!form.countryCode.value) form.countryCode.value = guessCountry(countries);
  const remember = debounce(() => { const o = {}; SAVE_FIELDS.forEach((n) => { o[n] = form.elements[n].value; }); store.set(DRAFT, o); }, 400);

  const isNG = () => form.countryCode.value === 'NG';
  const applyCountry = () => {
    const ng = isNG();
    $$('[data-ng-only]', form).forEach((el) => { el.hidden = !ng; });
    $$('[data-intl-only]', form).forEach((el) => { el.hidden = ng; });
    form.stateCode.required = ng;
    form.phone.placeholder = ng ? '0803 000 0000' : '+44 7700 900123';
    $('[data-phone-hint]', form).textContent = ng ? 'We confirm your order on this number.' : 'Include your country code. We confirm your order on WhatsApp.';
    ['stateCode', 'region', 'phone'].forEach((n) => { const f = form.elements[n].closest('.field'); f.classList.remove('is-invalid'); const e = $('.field__err', f); if (e) e.textContent = ''; });
  };
  applyCountry();

  /* ---- summary (desktop aside + mobile collapsible) ---- */
  const items = () => cart.lines.map((l) => lineItemHtml(l, { editable: false })).join('');
  const renderItems = () => {
    $('[data-summary-items]', root).innerHTML = items();
    $('[data-co-mini-items]', root).innerHTML = items();
    const n = cart.count();
    $('[data-co-mini-count]', root).textContent = `(${n})`;
  };
  renderItems();
  const mini = $('[data-co-mini]', root);
  $('[data-co-mini-toggle]', root).addEventListener('click', (e) => {
    const open = !mini.classList.contains('is-open');
    mini.classList.toggle('is-open', open); e.currentTarget.setAttribute('aria-expanded', String(open));
  });

  const localTotals = () => {
    const st = form.stateCode.value;
    if (!isNG()) {
      const fee = (S.shipping || {}).international;
      const c = countries.find((x) => x.code === form.countryCode.value);
      return { subtotal: cart.subtotal(), discount: 0, shipping: fee ?? null, shippingZone: `International, ${c ? c.name : ''}`, total: cart.subtotal() + (fee || 0) };
    }
    const fee = st ? (S.shipping || {})[zoneOf(st)] : null;
    return { subtotal: cart.subtotal(), discount: 0, shipping: fee ?? null, shippingZone: st ? ZONES[zoneOf(st)] : null, total: cart.subtotal() + (fee || 0) };
  };
  const renderTotals = (q) => {
    const noFee = q.shipping === null || q.shipping === undefined;
    const known = !isNG() || form.stateCode.value;
    const ship = noFee
      ? `<div class="is-muted"><dt>Delivery${q.shippingZone ? ` (${esc(q.shippingZone)})` : ''}</dt><dd>${known ? 'Confirmed on WhatsApp' : 'Choose your state'}</dd></div>`
      : `<div><dt>Delivery (${esc(q.shippingZone)})</dt><dd>${ngn(q.shipping)}</dd></div>`;
    totals.innerHTML = `<div><dt>Subtotal</dt><dd>${ngn(q.subtotal)}</dd></div>
      ${q.discount ? `<div><dt>Discount${q.discountCode ? ` (${esc(q.discountCode)})` : ''}</dt><dd>-${ngn(q.discount)}</dd></div>` : ''}
      ${ship}<div class="is-total"><dt>Total</dt><dd>${ngn(q.total)}${noFee ? ' <small>+ delivery</small>' : ''}</dd></div>`;
    $('[data-co-mini-total]', root).textContent = ngn(q.total);
    $('[data-place-total]', form).textContent = ngn(q.total);
  };
  const markLine = (variantId, text) => {
    const l = cart.lines.find((x) => x.variantId === variantId); if (!l) return;
    l.warn = text; l.unavailable = true; renderItems();
  };
  const soldOut = (e) => {
    msg.className = 'form-msg is-error';
    msg.innerHTML = `${esc(e.message)} <button class="text-btn" type="button" data-cart-open>Edit your bag</button>`;
    if (e.details && e.details.variantId) markLine(e.details.variantId, e.message);
  };
  // Bag edited in the drawer while on this page: refresh the summary and totals.
  cart.onChange(() => {
    if (!cart.lines.length) { location.reload(); return; }
    renderItems(); quoteSoon();
    if (!cart.lines.some((l) => l.unavailable) && /sold out|available|left/i.test(msg.textContent)) { msg.textContent = ''; msg.className = 'form-msg'; }
  });
  const quote = async () => {
    renderTotals(localTotals());
    if (!boot.shopifyConfigured) return;
    if (quoteCtrl) quoteCtrl.abort();
    quoteCtrl = typeof AbortController === 'function' ? new AbortController() : null;
    try {
      const q = await api('/api/checkout/quote', { method: 'POST', signal: quoteCtrl && quoteCtrl.signal, body: { lines: cart.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), discountCode: code || undefined, countryCode: form.countryCode.value, stateCode: isNG() ? form.stateCode.value || undefined : undefined } });
      renderTotals(q);
      if (code) {
        codeMsg.className = `form-msg ${q.discountRejected ? 'is-error' : 'is-ok'}`;
        codeMsg.textContent = q.discountRejected ? 'That code does not apply to this order.' : `${code} applied.`;
        if (q.discountRejected) code = '';
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      if (code) { codeMsg.className = 'form-msg is-error'; codeMsg.textContent = notConfigured(e) ? 'Codes open with the first drop.' : 'That code could not be checked. Try again.'; code = ''; }
      if (e.status === 409) { soldOut(e); }
    }
  };
  const quoteSoon = debounce(quote, 250);
  form.stateCode.addEventListener('change', quoteSoon);
  form.countryCode.addEventListener('change', () => { applyCountry(); quoteSoon(); });
  codeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = codeForm.code.value.trim().toUpperCase();
    if (!v) { code = ''; codeMsg.textContent = ''; quote(); return; }
    if (!/^[A-Z0-9_-]+$/.test(v)) { codeMsg.className = 'form-msg is-error'; codeMsg.textContent = 'Codes use letters and numbers only.'; return; }
    code = v; codeMsg.className = 'form-msg'; codeMsg.textContent = 'Checking\u2026'; quote();
  });
  // A code entered in the bag (public/js/promo.js) carries over.
  try { const saved = localStorage.getItem('eos.code'); if (saved && /^[A-Z0-9_-]+$/.test(saved) && !codeForm.code.value) { codeForm.code.value = saved; code = saved; } } catch (_) { /* private mode */ }
  quote();

  /* ---- validation ---- */
  const validators = {
    fullName: (v) => (v.trim().split(/\s+/).length >= 2 && v.trim().length >= 3 ? '' : 'Your first and last name'),
    phone: (v) => {
      const d = v.replace(/[\s().-]/g, '');
      if (isNG()) return /^(\+?234|0)?[789]\d{9}$/.test(d) ? '' : 'A Nigerian number, e.g. 0803 000 0000';
      return /^(\+|00)[1-9]\d{6,14}$/.test(d) ? '' : 'Your number with country code, e.g. +44 7700 900123';
    },
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'A valid email address'),
    stateCode: (v) => (!isNG() || v ? '' : 'Choose your state'),
    city: (v) => (v.trim() ? '' : 'Your city or town'),
    address: (v) => (v.trim().length >= 6 ? '' : 'Your full street address'),
  };
  const check = (name) => {
    const el = form.elements[name]; const field = el.closest('.field');
    const err = validators[name](el.value);
    field.classList.remove('is-invalid'); if (err) { void field.offsetWidth; field.classList.add('is-invalid'); }
    let note = $('.field__err', field);
    if (err && !note) { note = document.createElement('span'); note.className = 'field__err'; field.appendChild(note); }
    if (note) note.textContent = err;
    el.setAttribute('aria-invalid', String(Boolean(err)));
    return !err;
  };
  Object.keys(validators).forEach((n) => form.elements[n].addEventListener('blur', () => { if (form.elements[n].value) check(n); }));

  const showFallback = (why) => {
    fallback.innerHTML = `<div class="co-fallback"><p>${esc(why)} Your bag is saved. You can send the same order to us on WhatsApp and we will complete it with you.</p><a class="btn btn--line" href="${esc(bagWaHref(`Deliver to: ${form.city.value || '-'}, ${isNG() ? (form.stateCode.selectedOptions[0] || {}).text || '' : form.region.value}, ${(form.countryCode.selectedOptions[0] || {}).text || ''}\nName: ${form.fullName.value}`))}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Send order on WhatsApp</span></a></div>`;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.className = 'form-msg'; msg.textContent = ''; fallback.innerHTML = '';
    const bad = Object.keys(validators).filter((n) => !check(n));
    if (bad.length) {
      const el = form.elements[bad[0]];
      el.closest('.field').scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => el.focus({ preventScroll: true }), 350);
      msg.className = 'form-msg is-error'; msg.textContent = bad.length === 1 ? 'One detail needs a look.' : 'A few details need a look.';
      return;
    }
    if (cart.lines.some((l) => l.unavailable)) { msg.className = 'form-msg is-error'; msg.textContent = 'Remove sold out pieces from your bag to continue.'; return; }
    const btn = $('[data-place-order]', form); btn.classList.add('is-busy'); btn.disabled = true;
    try {
      const fd = Object.fromEntries(new FormData(form));
      if (isNG()) { delete fd.region; } else { delete fd.stateCode; }
      const r = await api('/api/checkout', { method: 'POST', body: { ...fd, discountCode: code || undefined, lines: cart.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) } });
      sessionStorage.setItem('eos:lastOrder', JSON.stringify(r.order));
      cart.clear();
      location.href = `/order/success?o=${encodeURIComponent(r.order.orderNumber.replace('#', ''))}`;
    } catch (err) {
      btn.classList.remove('is-busy'); btn.disabled = false;
      msg.className = 'form-msg is-error';
      if (notConfigured(err)) { msg.textContent = 'Online orders are paused for a moment.'; showFallback('Online orders are paused for a moment.'); return; }
      if (err.status === 422 && err.details && err.details.field) {
        const f = form.elements[err.details.field];
        msg.textContent = err.message;
        if (f) { const field = f.closest('.field'); if (field) field.classList.add('is-invalid'); f.focus(); }
        return;
      }
      if (err.status === 409) { soldOut(err); return; }
      if (err.status === 429) { msg.textContent = err.message; showFallback('Too many attempts from this device.'); return; }
      msg.textContent = !err.status ? 'You seem to be offline. Check your connection and try again.' : 'Your order could not be placed just now. Please try again.';
      showFallback(!err.status ? 'The connection dropped.' : 'Something went wrong on our side.');
    }
  });
  $$('input, select, textarea', form).forEach((el) => {
    el.addEventListener('input', () => { if (el.closest('.field')) el.closest('.field').classList.remove('is-invalid'); remember(); });
    el.addEventListener('change', remember);
  });
}

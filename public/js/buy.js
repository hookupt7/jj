// Shared buying helpers: size guide, WhatsApp order link, notify-me (sold out) form.
// Used by the product page and the shop quick view.
import { $, api, boot, esc, ngn, waLink, setBusy, notConfigured } from './core.js';

const S = () => boot.settings || {};

/** Size guide. Measurements come only from the admin (Shipping & payment > Size guide); never invented here. */
export function sizeGuideHtml() {
  const g = S().sizeGuide || { rows: [] };
  const sleeve = g.rows && g.rows.some((r) => r.sleeve);
  const table = g.rows && g.rows.length
    ? `<div class="sizeguide"><table><thead><tr><th scope="col">Size</th><th scope="col">Chest (${esc(g.unit)})</th><th scope="col">Length (${esc(g.unit)})</th>${sleeve ? `<th scope="col">Sleeve (${esc(g.unit)})</th>` : ''}</tr></thead><tbody>${g.rows.map((r) => `<tr><td>${esc(r.size)}</td><td>${esc(r.chest)}</td><td>${esc(r.length)}</td>${sleeve ? `<td>${esc(r.sleeve)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : `<p>Exact measurements for this piece are confirmed on WhatsApp. Send us your usual size and we will tell you which one to take.</p><a class="btn btn--blood" href="${waLink('Hi EOS, I need help with sizing.')}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Ask on WhatsApp</span></a>`;
  return `<h2 id="modal-title">Size guide</h2>${table}${g.note ? `<p class="sizeguide__note">${esc(g.note)}</p>` : ''}
    <div class="sizeguide__how"><p><b>Chest.</b> Lay a top that fits you well flat. Measure straight across, armpit to armpit.</p><p><b>Length.</b> From the highest point of the shoulder down to the hem.</p><p><b>Between sizes?</b> Size up for a heavier, oversized drop. Size down for a closer fit.</p></div>`;
}

/** Size guide for the product's category. Conversions are standard charts; garment
 *  measurements still come only from the admin size guide. */
export function sizeGuideFor(guide, p) {
  const ask = `<p>Message us with your usual size and we will tell you which one to take.</p><a class="btn btn--blood" href="${waLink(`Hi EOS, I need help with sizing for ${p ? p.title : 'a piece'}.`)}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Ask on WhatsApp</span></a>`;
  if (guide === 'footwear') {
    const rows = [[38, 5, 6, 24.0], [39, 6, 7, 24.7], [40, 6.5, 7.5, 25.3], [41, 7.5, 8.5, 26.0], [42, 8, 9, 26.7], [43, 9, 10, 27.3], [44, 9.5, 10.5, 28.0], [45, 10.5, 11.5, 28.7], [46, 11, 12, 29.3]];
    const have = p && p.sizes && p.sizes.length ? p.sizes.map((x) => Number(String(x).replace(/\D+/g, ''))).filter(Boolean) : null;
    const list = have ? rows.filter((r) => have.includes(r[0])) : rows;
    return `<h2 id="modal-title">Size guide</h2><div class="sizeguide"><table><thead><tr><th scope="col">EU</th><th scope="col">UK</th><th scope="col">US (men)</th><th scope="col">Foot (cm)</th></tr></thead><tbody>${list.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3].toFixed(1)}</td></tr>`).join('')}</tbody></table></div>
      <div class="sizeguide__how"><p><b>Foot length.</b> Stand on a sheet of paper, mark heel and longest toe, and measure between the marks.</p><p><b>Between sizes?</b> Take the larger size.</p><p class="sizeguide__note">Standard conversions, given as a guide.</p></div>${ask}`;
  }
  const chart = (title, head, rows, how, note = 'Standard sizing, given as a guide.') => `<h2 id="modal-title">${title}</h2><div class="sizeguide"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="sizeguide__how">${how}<p class="sizeguide__note">${note}</p></div>${ask}`;
  if (guide === 'headwear') {
    return chart('Fit guide', ['Size', 'Head (cm)', 'Head (in)'], [['S / M', '55 \u2013 57', '21.7 \u2013 22.4'], ['M / L', '57 \u2013 59', '22.4 \u2013 23.2'], ['L / XL', '59 \u2013 61', '23.2 \u2013 24'], ['One size', '55 \u2013 60', '21.7 \u2013 23.6']],
      '<p><b>Head size.</b> Wrap a soft tape around your head about 1 cm above the ears and eyebrows.</p><p><b>Between sizes?</b> Take the larger size.</p>');
  }
  if (guide === 'ring') {
    return chart('Ring sizes', ['US', 'UK', 'Inside diameter (mm)'], [[6, 'L\u00BD', '16.5'], [7, 'N\u00BD', '17.3'], [8, 'P\u00BD', '18.1'], [9, 'R\u00BD', '19.0'], [10, 'T\u00BD', '19.8'], [11, 'V\u00BD', '20.6'], [12, 'Y', '21.4'], [13, 'Z+1', '22.2']],
      '<p><b>Inside diameter.</b> Measure straight across the inside of a ring that fits the finger you want to wear it on.</p><p><b>Between sizes?</b> Take the larger size; fingers swell in the heat.</p>');
  }
  if (guide === 'chain') {
    return chart('Length guide', ['Length', 'Where it sits'], [['40 cm / 16 in', 'Base of the neck'], ['45 cm / 18 in', 'On the collarbone'], ['50 cm / 20 in', 'Just below the collarbone'], ['55 cm / 22 in', 'Upper chest'], ['60 cm / 24 in', 'Mid chest']],
      '<p><b>Measure.</b> Lay a chain you own flat and measure clasp to clasp, or run a string around your neck where you want it to sit.</p>');
  }
  if (guide === 'glove') {
    return chart('Glove sizes', ['Size', 'Palm (cm)', 'Palm (in)'], [['S', '18 \u2013 19', '7 \u2013 7.5'], ['M', '20 \u2013 21', '8 \u2013 8.5'], ['L', '22 \u2013 23', '9 \u2013 9.5'], ['XL', '24 \u2013 25', '10 \u2013 10.5']],
      '<p><b>Palm.</b> Wrap a tape around your writing hand just below the knuckles, thumb out.</p><p><b>Between sizes?</b> Take the larger size.</p>');
  }
  if (guide === 'sock') {
    return chart('Sock sizes', ['Size', 'EU shoe', 'UK shoe'], [['S', '36 \u2013 39', '3.5 \u2013 6'], ['M', '40 \u2013 43', '6.5 \u2013 9'], ['L', '44 \u2013 47', '9.5 \u2013 12'], ['One size', '39 \u2013 45', '6 \u2013 10.5']],
      '<p><b>Shoe size.</b> Pick the sock size that covers your usual shoe size.</p>');
  }
  if (guide === 'bag') return `<h2 id="modal-title">Dimensions</h2><div class="sizeguide__how"><p>Capacity, closures and hardware are listed in the description.</p><p>Exact height, width, depth and strap drop are confirmed on request before you order.</p></div>${ask}`;
  if (guide === 'bottoms') {
    const g = S().sizeGuide || {};
    return chart('Size guide', ['Size', 'Waist (cm)', 'Waist (in)', 'Hip (cm)'], [['S', '71 \u2013 76', '28 \u2013 30', '90 \u2013 95'], ['M', '76 \u2013 81', '30 \u2013 32', '95 \u2013 100'], ['L', '81 \u2013 86', '32 \u2013 34', '100 \u2013 105'], ['XL', '86 \u2013 91', '34 \u2013 36', '105 \u2013 110'], ['XXL', '91 \u2013 97', '36 \u2013 38', '110 \u2013 116']],
      `<p><b>Waist.</b> Measure around your natural waist, where you wear your shorts or trousers.</p><p><b>Hip.</b> Measure around the widest part of your hips.</p><p><b>Between sizes?</b> Size up for a looser fit.</p>${g.note ? `<p>${esc(g.note)}</p>` : ''}`, 'Standard body measurements, given as a guide.');
  }
  if (guide === 'tops') return sizeGuideHtml();
  return `<h2 id="modal-title">Details</h2><div class="sizeguide__how"><p>Measurements for this piece are available on request.</p></div>${ask}`;
}

/** Prefilled WhatsApp order message for a product (and the chosen variant, if any). */
export function waOrderHref(p, v, qty = 1) {
  const parts = [`Hi EOS, I want to order: ${p.title}`];
  if (v && v.title && v.title !== 'Default Title') parts.push(`Option: ${v.title}`);
  parts.push(`Quantity: ${qty}`);
  parts.push(`Price: ${ngn(v ? v.price : p.price)}${qty > 1 ? ' each' : ''}`);
  parts.push(`${location.origin}/product/${p.handle}`);
  return waLink(parts.join('\n'));
}

/** "Notify me" form for a sold-out piece or size. Saved as a tagged Shopify customer. */
export function notifyHtml(p, v) {
  const what = v && v.title && v.title !== 'Default Title' ? `${p.title}, ${v.title}` : p.title;
  return `<form class="notify" data-notify novalidate>
    <p class="notify__t">Sold out. Want to know the moment it returns?</p>
    <input type="hidden" name="handle" value="${esc(p.handle)}"><input type="hidden" name="variant" value="${esc(v ? v.title : '')}">
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <div class="notify__row"><label class="sr" for="notify-${esc(p.handle)}">Email for ${esc(what)}</label><input id="notify-${esc(p.handle)}" name="email" type="email" inputmode="email" autocomplete="email" placeholder="Your email" maxlength="254" required><button class="btn btn--line" type="submit"><span>Notify me</span></button></div>
    <p class="form-msg" data-form-msg role="status"></p>
  </form>`;
}

let bound = false;
export function bindNotify() {
  if (bound) return; bound = true;
  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-notify]'); if (!form) return;
    e.preventDefault();
    const msg = $('[data-form-msg]', form); const btn = $('button[type="submit"]', form);
    const email = form.email.value.trim();
    msg.className = 'form-msg';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = 'That email will not reach us.'; msg.classList.add('is-error'); form.email.focus(); return; }
    setBusy(btn, true);
    try {
      await api('/api/notify', { method: 'POST', body: { email, handle: form.handle.value, variant: form.variant.value, website: form.website.value } });
      msg.textContent = 'Noted. You will hear when it returns.'; msg.classList.add('is-ok'); form.email.value = '';
    } catch (err) {
      msg.textContent = notConfigured(err) ? 'Message us on WhatsApp and we will tell you when it returns.' : err.message;
      msg.classList.add('is-error');
    } finally { setBusy(btn, false); }
  });
}

'use strict';
const express = require('express');
const config = require('../config');
const settings = require('../settings');
const catalog = require('../shopify/catalog');
const orders = require('../shopify/orders');
const customers = require('../shopify/customers');
const storefront = require('../shopify/storefront');
const v = require('../lib/validate');
const { ah, AppError } = require('../lib/errors');
const rateLimit = require('../lib/rateLimit');
const { STATES } = require('../lib/nigeria');
const { COUNTRY_CODES } = require('../lib/countries');
const { cutout } = require('../lib/cutout');
const promos = require('../shopify/promos');
const { isLocked, slugify } = require('../lib/promo');

const router = express.Router();
const formLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 30 });
const checkoutLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 12, message: 'Too many orders from this device. Message us on WhatsApp.' });
const trackLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20 });

const publicCache = (res, seconds = 30) => res.setHeader('Cache-Control', `public, max-age=${seconds}, stale-while-revalidate=60`);
const listParam = (q) => v.list(q, 'filter', { max: 20 }).map((s) => s.slice(0, 60));

router.get('/config', ah(async (req, res) => {
  const s = await settings.get();
  res.setHeader('Cache-Control', 'no-cache');
  res.json({
    shopifyConfigured: config.shopify.configured,
    checkoutMode: config.checkoutMode,
    currency: 'NGN',
    contact: config.contact,
    states: STATES,
    settings: settings.publicView(s),
  });
}));

router.get('/products', ah(async (req, res) => {
  const q = req.query;
  const s = await settings.get();
  const params = {
    q: v.str(q.q, 'q', { max: 80 }),
    type: listParam(q.type), size: listParam(q.size), colour: listParam(q.colour),
    min: q.min ? v.money(q.min, 'min') : null, max: q.max ? v.money(q.max, 'max') : null,
    sort: v.oneOf(q.sort || 'featured', 'sort', ['featured', 'newest', 'price-asc', 'price-desc', 'title']),
    page: v.int(q.page, 'page', { min: 1, max: 1000 }) || 1,
    per: v.int(q.per, 'per', { min: 1, max: 48 }) || 12,
    collection: q.collection ? v.handle(q.collection, 'collection') : '',
    handles: q.handles ? v.list(q.handles, 'handles', { max: 24 }) : null,
    available: v.bool(q.available), sale: v.bool(q.sale),
    collab: q.collab ? slugify(v.str(q.collab, 'collab', { max: 60 })) : '',
  };
  const r = await catalog.query(params, s.featured.productHandles);
  publicCache(res);
  res.json({ ...r, items: r.items.map(catalog.card) });
}));

router.get('/products/:handle', ah(async (req, res) => {
  const handle = v.handle(req.params.handle);
  const p = await catalog.productByHandle(handle);
  if (!p) throw new AppError('NOT_FOUND', 'This piece does not exist, or no longer does.', 404);
  const all = await catalog.allProducts();
  publicCache(res);
  const { gid, ...pub } = p;
  pub.drop = { ...p.drop, locked: isLocked(p.drop) };
  res.json({ product: pub, related: catalog.related(all, p).map(catalog.card) });
}));

// Product image on the dark stage: white studio backgrounds keyed out.
router.get('/img', ah(async (req, res) => {
  const src = String(req.query.src || '');
  const w = Math.max(100, Math.min(1600, Number(req.query.w) || 720));
  try {
    const out = await cutout(src, w);
    res.setHeader('Content-Type', out.type);
    res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
    res.setHeader('X-Cutout', out.cut ? '1' : '0');
    res.send(out.buf);
  } catch (e) {
    if (e.status === 400) return res.status(400).json({ error: { code: 'BAD_IMAGE', message: e.message } });
    res.redirect(302, src && /^https:\/\/cdn\.shopify\.com\//.test(src) ? src : '/img/og.jpg');
  }
}));

router.get('/collections', ah(async (req, res) => {
  const list = await catalog.allCollections();
  publicCache(res);
  res.json({ items: list.map(({ gid, ...c }) => c) });
}));

router.get('/collections/:handle', ah(async (req, res) => {
  const handle = v.handle(req.params.handle);
  const c = (await catalog.allCollections()).find((x) => x.handle === handle);
  if (!c) throw new AppError('NOT_FOUND', 'No such collection.', 404);
  const { gid, ...pub } = c;
  publicCache(res);
  res.json({ collection: pub });
}));

// Brand collaborations (product tag collab:<Brand>, or a collection whose handle starts with collab-).
router.get('/collabs', ah(async (req, res) => {
  publicCache(res, 60);
  res.json({ items: (await catalog.collabs()).map(({ story, seo, ...c }) => c) });
}));
router.get('/collabs/:slug', ah(async (req, res) => {
  const slug = slugify(v.str(req.params.slug, 'collab', { max: 60 }));
  const c = (await catalog.collabs()).find((x) => x.slug === slug);
  if (!c) throw new AppError('NOT_FOUND', 'No such collaboration.', 404);
  const all = await catalog.allProducts();
  publicCache(res, 60);
  res.json({ collab: c, items: all.filter((p) => p.collab && p.collab.slug === slug).map(catalog.card) });
}));

// Automatic promos running now (shown in the bag; they apply by themselves at checkout).
router.get('/promos', ah(async (req, res) => {
  let automatic = [];
  try { automatic = await promos.activeAutomatic(); } catch (e) { console.warn('[promos]', e.message); }
  publicCache(res, 60);
  res.json({ automatic });
}));

// Discount code check for the bag. With lines, Shopify also prices the order (draftOrderCalculate).
const codeLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 40, message: 'Too many tries. Wait a few minutes and try again.' });
router.post('/discount/check', codeLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const code = v.str(b.code, 'discount code', { required: true, max: 60, pattern: /^[A-Za-z0-9_\-]+$/ });
  const info = await promos.checkCode(code);
  let quote = null;
  if (info.valid && Array.isArray(b.lines) && b.lines.length) {
    try { quote = await orders.quote({ lines: b.lines, discountCode: code, stateCode: null }, await settings.get()); } catch (_) { quote = null; }
  }
  const applied = quote ? !quote.discountRejected : info.valid;
  const msg = !info.valid
    ? ({ expired: 'That code has expired.', scheduled: 'That code is not active yet.', inactive: 'That code is not active.' })[info.reason] || 'That code does not exist.'
    : !applied ? (info.minimum && info.minimum.subtotal ? `Spend ${'\u20A6'}${info.minimum.subtotal.toLocaleString('en-NG')} or more to use this code.`
      : info.minimum && info.minimum.quantity ? `Add ${info.minimum.quantity} or more pieces to use this code.` : 'That code does not apply to the pieces in your bag.')
      : info.summary || 'Code applied.';
  res.json({ code: code.toUpperCase(), valid: info.valid, applied, message: msg, summary: info.summary || '', freeShipping: Boolean(info.freeShipping), discount: quote ? quote.discount : null, total: quote ? quote.total : null });
}));

router.get('/search', ah(async (req, res) => {
  const q = v.str(req.query.q, 'q', { max: 80 });
  if (!q) return res.json({ items: [] });
  const r = await catalog.query({ q, per: 8, sort: 'featured' });
  publicCache(res, 20);
  res.json({ items: r.items.map(catalog.card), total: r.total });
}));

router.get('/lookbook', ah(async (req, res) => {
  const all = await catalog.allProducts();
  const frames = [];
  for (const p of all) p.images.forEach((img, i) => frames.push({ ...img, handle: p.handle, title: p.title, type: p.type, index: i }));
  publicCache(res, 60);
  res.json({ items: frames.slice(0, 60) });
}));

// Fresh price + stock for cart lines (drawer refresh).
router.post('/cart/validate', formLimiter, ah(async (req, res) => {
  const lines = Array.isArray(req.body.lines) ? req.body.lines.slice(0, 30) : [];
  const all = await catalog.allProducts();
  const out = lines.map((l) => {
    for (const p of all) {
      const vr = p.variants.find((x) => x.id === l.variantId);
      if (vr) return { variantId: vr.id, price: vr.price, available: !isLocked(p.drop) && (vr.available || Boolean(p.drop && p.drop.preorder)), stock: p.drop && p.drop.preorder ? null : vr.stock, locked: isLocked(p.drop) || undefined };
    }
    return { variantId: l.variantId, gone: true };
  });
  res.json({ lines: out });
}));

const countryParam = (x) => {
  const c = String(x || 'NG').toUpperCase();
  if (!COUNTRY_CODES.has(c)) throw new AppError('VALIDATION', 'Choose your country.', 422, { field: 'countryCode' });
  return c;
};
const discountParam = (x) => v.str(x, 'discount code', { max: 60, pattern: /^[A-Za-z0-9_\-]+$/ });

router.post('/checkout/quote', formLimiter, ah(async (req, res) => {
  const s = await settings.get();
  const b = req.body || {};
  const countryCode = countryParam(b.countryCode);
  const stateCode = countryCode === 'NG' && b.stateCode ? v.oneOf(b.stateCode, 'state', STATES.map((x) => x.code)) : null;
  res.json(await orders.quote({ lines: b.lines, discountCode: discountParam(b.discountCode), stateCode, countryCode }, s));
}));

router.post('/checkout', checkoutLimiter, ah(async (req, res) => {
  if (config.checkoutMode !== 'draft_order') throw new AppError('WRONG_MODE', 'Use Shopify checkout.', 400);
  const s = await settings.get();
  const b = req.body || {};
  if (b.website) throw new AppError('VALIDATION', 'Rejected.', 422); // honeypot
  const countryCode = countryParam(b.countryCode);
  const ng = countryCode === 'NG';
  const form = {
    fullName: v.str(b.fullName, 'full name', { required: true, min: 3, max: 80 }),
    phone: v.phoneAny(b.phone, 'phone', { country: countryCode }),
    email: v.email(b.email),
    countryCode,
    stateCode: ng ? v.oneOf(b.stateCode, 'stateCode', STATES.map((x) => x.code)) : null,
    region: ng ? '' : v.str(b.region, 'state / region', { max: 60 }),
    postalCode: v.str(b.postalCode, 'postcode', { max: 12 }),
    city: v.str(b.city, 'city', { required: true, max: 60 }),
    address: v.str(b.address, 'address', { required: true, min: 6, max: 200 }),
    note: v.str(b.note, 'note', { max: 500 }),
    discountCode: discountParam(b.discountCode),
    lines: b.lines,
  };
  const order = await orders.createDraftOrder(form, s);
  catalog.invalidate();
  res.status(201).json({ order });
}));

router.post('/checkout/shopify', checkoutLimiter, ah(async (req, res) => {
  if (config.checkoutMode !== 'shopify') throw new AppError('WRONG_MODE', 'Shopify checkout is not enabled.', 400);
  const lines = await orders.resolveLines((req.body || {}).lines);
  const url = await storefront.createCheckout(lines, discountParam((req.body || {}).discountCode));
  res.json({ checkoutUrl: url });
}));

router.post('/newsletter', formLimiter, ah(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  const source = v.str(b.source, 'source', { max: 30 }) || 'site';
  if (b.whatsapp && !b.email) {
    const phone = customers.phoneIntl(v.str(b.whatsapp, 'WhatsApp number', { max: 24, required: true }));
    if (!phone) throw new AppError('VALIDATION', 'Enter your WhatsApp number with its country code, e.g. +234 803 123 4567.', 422, { field: 'whatsapp' });
    const r = await customers.whatsappOptIn(phone, { source });
    return res.json({ ok: true, already: r.already });
  }
  const email = v.email(b.email);
  const r = await customers.subscribe(email, source);
  res.json({ ok: true, already: r.already });
}));

router.post('/notify', formLimiter, ah(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  const handle = v.handle(b.handle);
  const variant = v.str(b.variant, 'variant', { max: 60 });
  if (b.whatsapp && !b.email) {
    const phone = customers.phoneIntl(v.str(b.whatsapp, 'WhatsApp number', { max: 24, required: true }));
    if (!phone) throw new AppError('VALIDATION', 'Enter your WhatsApp number with its country code, e.g. +234 803 123 4567.', 422, { field: 'whatsapp' });
    await customers.whatsappOptIn(phone, { source: 'restock', handle, variant, marketing: false });
    return res.json({ ok: true });
  }
  const email = v.email(b.email);
  await customers.notify(email, handle, variant);
  res.json({ ok: true });
}));

router.post('/orders/track', trackLimiter, ah(async (req, res) => {
  const b = req.body || {};
  const num = v.str(b.orderNumber, 'order number', { required: true, max: 20 });
  const raw = String(b.phone || '');
  const phone = /^\s*(\+|00)/.test(raw) && !/^\s*(\+|00)\s*234/.test(raw) ? v.phoneAny(raw) : v.phoneNG(raw);
  res.json({ order: await orders.track(num, phone) });
}));

// Client error beacon (helps debug phones we can't test directly). Logged to Render logs only.
const logLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 40 });
router.post('/client-log', logLimiter, (req, res) => {
  const b = req.body || {}; const s = (v, n) => String(v == null ? '' : v).slice(0, n);
  console.log('[client]', JSON.stringify({ kind: s(b.kind, 20), msg: s(b.msg, 400), src: s(b.src, 200), line: Number(b.line) || 0, page: s(b.page, 120), booted: !!b.booted, ua: s(b.ua, 220) }));
  res.status(204).end();
});

router.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown endpoint' } }));

module.exports = router;

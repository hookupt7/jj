'use strict';
const { COUNTRIES } = require('../lib/countries');
const express = require('express');
const config = require('../config');
const settings = require('../settings');
const catalog = require('../shopify/catalog');
const { render, ngn, baseUrl } = require('../render');
const { esc } = require('../lib/html');
const { ZONE_LABELS } = require('../lib/nigeria');

const router = express.Router();
const safe = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const tryShopify = async (fn) => { try { return await fn(); } catch (_) { return null; } };

const titleLines = (t) => {
  const words = String(t).trim().split(/\s+/);
  const lines = words.length >= 3 ? [words[0], words.slice(1).join(' ')] : words;
  return lines.map((l, i) => `<span class="hero__line hero__line--${i + 1}" aria-hidden="true"><span>${esc(l)}</span></span>`).join('');
};

/** First page of the shop grid, rendered into the boot data so the phone does not wait for a second
 *  round trip to /api/products, plus preload hints for the first two card images (LCP). Only for the
 *  default view (no filters in the URL); anything else loads through the API as before. */
const CARD_SIZES = '(min-width:1100px) 25vw, (min-width:700px) 33vw, 50vw';
const stageUrl = (src, w) => (/cdn\.shopify\.com|shopifycdn/.test(src || '') ? `/api/img?w=${w}&src=${encodeURIComponent(src)}` : src);
const NO_INITIAL = { data: { tabsAttr: ' hidden', tabsHtml: '', resultCount: '', gridHtml: '' } };
// Same markup as skeletonCards() in public/js/cards.js: holds the grid's height until the cards render.
const skeletons = (n) => '<div class="pc pc--skel" aria-hidden="true"><div class="pc__stage skel"></div><div class="pc__body"><span></span><span></span></div></div>'.repeat(n);
async function shopInitial(req, collection) {
  if (Object.keys(req.query || {}).length) return NO_INITIAL;
  try {
    const s = await settings.get();
    const r = await catalog.query({ q: '', type: [], size: [], colour: [], min: null, max: null, sort: 'featured', page: 1, per: 12, collection: collection || '', handles: null, available: false, sale: false }, s.featured.productHandles);
    const items = r.items.map(catalog.card);
    const key = new URLSearchParams({ per: 12, ...(collection ? { collection } : {}) }).toString();
    const preload = items.slice(0, 2).map((p) => {
      const ci = p.colourImages || {}; const c0 = (p.colours || [])[0];
      const img = (p.images || [])[Number.isInteger(ci[c0]) ? ci[c0] : 0];
      if (!img || !/cdn\.shopify\.com|shopifycdn/.test(img.src)) return '';
      const set = [360, 540, 720, 960, 1280].map((w) => `${stageUrl(img.src, w)} ${w}w`).join(', ');
      return `<link rel="preload" as="image" href="${esc(stageUrl(img.src, 720))}" imagesrcset="${esc(set)}" imagesizes="${esc(CARD_SIZES)}" fetchpriority="high" crossorigin="anonymous">`;
    }).join('\n');
    // Count + category tabs in the HTML too, so nothing above the grid jumps when the script fills them in.
    const types = (r.facets && r.facets.types) || [];
    const tabsHtml = types.length < 2 ? '' : [['', 'All'], ...types.map((t) => [t.name, t.name])]
      .map(([val, label]) => `<button type="button" data-tab="${esc(val)}" aria-pressed="${!val}">${esc(label)}</button>`).join('');
    const data = { tabsAttr: tabsHtml ? '' : ' hidden', tabsHtml, resultCount: r.total ? `${r.total} piece${r.total === 1 ? '' : 's'}` : '', gridHtml: skeletons(Math.min(items.length, 12)) };
    return { boot: { shopInitial: { key, data: { ...r, items } } }, headExtra: preload, data };
  } catch (_) { return NO_INITIAL; }
}

router.get('/', safe(async (req, res) => {
  const s = await settings.get();
  const base = baseUrl(req);
  const ld = [
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'EOS', alternateName: 'Enemy of Swag', url: `${base}/`, logo: `${base}/img/eos-logo-512.png`, sameAs: [config.contact.tiktok].filter((u) => /^https?:\/\//.test(u || '')) },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'EOS, Enemy of Swag', url: `${base}/`, potentialAction: { '@type': 'SearchAction', target: `${base}/shop?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
  ];
  const headExtra = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  await render(req, res, 'home', { settings: s, headExtra, data: { heroTitleLines: titleLines(s.hero.title) } });
}));

router.get('/shop', safe(async (req, res) => {
  const init = await shopInitial(req, '');
  await render(req, res, 'shop', { ...init, title: 'Shop', description: 'Shop EOS streetwear. Tees and pieces for the ones who were never interested in being understood. Delivery anywhere in Nigeria.', data: { ...init.data, heading: 'The shop', kicker: 'Shop', collectionHandle: '', collectionIntro: '' } });
}));

router.get('/sale', safe(async (req, res) => {
  await render(req, res, 'shop', { title: 'Sale', description: 'EOS pieces with a reduced price, for a limited time.', canonicalPath: '/sale', boot: { forceSale: true }, data: { heading: 'The sale', kicker: 'Reduced', collectionHandle: '', collectionIntro: '<p class="page-hero__lede">Marked down for a limited time. When a size is gone, it is gone.</p>' } });
}));

// Brand collaborations: /collabs lists them, /collab/<brand> is the co-branded landing page.
router.get('/collabs', safe(async (req, res) => render(req, res, 'collabs', { title: 'Collaborations', description: 'EOS collaborations with other brands and artists.' })));
router.get('/collab/:slug', safe(async (req, res, next) => {
  const slug = String(req.params.slug).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) return next();
  const list = config.shopify.configured ? await tryShopify(() => catalog.collabs()) : [];
  const c = (list || []).find((x) => x.slug === slug);
  if (!c) return next();
  await render(req, res, 'collab', {
    title: (c.seo && c.seo.title) || `EOS \u00D7 ${c.name}`,
    description: (c.seo && c.seo.description) || c.excerpt || `EOS \u00D7 ${c.name}: the collaboration.`,
    ogImage: c.image ? c.image.src : undefined,
    data: { collabSlug: c.slug, collabName: c.name, collabStory: c.story || '', collabCount: `${c.count} piece${c.count === 1 ? '' : 's'}` },
  });
}));

router.get('/collections', safe(async (req, res) => render(req, res, 'collections', { title: 'Collections', description: 'Every EOS collection in one place. Streetwear from Nigeria, each drop its own ritual.' })));

router.get('/collections/:handle', safe(async (req, res, next) => {
  const handle = String(req.params.handle).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(handle)) return next();
  const c = config.shopify.configured ? await tryShopify(async () => (await catalog.allCollections()).find((x) => x.handle === handle)) : null;
  if (config.shopify.configured && !c) return next(); // unknown collection -> 404 page
  const title = c ? c.title : handle.replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
  const init = await shopInitial(req, handle);
  await render(req, res, 'shop', {
    ...init,
    title: (c && c.seo && c.seo.title) || title,
    description: (c && ((c.seo && c.seo.description) || c.excerpt)) || undefined,
    ogImage: c && c.image ? c.image.src : undefined,
    data: { ...init.data, heading: title, kicker: 'Collection', collectionHandle: handle, collectionIntro: c && c.excerpt ? `<p class="page-hero__lede">${esc(c.excerpt)}</p>` : '' },
  });
}));

router.get('/product/:handle', safe(async (req, res, next) => {
  const handle = String(req.params.handle).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(handle)) return next();
  const all = config.shopify.configured ? await tryShopify(() => catalog.allProducts()) : null;
  const p = all ? all.find((x) => x.handle === handle) || null : null;
  if (all && !p) return next(); // unknown or hidden product -> 404 page
  let headExtra = '';
  if (p) {
    const base = baseUrl(req);
    const ld = {
      '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.excerpt, image: p.images.map((i) => i.src), sku: p.id,
      brand: { '@type': 'Brand', name: 'EOS' },
      offers: { '@type': 'AggregateOffer', priceCurrency: 'NGN', lowPrice: p.price, highPrice: p.maxPrice, availability: p.available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock', url: `${base}/product/${p.handle}` },
    };
    headExtra = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
    const ci = p.colourImages && req.query.colour != null ? p.colourImages[String(req.query.colour)] : undefined;
    const first = p.images[ci != null ? ci : 0] || p.images[0];
    if (first) {
      // Must match the gallery's first <img> (public/js/media.js stageImg) so the browser reuses the preload.
      const isShop = /cdn\.shopify\.com/.test(first.src);
      const u = (w) => (isShop ? `/api/img?w=${w}&src=${encodeURIComponent(first.src)}` : first.src);
      headExtra += `<link rel="preload" as="image" href="${esc(u(960))}"${isShop ? ` imagesrcset="${esc([360, 540, 720, 960, 1280].map((w) => `${u(w)} ${w}w`).join(', '))}" imagesizes="(min-width:1000px) 52vw, 100vw"` : ''} fetchpriority="high"${isShop ? ' crossorigin="anonymous"' : ''}>`;
    }
  }
  await render(req, res, 'product', {
    title: p ? (p.seo.title || p.title) : 'Product',
    description: p ? (p.seo.description || p.excerpt || undefined) : undefined,
    ogImage: p && p.images[0] ? p.images[0].src : undefined,
    ogType: p ? 'product' : 'website',
    status: config.shopify.configured && !p ? 404 : 200,
    robots: p ? 'index, follow' : 'noindex',
    headExtra,
    data: { handle, productTitle: p ? p.title : '' },
  });
}));

router.get('/about', safe(async (req, res) => render(req, res, 'about', { title: 'About & manifesto', description: 'EOS (Enemy of Swag): streetwear from Nigeria for the ones who were never interested in being understood. The world was never your uniform.' })));
router.get('/its-us', (req, res) => res.redirect(301, '/'));
router.get('/join', safe(async (req, res) => render(req, res, 'join', { title: 'Join the cult', description: 'Join the EOS circle. First word on drops and restocks. No noise. Leave whenever you want.' })));
// Old home-page anchors and likely guesses land on the pages that now hold that content.
router.get(['/manifesto'], (req, res) => res.redirect(301, '/about'));
router.get(['/lookbook', '/film'], (req, res) => res.redirect(301, '/'));
router.get(['/cult', '/join-the-cult', '/newsletter'], (req, res) => res.redirect(301, '/join'));
router.get('/contact', safe(async (req, res) => render(req, res, 'contact', { title: 'Contact', description: 'Reach EOS on WhatsApp, phone, email or TikTok.' })));

function shippingSummary(s) {
  const set = Object.entries(ZONE_LABELS).filter(([k]) => s.shipping[k] !== null && s.shipping[k] !== undefined);
  if (!set.length) return 'The delivery fee for your address is confirmed on WhatsApp.';
  return set.map(([k, l]) => `${l}: ${ngn(s.shipping[k])}`).join('. ') + '.' + (set.length < 3 ? ' Other zones are confirmed on WhatsApp.' : '');
}
router.get('/faq', safe(async (req, res) => {
  const s = await settings.get();
  await render(req, res, 'faq', { settings: s, title: 'FAQ', description: 'How to pay, delivery across Nigeria, sizing, returns and drops. Answers to the questions EOS gets most.', data: { payment: s.payment.instructions, returns: s.policies.returns, shippingSummary: shippingSummary(s) } });
}));
router.get('/shipping-returns', safe(async (req, res) => {
  const s = await settings.get();
  const feeRows = Object.entries(ZONE_LABELS).map(([k, l]) => `<tr><td>${esc(l)}</td><td>${s.shipping[k] === null || s.shipping[k] === undefined ? 'Delivery fee confirmed on WhatsApp' : esc(ngn(s.shipping[k]))}</td></tr>`).join('');
  const returnsHtml = s.policies.returns.split(/\n{2,}|\r\n\r\n/).map((p) => `<p>${esc(p)}</p>`).join('');
  await render(req, res, 'shipping-returns', { settings: s, title: 'Shipping & returns', description: 'EOS delivery fees by zone, delivery times across Nigeria, and how returns and exchanges work.', data: { feeRows, returnsHtml, payment: s.payment.instructions, shippingNote: s.shipping.note } });
}));
router.get('/privacy', safe(async (req, res) => render(req, res, 'privacy', { title: 'Privacy', description: 'What EOS collects when you order or join the list, why, and how to have it removed.' })));
router.get('/terms', safe(async (req, res) => render(req, res, 'terms', { title: 'Terms', description: 'The terms for ordering from EOS: orders, payment, delivery, returns and pre-orders.' })));
router.get('/checkout', safe(async (req, res) => render(req, res, 'checkout', { title: 'Checkout', robots: 'noindex', boot: { countries: COUNTRIES } })));
router.get('/order/success', safe(async (req, res) => render(req, res, 'success', { title: 'Order placed', robots: 'noindex' })));
router.get('/track', safe(async (req, res) => render(req, res, 'track', { title: 'Track your order', description: 'Check the status of your EOS order with your order number and phone or email.' })));
router.get('/wishlist', safe(async (req, res) => render(req, res, 'wishlist', { title: 'Wishlist', robots: 'noindex' })));

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /checkout\nDisallow: /order/\nSitemap: ${baseUrl(req)}/sitemap.xml\n`);
});
router.get('/sitemap.xml', safe(async (req, res) => {
  const base = baseUrl(req);
  const urls = ['/', '/shop', '/sale', '/collabs', '/collections', '/about', '/join', '/contact', '/faq', '/shipping-returns', '/track', '/privacy', '/terms'];
  if (config.shopify.configured) {
    const [ps, cs] = await Promise.all([tryShopify(() => catalog.allProducts()), tryShopify(() => catalog.allCollections())]);
    (ps || []).forEach((p) => urls.push(`/product/${p.handle}`));
    (cs || []).forEach((c) => urls.push(`/collections/${c.handle}`));
    ((await tryShopify(() => catalog.collabs())) || []).forEach((c) => urls.push(`/collab/${c.slug}`));
  }
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(base + u)}</loc></url>`).join('')}</urlset>`);
}));
router.get('/site.webmanifest', (req, res) => {
  res.type('application/manifest+json').send(JSON.stringify({
    name: 'EOS, Enemy of Swag', short_name: 'EOS', start_url: '/', display: 'standalone', background_color: '#050505', theme_color: '#050505',
    icons: [{ src: '/img/eos-logo-512.png', sizes: '512x512', type: 'image/png' }, { src: '/img/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  }));
});

module.exports = router;

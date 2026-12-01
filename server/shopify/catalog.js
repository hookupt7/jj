'use strict';
// Storefront reads. Everything comes from the Admin API server-side and is cached.
const config = require('../config');
const cache = require('../lib/cache');
const { gql, paginate, numericId } = require('./client');
const { sanitize, stripTags } = require('../lib/html');
const promo = require('../lib/promo');

// Owner rule: no "Handmade" / "Made to order" wording anywhere on the site, even if it is in Shopify copy or tags.
const CRAFT = /\b(sewn by hand|hand[\s-]?made|hand[\s-]?sewn|made[\s-]to[\s-]order)\b/i;
const CRAFT_SENTENCE = /[^.!?<>]*\b(?:sewn by hand|hand[\s-]?made|hand[\s-]?sewn|made[\s-]to[\s-]order)\b[^.!?<>]*[.!?]?\s*/gi;
const noCraft = (html) => String(html || '').replace(CRAFT_SENTENCE, '').replace(/<p>\s*<\/p>/gi, '').trim();

const TTL = config.catalogCacheSeconds;

const PRODUCT_FIELDS = `
  id handle title descriptionHtml productType tags vendor status createdAt publishedAt updatedAt
  totalInventory tracksInventory
  seo { title description }
  options { name optionValues { name } }
  media(first: 10) { nodes { ... on MediaImage { id alt image { url width height altText } } } }
  variants(first: 30) { nodes {
    id title price compareAtPrice availableForSale inventoryQuantity inventoryPolicy
    selectedOptions { name value }
    inventoryItem { tracked }
    media(first: 1) { nodes { ... on MediaImage { image { url } } } }
  } }
  collections(first: 8) { nodes { handle title dropAt: metafield(namespace: "eos", key: "drop_at") { value } } }
  drop: metafield(namespace: "eos", key: "drop") { value }
`;

const isSize = (n) => /^size$/i.test(n || '');
const isColour = (n) => /^colou?r$/i.test(n || '');
const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', '4XL', 'OS', 'ONE SIZE'];
const sizeRank = (s) => { const i = SIZE_ORDER.indexOf(String(s).toUpperCase()); return i === -1 ? 99 : i; };

function parseDrop(raw) {
  if (!raw) return { preorder: false, dropAt: null };
  try {
    const j = JSON.parse(raw);
    return { preorder: Boolean(j.preorder), dropAt: j.dropAt || null, note: j.note || '' };
  } catch (_) { return { preorder: false, dropAt: null }; }
}

// Colour value -> index of its image. Variant media wins; otherwise the image
// whose alt text starts with the colour, or whose file name carries it.
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const reEsc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function colourImageMap(colourOpt, variants, images) {
  const out = {};
  const base = (u) => String(u || '').split('?')[0];
  colourOpt.values.forEach((c) => {
    const v = variants.find((x) => x.options[colourOpt.name] === c && x.image);
    let i = v ? images.findIndex((im) => base(im.src) === base(v.image)) : -1;
    if (i < 0) {
      const re = new RegExp(`^${reEsc(c.trim())}(?![\\w/])`, 'i');
      i = images.findIndex((im) => re.test(String(im.alt || '').trim()));
    }
    if (i < 0) {
      const s = slug(c);
      i = images.findIndex((im) => { const f = base(im.src).split('/').pop().toLowerCase().replace(/\.[a-z]+$/, ''); return f.split(/[-_]/).some((part) => part === s); });
    }
    if (i >= 0) out[c] = i;
  });
  return out;
}

function mapProduct(p) {
  const variants = p.variants.nodes.map((vr) => {
    const opts = Object.fromEntries(vr.selectedOptions.map((o) => [o.name, o.value]));
    const tracked = Boolean(vr.inventoryItem && vr.inventoryItem.tracked) && vr.inventoryPolicy === 'DENY';
    return {
      id: vr.id,
      title: vr.title === 'Default Title' ? '' : vr.title,
      price: Number(vr.price),
      compareAt: vr.compareAtPrice && Number(vr.compareAtPrice) > Number(vr.price) ? Number(vr.compareAtPrice) : null,
      available: Boolean(vr.availableForSale),
      stock: tracked ? Math.max(0, vr.inventoryQuantity || 0) : null,
      options: opts,
      image: (vr.media && vr.media.nodes && vr.media.nodes[0] && vr.media.nodes[0].image && vr.media.nodes[0].image.url) || null,
    };
  });
  const images = p.media.nodes.filter((m) => m && m.image).map((m) => ({
    src: m.image.url, alt: m.alt || m.image.altText || p.title, w: m.image.width || null, h: m.image.height || null,
  }));
  const options = p.options.filter((o) => !(o.name === 'Title' && o.optionValues.length === 1 && o.optionValues[0].name === 'Default Title'))
    .map((o) => ({ name: o.name, values: o.optionValues.map((x) => x.name) }));
  const sizeOpt = options.find((o) => isSize(o.name));
  const colourOpt = options.find((o) => isColour(o.name));
  const prices = variants.map((x) => x.price);
  const price = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 0;
  const compareAt = variants.reduce((m, x) => (x.compareAt && x.compareAt > m ? x.compareAt : m), 0) || null;
  const totalStock = variants.every((x) => x.stock === null) ? null : variants.reduce((s, x) => s + (x.stock || 0), 0);
  const drop = parseDrop(p.drop && p.drop.value);
  const cols = p.collections.nodes.map((c) => ({ handle: c.handle, title: c.title, dropAt: c.dropAt && c.dropAt.value }));
  drop.dropAt = promo.dropAtOf(p.tags || [], cols) || drop.dropAt || null;
  const collab = promo.collabOf(p.tags || [], cols);
  const colourImages = colourOpt ? colourImageMap(colourOpt, variants, images) : {};
  return {
    id: numericId(p.id),
    gid: p.id,
    handle: p.handle,
    title: p.title,
    descriptionHtml: noCraft(sanitize(p.descriptionHtml)),
    excerpt: stripTags(noCraft(p.descriptionHtml)).slice(0, 220),
    type: p.productType || '',
    tags: (p.tags || []).filter((t) => !/^eos-(hidden|kind:)/i.test(t) && !promo.isInternalTag(t) && !CRAFT.test(t)),
    hidden: (p.tags || []).some((t) => /^eos-hidden$/i.test(t)),
    kind: ((p.tags || []).find((t) => /^eos-kind:/i.test(t)) || '').slice(9).toLowerCase() || null,
    createdAt: p.createdAt,
    price, maxPrice,
    compareAt: compareAt && compareAt > price ? compareAt : null,
    onSale: variants.some((x) => x.compareAt),
    salePct: promo.salePctOf(variants),
    collab,
    available: variants.some((x) => x.available),
    totalStock,
    images,
    options,
    sizes: sizeOpt ? [...sizeOpt.values].sort((a, b) => sizeRank(a) - sizeRank(b)) : [],
    colours: colourOpt ? colourOpt.values : [],
    colourImages,
    variants,
    collections: p.collections.nodes.map((c) => c.handle),
    seo: { title: (p.seo && p.seo.title) || '', description: noCraft((p.seo && p.seo.description) || '') },
    drop,
  };
}

async function allProducts() {
  // No local stand-in catalog. The shop stays empty until Shopify is connected.
  if (!config.shopify.configured) return [];
  return cache.wrap('catalog:products', TTL, async () => {
    const nodes = await paginate(async (after) => {
      const d = await gql(`query($after:String){ products(first: 20, after: $after, query: "status:active", sortKey: CREATED_AT, reverse: true) {
        nodes { ${PRODUCT_FIELDS} } pageInfo { hasNextPage endCursor } } }`, { after });
      return d.products;
    }, { maxPages: 15 });
    // Products switched off in the admin (tag eos-hidden) never reach the storefront.
    return nodes.map(mapProduct).filter((p) => !p.hidden);
  });
}

async function productByHandle(handle) {
  const all = await allProducts();
  return all.find((p) => p.handle === handle) || null;
}

async function allCollections() {
  if (!config.shopify.configured) return [];
  return cache.wrap('catalog:collections', TTL, async () => {
    const [d, products] = await Promise.all([
      gql(`{ collections(first: 100, sortKey: TITLE) { nodes {
        id handle title descriptionHtml updatedAt image { url altText width height }
        seo { title description } sortOrder
        dropAt: metafield(namespace: "eos", key: "drop_at") { value }
      } } }`),
      allProducts(),
    ]);
    return d.collections.nodes.map((c) => {
      const items = products.filter((p) => p.collections.includes(c.handle));
      const fallback = items.find((p) => p.images.length);
      return {
        id: numericId(c.id), gid: c.id, handle: c.handle, title: c.title,
        descriptionHtml: noCraft(sanitize(c.descriptionHtml)), excerpt: stripTags(noCraft(c.descriptionHtml)).slice(0, 200),
        image: c.image ? { src: c.image.url, alt: c.image.altText || c.title, w: c.image.width, h: c.image.height }
          : fallback ? fallback.images[0] : null,
        count: items.length,
        seo: c.seo,
        collab: promo.COLLAB_COLLECTION.test(c.handle) ? promo.slugify(c.handle.slice(7)) : null,
        dropAt: promo.parseWhen(c.dropAt && c.dropAt.value),
      };
    }).filter((c) => c.count > 0);
  });
}

const norm = (s) => String(s || '').toLowerCase().trim();

function facetsFor(list) {
  const types = new Map(); const sizes = new Set(); const colours = new Set();
  let min = Infinity; let max = 0;
  for (const p of list) {
    if (p.type) types.set(p.type, (types.get(p.type) || 0) + 1);
    p.sizes.forEach((s) => sizes.add(s));
    p.colours.forEach((c) => colours.add(c));
    min = Math.min(min, p.price); max = Math.max(max, p.maxPrice);
  }
  return {
    types: [...types.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)),
    sizes: [...sizes].sort((a, b) => sizeRank(a) - sizeRank(b)),
    colours: [...colours].sort(),
    price: list.length ? { min: Math.floor(min), max: Math.ceil(max) } : { min: 0, max: 0 },
  };
}

function search(list, q) {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  if (!terms.length) return list;
  return list.map((p) => {
    const hay = norm([p.title, p.type, p.tags.join(' '), p.colours.join(' '), p.excerpt].join(' '));
    const title = norm(p.title);
    let score = 0;
    for (const t of terms) { if (!hay.includes(t)) return null; score += title.includes(t) ? 3 : 1; }
    return { p, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).map((x) => x.p);
}

/** Filter, sort and paginate the cached catalog. */
async function query(params = {}, featuredHandles = []) {
  const all = await allProducts();
  let list = all;
  if (params.collection) list = list.filter((p) => p.collections.includes(params.collection));
  if (params.handles) {
    const hs = params.handles;
    return { items: hs.map((h) => all.find((p) => p.handle === h)).filter(Boolean), total: hs.length, page: 1, pages: 1, facets: null };
  }
  const facets = facetsFor(list);
  if (params.q) list = search(list, params.q);
  if (params.type && params.type.length) list = list.filter((p) => params.type.map(norm).includes(norm(p.type)));
  if (params.size && params.size.length) {
    const want = params.size.map(norm);
    list = list.filter((p) => p.variants.some((vr) => vr.available && Object.entries(vr.options).some(([k, val]) => isSize(k) && want.includes(norm(val)))));
  }
  if (params.colour && params.colour.length) {
    const want = params.colour.map(norm);
    list = list.filter((p) => p.colours.some((c) => want.includes(norm(c))));
  }
  if (params.min != null) list = list.filter((p) => p.maxPrice >= params.min);
  if (params.max != null) list = list.filter((p) => p.price <= params.max);
  if (params.available) list = list.filter((p) => p.available);
  if (params.sale) list = list.filter((p) => p.onSale);
  if (params.collab) list = list.filter((p) => p.collab && p.collab.slug === params.collab);

  const sort = params.sort || 'featured';
  const byNew = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
  const sorted = [...list];
  if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
  else if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
  else if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'newest') sorted.sort(byNew);
  else if (!params.q) {
    const rank = (p) => { const i = featuredHandles.indexOf(p.handle); return i === -1 ? 1e6 : i; };
    sorted.sort((a, b) => rank(a) - rank(b) || (b.available - a.available) || byNew(a, b));
  }
  const per = Math.min(Math.max(params.per || 12, 1), 48);
  const pages = Math.max(1, Math.ceil(sorted.length / per));
  const page = Math.min(Math.max(params.page || 1, 1), pages);
  return { items: sorted.slice((page - 1) * per, page * per), total: sorted.length, page, pages, per, facets };
}

function related(all, product, n = 4) {
  return all.filter((p) => p.handle !== product.handle)
    .map((p) => ({ p, s: (p.type && p.type === product.type ? 2 : 0) + p.collections.filter((c) => product.collections.includes(c)).length + p.tags.filter((t) => product.tags.includes(t)).length * 0.5 }))
    .sort((a, b) => b.s - a.s || new Date(b.p.createdAt) - new Date(a.p.createdAt)).slice(0, n).map((x) => x.p);
}

// Lean card shape for grids.
function card(p) {
  return {
    handle: p.handle, title: p.title, type: p.type, kind: p.kind || null, tags: p.tags || [], price: p.price, maxPrice: p.maxPrice, compareAt: p.compareAt,
    onSale: p.onSale, available: p.available, images: p.images.slice(0, 10), sizes: p.sizes, colours: p.colours, colourImages: p.colourImages || {},
    salePct: p.salePct || 0, collab: p.collab || null,
    drop: { ...p.drop, locked: promo.isLocked(p.drop) }, createdAt: p.createdAt,
    quick: p.variants.length === 1 ? { id: p.variants[0].id, available: p.variants[0].available, stock: p.variants[0].stock } : null,
  };
}

/** Brand collaborations: every collab tag / collab- collection, with its story collection when there is one. */
async function collabs() {
  const [products, collections] = await Promise.all([allProducts(), allCollections().catch(() => [])]);
  const map = new Map();
  for (const p of products) {
    if (!p.collab) continue;
    const e = map.get(p.collab.slug) || { slug: p.collab.slug, name: p.collab.name, count: 0, image: null };
    e.count += 1; if (!e.image && p.images[0]) e.image = p.images[0];
    map.set(p.collab.slug, e);
  }
  for (const c of collections) {
    if (!c.collab) continue;
    const e = map.get(c.collab) || { slug: c.collab, name: c.title, count: 0, image: null };
    e.name = c.title.replace(/^\s*EOS\s*[x\u00D7]\s*/i, '').replace(/\s*[x\u00D7]\s*EOS\s*$/i, '').trim() || e.name;
    e.story = c.descriptionHtml; e.excerpt = c.excerpt; e.collection = c.handle; e.seo = c.seo;
    if (c.image) e.image = c.image;
    map.set(c.collab, e);
  }
  return [...map.values()].filter((e) => e.count > 0).sort((a, b) => a.name.localeCompare(b.name));
}

const invalidate = () => cache.del('catalog:');
module.exports = { collabs, allProducts, productByHandle, allCollections, query, related, card, invalidate, isSize, isColour, sizeRank };

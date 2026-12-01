# EOS storefront: handoff notes

Live: https://eos-store.onrender.com (Render service `eos-store`, auto-deploys from `main` of hookupt7/jj).
Stack: Node/Express server (`server/`), plain ES-module JS + CSS front end (`public/`), admin SPA (`admin/`).
Shopify Admin GraphQL is the source of truth for products.

## Owner requirements (keep these)
- Home page: keep the original design + animations exactly (gate is tap-to-enter, home only). No clothes on home.
- No human models, no "AI-looking" art. Dark / occult / blood-red style. Professional copy, no meta notes.
- Pieces sit the way they would in a real store: only tops hang. Bottoms lie flat, footwear and headwear on a plinth,
  bags stand, jewellery on a pedestal. Never hang slides or shorts.
- Every category has its own animation and its own product page layout, ready for products not yet in Shopify.
- No scrolling marquee anywhere (removed).

## Done (this round)
- Shop is a product grid (`.pc` cards) with per-category base + idle animation (runs only on screen) + intro animation,
  colour swatches that swap the card image, wishlist, and a quick-view side drawer (`public/js/quick.js`) with
  drag-to-turn viewer, colour + size, add to bag with spinner.
- Product page rewritten (`public/js/pages/product.js`, `server/views/pages/product.html`): drag-to-turn 3D viewer,
  floating glass fact cards, per-colour gallery (Front/Back views), colour tiles with photos, size grid, key-facts row,
  accordions, category size guide (`sizeGuideFor` in `public/js/buy.js`), "Every colourway" / "Front and back" panel,
  related + recently viewed. Unknown or hidden handle -> server 404.
- Sticky buy bar: solid background, hidden while the main button or the footer is on screen.
- White studio backgrounds keyed out server-side: `GET /api/img?src=<shopify cdn url>&w=` (`server/lib/cutout.js`, sharp).
  Dark-background photos get a vignette mask on the client (`tagStageImages` in `public/js/media.js`).
- Colour -> image mapping: variant media, else image alt text starting with the colour, else file name
  (`colourImages` in `server/shopify/catalog.js`, client fallback in `public/js/media.js`).
- Marquee ("IT'S US / NO COPIES / SEWN BY HAND / 666") removed from layout + CSS. Hanger rail (`rail.js`) and old
  piece drawer removed. Home-only heartbeat/flicker overlays toned down off the home page.
- Admin: per-product "Show on site" switch (product list column + product editor) and a category override select.
  Stored as Shopify product tags: `eos-hidden`, `eos-kind:<kind>`. Endpoint `PATCH /api/admin/products/:id/site`
  `{ visible, kind }`. Storefront filters hidden products out of `catalog.allProducts()` (shop, collections, search,
  sitemap, related, product URL).

## Category map (`public/js/kind.js`)
kind -> display (base) -> page layout:
tee/hoodie/jacket/shirt -> hang -> apparel; pants/shorts -> flat -> bottoms; slide/sneaker -> plinth -> footwear;
hat/beanie -> plinth -> headwear; bag -> stand -> bag; chain/ring -> pedestal -> jewelry; sock/glove -> flat -> soft;
mask -> plinth -> soft; accessory -> pedestal -> accessory; default -> plinth -> accessory.
Detection order: admin override tag, then product type, then title/handle, then tags.
Idle animations per kind are CSS vars in `public/css/store.css` (`--idle`, keyframes swing, swingHeavy, flutter,
breathe, wave, step, turntable, squash, strap, dangle, ringTurn, floatY).

## Key files
- `public/css/store.css` grid, stages, bases, animations, drawer, product page, buy bar (loaded after main/fx css).
- `public/js/cards.js` card markup, swatches, `liveCards`. `public/js/viewer.js` drag-to-turn + `stageHtml`.
- `public/js/variants.js` option/variant selection. `public/js/media.js` stage images, colour matching, swatch colours.
- `server/routes/api.js` public API (+ `/api/img`). `server/routes/admin-api.js` admin API. `server/shopify/catalog.js`.
- `server/render.js` `VERSION` is the asset cache-buster (changes every deploy; suffix bumped to -g3).

## Env vars (set on Render, never commit values)
SHOPIFY_STORE_DOMAIN, SHOPIFY_API_VERSION (2026-10), SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET (server mints Admin
tokens), ADMIN_PASSWORD, SESSION_SECRET, WHATSAPP_NUMBER, CHECKOUT_MODE (draft_order | shopify), NODE_VERSION 22.
Note: the owner pasted the client secret in chat; rotating it in Shopify and updating Render is recommended.

## How to test
- `npm install && npm start` (port 3000; without Shopify env the catalogue is empty).
- Local preview with real products: a dev wrapper that proxies `GET /api/products*` to the live site and serves
  fixtures `/product/fixture-<kind>` for every kind was used (kept outside the repo, /workspace/eos-tools/devserver.js).
- Playwright (playwright-core + Chrome) at 390x844 with touch: shop, both product pages, drawer, variant switch,
  drag (check `[data-turn]` transform), sticky bar vs footer, and 360/430/1440 widths. All passed with no overlaps
  and no console errors before this commit.

## Remaining / ideas
- Admin toggle + category override are implemented but were not exercised against live Shopify (needs admin login);
  verify on /admin after deploy: toggle a product off, confirm /shop hides it and /product/<handle> 404s.
- Real cutout photos for new categories will look best; the server keys out white backgrounds automatically.
- Optional: per-category hover "action" animations on desktop, image zoom lens on product page.

## IMPORTANT: front-end bundle (added for iPhone)
The browser loads `public/js/app/main.js`, an esbuild bundle (target Safari/iOS 13, hashed chunks) of `public/js/*.js`.
After editing anything in `public/js/` (except `boot.js` and `vendor/`), run `npm run build:js` and commit `public/js/app/` with `git add -A` (new hashed chunk files must be added, `git commit -a` misses them and breaks the site).
`boot.js` (plain ES5) holds the safety net: it reports client errors to `POST /api/client-log` (visible in Render logs as
`[client] {...}`) and shows plain product cards only if the app script really fails (error / load failure, or 25s).

## Product taps (owner request t26u)
Tapping any product card (shop, collections, home, wishlist, related) opens the full page `/product/:handle`.
The small round button on cards is now an arrow link to the same page (no quick-view drawer from cards).
`public/js/quick.js` (drawer) is still bundled for any `[data-quick-view]` trigger; its link reads "Details →".
Mobile product page (<760px) is compacted so colour swatches, sizes, size guide and Add to bag sit above the fold
(stage ~30vh, breadcrumb/kicker hidden, swatches + sizes in one swipeable row, key facts moved below the buy row).

## Bag + checkout (cart-flow round)
Files: `public/js/cart.js` (bag state, drawer, WhatsApp bag message), `public/js/pages/checkout.js`, `public/js/pages/success.js`,
`server/views/pages/checkout.html`, `public/css/bag.css` (all bag/checkout styling, loaded after store.css),
`server/lib/countries.js`, checkout routes in `server/routes/api.js`, `server/shopify/orders.js`.
- Live mode is `CHECKOUT_MODE=draft_order`: bag -> /checkout form -> Shopify Draft Order -> success page -> "Confirm on WhatsApp".
  `shopify` mode (Storefront cartCreate -> Shopify checkout) also tested locally with a stubbed checkout URL.
- Bag drawer ("Bag", not "Cart"): staggered entrance, sweep on the item just added, qty tick, count-up totals, remove with
  5s Undo, header badge bump + aria label with count, checkout button shows the total, "Or order on WhatsApp" link
  (prefilled with every line + subtotal), empty state with drawn sigil. Bag persists in localStorage (`eos:cart:v1`),
  syncs across tabs and on iOS back/forward cache. Prices/stock re-checked on open (`/api/cart/validate`).
- Checkout: country select (Nigeria first, then popular, then A-Z). Nigeria = state select + Nigerian phone; elsewhere =
  region + postcode + phone with country code (server `v.phoneAny`). International delivery zone uses
  `settings.shipping.international` (admin > Shipping & payment, new field; empty = fee confirmed on WhatsApp).
  Delivery details saved on the device (`eos:checkout:v1`, no payment data). Collapsible "Your bag" summary on mobile.
  Errors: field errors shake + scroll into view; sold out (409) marks the line and offers "Edit your bag"; offline,
  server failure and rate limit show a WhatsApp fallback with the bag prefilled. Track page accepts international numbers.
- iOS: inputs are 16px (no zoom on focus); bag/checkout buttons keep their colour after a tap (no sticky hover).
- Local test without touching Shopify: `/workspace/eos-tools/cartdev.js` (real server, Shopify GraphQL mocked, catalogue
  read from the live site; `MODE=shopify` for Shopify mode; `POST /__mock {"fail":"soldout"|"server"}`), then
  `cartflow.js`, `carterr.js`, `cartshop.js` (Playwright WebKit iPhone 13). `cartflow.js` against the live URL stops
  before Place order. Never place test orders on the live store: every order creates a real Draft Order + customer.

## Speed + QA pass (perf-qa worker)
- Caching (`server/index.js`): hashed chunks `/js/app/c-<HASH>.js` and any CSS/JS requested with the current
  deploy's `?v=` are `max-age=1y, immutable`; everything else under /css and /js stays `no-cache` (so old ES
  modules are never mixed with new ones). Fonts 1y immutable. Cloudflare in front already serves brotli.
- Fonts (`public/css/fonts.css`): the dagger (U+2020) and naira (U+20A6) used on every page come from 2 KB / 1 KB
  subsets (`archivo-sym-*.woff2`, `cinzel-sym-*.woff2`), so the 85 KB Archivo latin-ext and 14 KB Cinzel latin-ext
  files are no longer downloaded. Same glyphs, same look. Regenerate with
  `pyftsubset <latin-ext>.woff2 --unicodes=U+2020,U+20A6 --flavor=woff2 --layout-features='*'`.
- `/api/img` (`server/lib/cutout.js`): 48 MB byte-capped LRU in memory + disk cache in `$TMPDIR/eos-img-v1`.
  On boot (`warmImages` in `server/index.js`) the first-colour image of every product is built at 540/360/720/200
  and each colour's image at 540, one at a time, so the first visitor after a deploy gets cached cutouts.
  Render logs: `[img] prewarmed N images in X ms`.
- Shop (`server/routes/pages.js` `shopInitial`): for the default view (no query string) of /shop and
  /collections/:handle the first page of products is sent in the boot JSON (`boot.shopInitial`, used once by
  `public/js/pages/shop.js` when the query key matches), the result count and category tabs are in the HTML (no
  layout shift), and the first two card images are preloaded with the same srcset/sizes as the cards. If the card
  markup's image choice or sizes change in `cards.js`, update `CARD_SIZES`/the image pick there too.
- `/api/img` images carry `crossorigin="anonymous"` (`corsAttr` in `public/js/media.js`; stage images, search,
  bag lines, product zoom) and so do the server preloads for them, so when `/api/img` falls back with a 302 to the
  Shopify CDN (CORS *) the colour/background check in `tagStageImages` can still read the canvas. Any new <img> or
  preload of an /api/img URL must use the same attribute or the browser downloads it twice.
- Gate word "EOS" is a `<p>` (same classes, same look) so every page has one `<h1>`.
- Search results use the cutout thumbnail (`/api/img?w=200`), overlay background is solid.
- iOS: `boot.js` adds `maximum-scale=1` to the viewport on iPhone/iPad only, so focusing a small field (sort,
  price, size) no longer zooms the page; iOS still allows pinch zoom. Admin `index.html` has the same.
- SEO: per-page descriptions (collections, FAQ, shipping, privacy, terms, track), og:image:alt, og:locale,
  twitter title/description/image, Organization + WebSite (SearchAction -> /shop?q=) JSON-LD on home,
  no canonical/og:url on 404/500 pages.
- QA scripts (outside repo): `/workspace/eos-perf/qa.js <label> [base]` (WebKit iPhone 13 + SE: gate, every page,
  console errors, failed requests, overflow, overlap, meta, link check), `lh.sh <label>` (Lighthouse mobile),
  `shopchk.js`, `search.js`, `inputs.js`. Screenshots in `/workspace/eos-shots/qa-*.png`.

## Product page polish (pages round)
- Fold: on phones (<760px) the gallery thumbnails are now dots inside the stage (bottom-left), price and stock share
  one row, sizes never wrap, and the stage height is fluid: `clamp(160px, 100vh - 404px, 300px)`. On short screens
  (max-height 600px, e.g. iPhone SE in Safari) the glass fact cards and the category kicker hide and swatches/buttons
  shrink a little. Verified with Playwright WebKit: Add to bag fully on the first screen for all 18 kinds plus the
  real slides/shorts at iPhone 13 (390x664 visible) and iPhone SE (375x548 visible). Zero console errors.
- Sizes: when every size is "EU xx" the head reads "Size · EU" and buttons show the number only (all layouts).
- Set dressing per layout (CSS `::before/::after` on `.vw--pdp`, end of `store.css`): tops = steel rail + two soft
  light shafts; bottoms = cutting table with a tailor's rule along the edge; footwear = arched niche behind the plinth;
  headwear = slow dashed ring; jewellery = light cone on velvet; bags = wall/shelf line; soft goods = stitched border;
  accessory/default = display case corner brackets. The colourway / front-and-back panel repeats the set per tile.
- Kicker ("† Footwear / Slides") styled with a dagger and rule, visible on phones again (hidden on short screens).
- Size guides (`sizeGuideFor` in `buy.js`, guide key per kind in `kind.js`): tops = admin size guide; bottoms = waist/hip
  chart; footwear = EU/UK/US/foot length; headwear = head circumference; ring = US/UK/diameter; chain = length guide;
  glove = palm chart; sock = sock size to shoe size; bag = dimensions on request; others = measurements on request.
  All standard charts are labelled "given as a guide" and end with the WhatsApp sizing help button.
- Guide button label follows the category (Size guide, Fit guide, Ring sizes, Length guide, Glove sizes, Sock sizes,
  Dimensions, Measurements).
- Test tools (outside the repo): `/workspace/eos-pages-tools/` (`devserver.js` on :3321 serving this worktree,
  `shoot.js` fold/overlap/console check per kind at iPhone 13 + SE, `deep.js` full page + guide modal + card motion,
  `interact.js` gallery/colour/size/add-to-bag + desktop). Screenshots: `/workspace/eos-shots/pages-*.png`.
- Known: if the server cannot fetch a Shopify image it 302s `/api/img` to the CDN; WebKit then logs a (caught)
  "canvas tainted" console line from `tagStageImages`. Seen once on a flaky network, not reproducible.

## Promotions: sale, codes, collabs, drops, announcement, sign-ups (store-features round)
Everything is driven by plain Shopify data, so the owner runs it from the Shopify app on his phone or from /admin.
- **Sale**: any variant with a Compare-at price above its price. Cards and the product page show the struck was-price
  and a `-XX%` badge (`salePct`, rounded); `/sale` lists every discounted piece (shop template, `boot.forceSale`).
  Admin: Products -> "Sale" / "End sale" button per row (bulk-price `sale` / `endsale` mode), or Bulk price for many.
- **Discount codes**: created in Shopify app -> Discounts, or /admin -> Discounts (% off, fixed NGN off, free delivery,
  minimum order, usage limit, dates). The bag has a "Have a discount code?" field (`public/js/promo.js`), checked by
  `POST /api/discount/check` (`codeDiscountNodeByCode` for status/minimum + `draftOrderCalculate` for the real saving).
  The code is kept in `localStorage['eos.code']` and prefilled at /checkout (and sent with Shopify checkout).
- **Automatic promos** (Shopify Discounts -> Automatic): listed in the bag (`GET /api/promos`) and, when the owner has no
  announcement set, the first running one is the announcement strip on every page except home.
- **Announcement strip**: static, no scrolling. /admin -> Storefront -> Announcement (text + optional link).
- **Collabs**: product tag `collab:Brand Name` (or /admin product editor "Collab brand"), and/or a Shopify collection
  whose handle starts with `collab-` (e.g. handle `collab-ozo-studio`, title `EOS x Ozo Studio`). The collection's
  description is the story text and its image the cover. Pages: `/collabs`, `/collab/<brand-slug>`; product page
  shows an "EOS x Brand" lockup; card meta shows it too. Header/menu/footer get "Collabs" only when one exists.
- **Drops**: product tag `eos-drop:2026-12-24T20:00` (Lagos time when no zone; date-only = midnight WAT), or the /admin
  product "Drop date" (Pre-order off), or collection metafield `eos.drop_at` (date_time). Until then: countdown flag
  on cards, countdown panel + "Not yet open" on the product page, add-to-bag blocked in the browser AND server-side
  (`resolveLines` -> 409 DROP_LOCKED, `/api/cart/validate` marks it unavailable). It opens by itself at the time.
  With Pre-order on, the date is a ship date and the piece sells now (old behaviour).
- **Restock alerts + sign-up by WhatsApp**: notify-me and newsletter forms have an Email / WhatsApp switch. WhatsApp
  entries become Shopify customers with the phone number and tags `whatsapp`, `whatsapp-optin`, `marketing:whatsapp`,
  `source:<page>` (sign-up) or `notify-me`, `notify:<handle>` (restock). Email ones keep Shopify email marketing
  consent. Nothing is sent automatically: the owner filters Customers by tag and messages them.
- Files: `server/lib/promo.js` (tag parsing), `server/shopify/promos.js`, `server/shopify/catalog.js` (`collabs()`,
  `salePct`, `collab`, drop merge), `server/routes/api.js` (collabs, promos, discount/check, WhatsApp),
  `public/js/promo.js`, `public/js/pages/collab(s).js`, `server/views/pages/collab(s).html`, `public/css/promo.css`.
- Local test without Shopify: `/workspace/eos-tools/featdev.js` (mocked Admin GraphQL) + `featshots.js`, `feathome.js`,
  `featadmin.js` (Playwright WebKit, iPhone 13). Screenshots `/workspace/eos-shots/feat-*.png`.

### Owner how-to (phone)
1. **% off code** (Shopify app): Discounts -> + -> Amount off order -> Discount code, type the code (e.g. CULT15),
   Percentage 15, set minimum / end date if you want -> Save. Or /admin -> Discounts -> + Discount code.
   Customers type it in the bag or at checkout; the site checks it and shows the saving.
2. **Fixed ₦ off**: same, choose Fixed amount (e.g. 5000). **Free delivery**: Discounts -> Free shipping.
3. **Sale on a piece** (shows -XX% and goes on /sale): Shopify app -> Products -> the piece -> each variant ->
   set "Compare-at price" to the old price and "Price" to the new one -> Save. Or /admin -> Products -> "Sale" ->
   enter 20 for 20% off. To stop: /admin -> "End sale" (or clear Compare-at price).
4. **Promo for everyone without a code** (e.g. free delivery over ₦100,000): Discounts -> Automatic discount.
   It shows in the bag and in the top strip.
5. **Top strip text**: /admin -> Storefront -> Announcement -> switch on, type text, Save.
6. **Collab**: Shopify app -> Products -> the piece -> Tags -> add `collab:Brand Name` (or /admin product -> Collab
   brand). For the story page: Collections -> + -> title `EOS x Brand Name`, handle `collab-brand-name`, write the
   story in Description, add a cover image, add the pieces. Page: /collab/brand-name.
7. **Drop with countdown**: Products -> the piece -> Tags -> add `eos-drop:2026-12-24T20:00` (Lagos time). Remove the
   tag (or let the time pass) to open it. Or /admin product -> Drop date with Pre-order off.
8. **Restock / WhatsApp list**: Shopify app -> Customers -> filter by tag `notify:<product-handle>` or `whatsapp-optin`.

## Owner rule (t36u): no "Handmade" / "Made to order", no "Recently viewed"
- No Handmade / Made to order / Sewn by hand labels anywhere: the product page glass cards, key facts and stock line no
  longer read those tags. The server (`noCraft` + tag filter in `server/shopify/catalog.js`) strips any sentence with
  that wording from product/collection descriptions, excerpts and SEO descriptions, and drops such tags, so Shopify copy
  can keep them without them showing. Demo copy and the admin placeholder were cleaned too.
- The product page glass cards now show only colourways and the size range; the card area is not rendered when empty.
- Recently viewed removed everywhere (product + shop markup, `recent` store in `cart.js`, shop.js loader). Old
  `eos:recent:v1` localStorage is cleared on load. Related products stay.

## Owner rule (t37u): nothing floating on the product photo; overlays fully cover the page
- No badges / fact cards on the product stage, for any category (the colourways and size-range cards were deleted:
  `facts()` in product.js, `.pdp__facts` / `.glass` CSS). Do not add labels over the photo. Shop cards keep only
  their status flag (Sold out / Pre-order / Sale), the quick view has none.
- Overlays (menu, search, bag, quick view, size guide modal, zoom) all go through `lockScroll()` in `core.js`: it pins
  the body in place (iOS-safe, scroll position restored on close), stops Lenis on desktop, and sets
  `html.has-overlay`. While that class is on, the sticky buy bar is hidden and on phones `#main`, the footer and the
  announcement strip are `visibility: hidden`, so nothing from the page can show under an overlay (seen on iPhone
  Chrome: "Order on WhatsApp" and footer links below the menu, search and bag). Overlays are opaque, z-index 470+,
  and carry a 160px solid strip below the bottom edge for the browser toolbar.
- Search with no query shows the quick links, "New in" (4 newest pieces) and "Shop by category", not a blank screen.
- Test: `/workspace/eos-pages-tools/overlay.js [base] [tag]` (iPhone 13 + SE: menu with Shop and Help open, search,
  bag empty and full; checks the page is hidden and nothing else is hit at the bottom edge).

/* Runs before first paint. No inline scripts (CSP).
   First visit: hold-to-enter gate. Later visits: skip the gate.
   Motion follows prefers-reduced-motion only. */
(function () {
  var d = document.documentElement;
  d.classList.remove('no-js');
  d.classList.add('js');
  var reduce = false;
  try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* old browser */ }
  try {
    localStorage.removeItem('eos:motion');
    localStorage.removeItem('eos:ambience');
    var entered = sessionStorage.getItem('eos:entered');
    var leaving = sessionStorage.getItem('eos:leaving');
    if (!entered && !reduce && d.getAttribute('data-page') === 'home') d.classList.add('is-gated');
    else if (leaving) d.classList.add('is-entering');
    sessionStorage.removeItem('eos:leaving');
  } catch (e) { /* storage blocked */ }
  if (reduce) d.classList.add('reduce-motion');
  // iPhone/iPad: stop Safari zooming the page when a small form field (sort, price, size) gets focus.
  // iOS still allows pinch-zoom with maximum-scale set, so nothing is lost for readers.
  try {
    var iOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var vp = document.querySelector('meta[name=viewport]');
    if (iOS && vp && !/maximum-scale/.test(vp.content)) vp.content += ', maximum-scale=1';
  } catch (e) { /* ignore */ }
  d.classList.add('is-loaded');
  // Never trap anyone behind the gate.
  setTimeout(function () {
    if (d.classList.contains('is-gated')) d.classList.add('is-gate-late');
  }, 16000);
})();

/* Failsafe: if the module scripts fail to start (old cached files, an unsupported API on some browser),
   still show the page and the products. Plain ES5 on purpose. */
(function () {
  function showAll() {
    var els = document.querySelectorAll('[data-reveal],[data-reveal-stagger]');
    for (var i = 0; i < els.length; i++) els[i].classList.add('is-in');
    var pre = document.getElementById('preloader'); if (pre) pre.style.display = 'none';
    document.documentElement.classList.remove('is-loading', 'is-gated');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fillGrid() {
    var grid = document.querySelector('[data-grid]');
    if (!grid || grid.querySelector('.pc:not(.pc--skel)') || !window.fetch) return;
    fetch('/api/products?limit=60').then(function (r) { return r.json(); }).then(function (d) {
      var items = (d && (d.items || d.products)) || [];
      if (grid.querySelector('.pc:not(.pc--skel)')) return;
      grid.innerHTML = items.map(function (p) {
        var img = p.images && p.images[0] ? p.images[0].src : ''; if (/cdn\.shopify\.com/.test(img)) img = '/api/img?w=540&src=' + encodeURIComponent(img);
        var price = p.price != null ? '\u20A6' + Number(p.price).toLocaleString('en-NG') : '';
        return '<a class="pc pc--plain" href="/product/' + encodeURIComponent(p.handle) + '" style="display:block;opacity:1;transform:none;color:inherit;text-decoration:none">' +
          '<span style="display:block;aspect-ratio:4/5;background:radial-gradient(circle at 50% 55%,#2a0a0e,#0b0b0b 70%);border:1px solid rgba(255,255,255,.1)">' +
          '<img src="' + esc(img) + '" alt="' + esc(p.title) + '" loading="lazy" style="display:block;width:100%;height:100%;object-fit:contain;opacity:1"></span>' +
          '<span style="display:block;margin-top:12px;font-size:14px;line-height:1.35">' + esc(p.title) + '</span>' +
          '<span style="display:block;margin-top:4px;opacity:.7;font-size:13px">' + price + '</span></a>';
      }).join('');
      grid.removeAttribute('aria-busy');
    }).catch(function () {});
  }
  var sent = 0;
  function report(kind, msg, src, line) {
    if (sent++ > 4) return;
    try {
      var body = JSON.stringify({ kind: kind, msg: String(msg || '').slice(0, 400), src: String(src || '').slice(0, 200), line: line || 0, page: location.pathname, booted: !!window.__eosBooted, ua: navigator.userAgent });
      if (navigator.sendBeacon) navigator.sendBeacon('/api/client-log', new Blob([body], { type: 'application/json' }));
      else if (window.fetch) fetch('/api/client-log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
    } catch (e) {}
  }
  var fell = false;
  function fallback(reason) {
    if (fell || window.__eosBooted) return; fell = true;
    report('fallback', reason);
    showAll(); fillGrid();
  }
  window.__eosFallback = function (reason) { fell = false; report('fallback', reason); showAll(); fillGrid(); fell = true; };
  window.__eosReport = report;
  // Fall back only on a real failure: a script error or a script that failed to load before the app started.
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT') { report('script-load', 'failed to load', t.src); if (/\/js\/app\//.test(t.src)) setTimeout(function () { fallback('script-load ' + t.src); }, 800); return; }
    report('error', e.message, e.filename, e.lineno);
    if (!window.__eosBooted) setTimeout(function () { fallback('error ' + e.message); }, 1500);
  }, true);
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; report('rejection', r && (r.message || r), r && r.stack); });
  // Last resort only (very slow networks are fine: 25s).
  setTimeout(function () { fallback('timeout-25s'); }, 25000);
  // Even when scripts run, never leave content hidden forever.
  setTimeout(function () { var els = document.querySelectorAll('[data-reveal]:not(.is-in),[data-reveal-stagger]:not(.is-in)'); for (var i = 0; i < els.length; i++) { var r = els[i].getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) els[i].classList.add('is-in'); } }, 4000);
})();

// Collab landing page: EOS x <brand>. Header + story are server-rendered; the pieces load here.
import { $, api, esc, notConfigured } from '../core.js';
import { productCard, summonState, skeletonCards, bindCardSwatches, liveCards } from '../cards.js';
import { reveals } from '../fx.js';

export default async function collab() {
  const grid = $('[data-collab-grid]'); if (!grid) return;
  grid.innerHTML = skeletonCards(4);
  try {
    const r = await api(`/api/collabs/${encodeURIComponent(grid.dataset.collab)}`);
    grid.innerHTML = r.items.length ? r.items.map((p, i) => productCard(p, { index: i, eager: i < 2 })).join('')
      : summonState({ title: 'Coming soon', copy: 'The pieces from this collaboration land here first.', actions: false });
  } catch (e) {
    grid.innerHTML = notConfigured(e) ? summonState() : `<div class="empty"><h2>The realm is quiet</h2><p>${esc(e.message)}</p></div>`;
  }
  grid.removeAttribute('aria-busy');
  bindCardSwatches(); liveCards(grid); reveals(grid);
}

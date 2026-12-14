/**
 * FOX Pro Background Tech Icons Layer (Subtle Architectural Watermark Icons)
 * Crisp geometric tech & commerce vector outlines — zero clutter, zero lag.
 */
(function () {
  'use strict';
  if (document.getElementById('fox-bg-tech-icons')) return;
  const wrap = document.createElement('div');
  wrap.id = 'fox-bg-tech-icons';
  wrap.setAttribute('aria-hidden', 'true');

  const icons = [
    // CPU / Chip
    { top: '8%', right: '5%', size: 96, rot: -12, d: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/>' },
    // Code Brackets
    { top: '16%', left: '7%', size: 88, rot: 14, d: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/><line x1="14" y1="4" x2="10" y2="20"/>' },
    // Shield Check
    { top: '42%', right: '3%', size: 108, rot: 8, d: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>' },
    // Globe / Network
    { top: '52%', left: '4%', size: 104, rot: -10, d: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>' },
    // Layers / Stack
    { top: '76%', right: '8%', size: 94, rot: -8, d: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>' },
    // Shopping Bag / Commerce
    { top: '80%', left: '9%', size: 92, rot: 11, d: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>' },
    // Terminal / Command
    { top: '30%', left: '46%', size: 78, rot: -6, d: '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>' },
    // Cloud Sync
    { top: '65%', right: '42%', size: 86, rot: 7, d: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>' },
  ];

  wrap.innerHTML = icons.map(ic => {
    const pos = `${ic.top ? `top:${ic.top};` : ''}${ic.left ? `left:${ic.left};` : ''}${ic.right ? `right:${ic.right};` : ''}`;
    return `<svg width="${ic.size}" height="${ic.size}" viewBox="0 0 24 24" style="${pos}transform:rotate(${ic.rot}deg);">${ic.d}</svg>`;
  }).join('');

  document.addEventListener('DOMContentLoaded', () => {
    document.body.insertBefore(wrap, document.body.firstChild);
  });
})();

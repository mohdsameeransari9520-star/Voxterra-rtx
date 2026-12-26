/**
 * VoxTerra RTX — Chemistry & Physics Mission System (quest.js)
 * Compact, lag-free quest tracker with custom 3D-shaded SVG icons.
 */

const SVG_ICONS = {
  flask: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <path d="M9 3h6v2l-1 1v4.2l5.2 8.2A2 2 0 0 1 17.5 21H6.5a2 2 0 0 1-1.7-2.6L10 10.2V6L9 5V3z" fill="#1e2d3b" stroke="#0d141c" stroke-width="1.6"/>
    <path d="M7.6 15.5h8.8l2 3.2c.3.5-.1 1.1-.6 1.1H6.2c-.5 0-.9-.6-.6-1.1l2-3.2z" fill="#38e89e"/>
    <circle cx="10.5" cy="17.5" r="1" fill="#c8ffe8"/>
    <circle cx="14" cy="18.2" r="0.8" fill="#c8ffe8"/>
    <rect x="8" y="2" width="8" height="2" rx="1" fill="#9fb0c7" stroke="#0d141c" stroke-width="1.2"/>
  </svg>`,

  blast: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <polygon points="12,1 14.8,7.5 22,5.5 17.2,11.2 23,15.5 15.8,15.8 15,23 11,17.2 4.5,20.5 7.2,13.8 1,10.5 8.2,9.2" fill="#ff5924" stroke="#3b0c00" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="12,5.5 13.8,9.8 18,9 14.8,12 17,15.2 13,14.5 11.5,18.2 10,14.2 6.8,15 8.8,11.8 6,9.5 10.2,9.5" fill="#ffd84d"/>
  </svg>`,

  alchemy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <path d="M9 3h6v2l-1 1v4l5 8a2 2 0 0 1-1.7 3H6.7A2 2 0 0 1 5 18l5-8V6L9 5V3z" fill="#2c3e50" stroke="#111" stroke-width="1.5"/>
    <path d="M7.8 14.5h8.4l2.1 3.4a.8.8 0 0 1-.7 1.2H6.4a.8.8 0 0 1-.7-1.2l2.1-3.4z" fill="#ff7b1c"/>
    <path d="M7.8 14.5h4.2v4.6H6.4a.8.8 0 0 1-.7-1.2l2.1-3.4z" fill="#32a8e6"/>
    <rect x="8.5" y="2" width="7" height="2" rx="1" fill="#d0dbe6" stroke="#111" stroke-width="1"/>
  </svg>`,

  diamond: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <polygon points="12,2 21,9 12,22 3,9" fill="#3de8e0" stroke="#0d3b3e" stroke-width="1.5" stroke-linejoin="round"/>
    <polygon points="12,2 16.5,9 12,22 7.5,9" fill="#7ff7f2"/>
    <polygon points="3,9 7.5,9 12,2" fill="#25b8b0"/>
    <polygon points="21,9 16.5,9 12,2" fill="#a8fffb"/>
  </svg>`,

  bio: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <path d="M12 2L4 5.5v6c0 5.2 3.4 9.5 8 10.5 4.6-1 8-5.3 8-10.5v-6L12 2z" fill="#2f8f46" stroke="#0f2e16" stroke-width="1.6"/>
    <path d="M12 4.2v15.4c3.4-1 6-4.2 6-8.1V6.8l-6-2.6z" fill="#46bd63"/>
    <path d="M9 12l2 2 4-4.5" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  block: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <polygon points="12,2 21,6.5 12,11 3,6.5" fill="#59c947" stroke="#162b12" stroke-width="1.3"/>
    <polygon points="3,6.5 12,11 12,21 3,16.5" fill="#8f633e" stroke="#24160b" stroke-width="1.3"/>
    <polygon points="21,6.5 12,11 12,21 21,16.5" fill="#634227" stroke="#24160b" stroke-width="1.3"/>
  </svg>`,

  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <rect x="3" y="3" width="18" height="18" rx="3" fill="#3c8527" stroke="#16330d" stroke-width="1.8"/>
    <path d="M7.5 12.5l3 3 6-6.5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`,

  trophy: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:middle;flex-shrink:0;">
    <path d="M7 3h10v6a5 5 0 0 1-10 0V3z" fill="#ffd038" stroke="#4a3100" stroke-width="1.5"/>
    <path d="M7 5H4v2a3 3 0 0 0 3 3M17 5h3v2a3 3 0 0 1-3 3" stroke="#e0a81b" stroke-width="2" fill="none"/>
    <rect x="10.5" y="14" width="3" height="4" fill="#d99f18"/>
    <rect x="7" y="18" width="10" height="3" rx="1" fill="#ffd038" stroke="#4a3100" stroke-width="1.4"/>
  </svg>`,
};

export const QUEST_LIST = [
  {
    id: 'demo_expert',
    title: 'Exothermic Blast',
    desc: 'Ignite TNT & collapse blocks',
    target: 1,
    iconKey: 'blast',
  },
  {
    id: 'alchemist',
    title: 'Obsidian Alchemist',
    desc: 'Mix Lava + Water -> Cobblestone',
    target: 1,
    iconKey: 'alchemy',
  },
  {
    id: 'treasure_hunter',
    title: 'Carbon Lattice',
    desc: 'Mine Diamond Block in Cliff Cave',
    target: 1,
    iconKey: 'diamond',
  },
  {
    id: 'night_survivor',
    title: 'Bio-Hazard Neutralizer',
    desc: 'Defeat any Hostile Mob',
    target: 1,
    iconKey: 'bio',
  },
  {
    id: 'master_builder',
    title: 'Molecular Architect',
    desc: 'Place 10 blocks to build',
    target: 10,
    iconKey: 'block',
  },
];

export class QuestSystem {
  constructor(audio, showToast) {
    this.audio = audio;
    this.showToast = showToast;
    this.progress = new Map();
    this.completed = new Set();
    this.allDone = false;
    this.expanded = false;

    for (const q of QUEST_LIST) {
      this.progress.set(q.id, 0);
    }

    this.createHUD();
    this.render();
  }

  createHUD() {
    const hud = document.getElementById('hud');
    if (!hud || document.getElementById('quest-badge')) return;

    const badge = document.createElement('div');
    badge.id = 'quest-badge';
    badge.style.cssText = `
      position: fixed;
      top: 6px;
      left: 6px;
      z-index: 22;
      background: rgba(14, 18, 24, 0.68);
      border: 1.5px solid rgba(56, 232, 158, 0.48);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.12), 0 3px 8px rgba(0,0,0,0.45);
      border-radius: 5px;
      padding: 4px 7px;
      font-family: 'Courier New', monospace, sans-serif;
      font-size: 9.5px;
      line-height: 1.35;
      color: #f4f7fb;
      pointer-events: auto;
      cursor: pointer;
      backdrop-filter: blur(2px);
      max-width: 195px;
    `;
    badge.title = 'Tap to expand/collapse Quests';
    badge.addEventListener('click', (e) => {
      e.stopPropagation();
      this.expanded = !this.expanded;
      this.render();
    });

    hud.appendChild(badge);
    this.badgeEl = badge;
  }

  advance(questId, amount = 1) {
    if (this.completed.has(questId)) return;
    const def = QUEST_LIST.find((q) => q.id === questId);
    if (!def) return;

    const next = Math.min(def.target, (this.progress.get(questId) || 0) + amount);
    this.progress.set(questId, next);

    if (next >= def.target) {
      this.completed.add(questId);
      if (this.audio?.playTone) {
        this.audio.playTone(523, 784, 0.14, 'triangle', 0.22);
        setTimeout(() => this.audio.playTone(784, 1046, 0.22, 'triangle', 0.25), 110);
      }
      this.showToast?.(`Done: ${def.title}`);

      if (this.completed.size === QUEST_LIST.length && !this.allDone) {
        this.allDone = true;
        setTimeout(() => {
          this.showToast?.('MASTER ALCHEMIST! All 5 Quests Complete!');
        }, 1600);
      }
    }

    this.render();
  }

  reset() {
    this.completed.clear();
    this.allDone = false;
    for (const q of QUEST_LIST) this.progress.set(q.id, 0);
    this.render();
  }

  render() {
    if (!this.badgeEl) return;
    const doneCount = this.completed.size;
    const total = QUEST_LIST.length;

    if (this.allDone && !this.expanded) {
      this.badgeEl.innerHTML = `<div style="display:flex;align-items:center;gap:5px;color:#ffd038;font-weight:900;">${SVG_ICONS.trophy}<span>MASTER ALCHEMIST (${doneCount}/${total})</span></div>`;
      return;
    }

    if (!this.expanded) {
      const active = QUEST_LIST.find((q) => !this.completed.has(q.id));
      const cur = active ? this.progress.get(active.id) || 0 : 0;
      this.badgeEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:4px;color:#38e89e;font-weight:900;">
          ${SVG_ICONS.flask}<span>LAB ${doneCount}/${total}</span>
          <span style="opacity:0.6;font-weight:400;">[tap]</span>
        </div>
        ${active ? `<div style="display:flex;align-items:center;gap:4px;margin-top:2px;">${SVG_ICONS[active.iconKey]}<span>${active.title} (${cur}/${active.target})</span></div>` : ''}
      `;
      return;
    }

    let html = `<div style="display:flex;align-items:center;gap:4px;color:#38e89e;font-weight:900;margin-bottom:3px;">${SVG_ICONS.flask}<span>CHEMISTRY QUESTS (${doneCount}/${total})</span></div>`;
    for (const q of QUEST_LIST) {
      const isDone = this.completed.has(q.id);
      const cur = this.progress.get(q.id) || 0;
      const ico = isDone ? SVG_ICONS.check : SVG_ICONS[q.iconKey];
      html += `
        <div style="display:flex;align-items:center;gap:5px;margin-top:2px;opacity:${isDone ? '0.6' : '1'};text-decoration:${isDone ? 'line-through' : 'none'};">
          ${ico}<span><b>${q.title}</b> (${cur}/${q.target})</span>
        </div>
      `;
    }
    this.badgeEl.innerHTML = html;
  }
}

// ==UserScript==
// @name         Eagles Injury Report Facelift
// @namespace    local.ir-code
// @version      1.0
// @description  Restyles philadelphiaeagles.com injury report tables into cards with search/sort/filter, without touching the site's own data.
// @match        https://www.philadelphiaeagles.com/team/app-injury-report/*
// @match        https://www.philadelphiaeagles.com/team/injury-report/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // NFL primary brand colors, keyed by the club abbreviation the logo URL
  // already carries (".../clubs/logos/PHI" -> "PHI"), so a new opponent
  // picks up the right color automatically, no per-week editing needed.
  const TEAM_COLORS = {
    ARI: '#97233F', ATL: '#A71930', BAL: '#241773', BUF: '#00338D', CAR: '#0085CA',
    CHI: '#0B162A', CIN: '#FB4F14', CLE: '#311D00', DAL: '#041E42', DEN: '#FB4F14',
    DET: '#0076B6', GB: '#203731', HOU: '#03202F', IND: '#002C5F', JAX: '#101820',
    KC: '#E31837', LAC: '#0080C6', LA: '#003594', LAR: '#003594', LV: '#000000',
    MIA: '#008E97', MIN: '#4F2683', NE: '#002244', NO: '#D3BC8D', NYG: '#0B2265',
    NYJ: '#125740', PHI: '#004C54', PIT: '#FFB612', SEA: '#002244', SF: '#AA0000',
    TB: '#D50A0A', TEN: '#4B92DB', WAS: '#5A1414',
  };
  function abbrFromLogo(url) {
    const m = (url || '').match(/\/clubs\/logos\/([A-Z]{2,3})(?:\.[a-z]+)?$/i);
    return m ? m[1].toUpperCase() : '';
  }
  function teamColor(team) {
    return TEAM_COLORS[abbrFromLogo(team.logoSrc)] || '#004C54';
  }
  function readableTextColor(hex) {
    const n = hex.replace('#', '');
    const r = parseInt(n.substr(0, 2), 16), g = parseInt(n.substr(2, 2), 16), b = parseInt(n.substr(4, 2), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.6 ? '#101418' : '#ffffff';
  }

  // --- styles -------------------------------------------------------------
  const css = `
    .eir-hide-original { display: none !important; }
    .eir-section { margin: 18px 0 34px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
    .eir-head { display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:12px; }
    .eir-id { display:flex; align-items:center; gap:12px; }
    .eir-logo { width:40px; height:40px; object-fit:contain; background:#fff; border-radius:8px; padding:4px; box-shadow:0 1px 2px rgba(0,0,0,.1); }
    .eir-name { font-size:18px; font-weight:700; color:#101418; }
    .eir-count { font-size:12px; color:#5b6467; }
    .eir-toolbar { display:flex; gap:10px; align-items:center; flex-wrap:wrap; background:#fff; border:1px solid #e2e6e6; border-radius:999px; padding:6px 8px 6px 14px; box-shadow:0 1px 2px rgba(0,0,0,.06); }
    .eir-toolbar input[type="search"] { border:none; outline:none; font-size:13px; min-width:130px; }
    .eir-toolbar select { border:none; outline:none; background:#ECEFEF; padding:6px 10px; border-radius:999px; font-size:12px; font-weight:600; color:#565a5c; cursor:pointer; }
    .eir-chip-row { display:flex; gap:6px; margin:8px 0 4px; flex-wrap:wrap; }
    .eir-chip { border:1px solid #e2e6e6; background:#fff; border-radius:999px; padding:5px 11px; font-size:11.5px; font-weight:600; color:#5b6467; cursor:pointer; }
    .eir-chip.active { background:#004C54; color:#fff; border-color:#004C54; }
    .eir-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:12px; margin-top:10px; }
    .eir-card { background:#fff; border:1px solid #e2e6e6; border-radius:14px; padding:12px; display:flex; gap:10px; box-shadow:0 1px 2px rgba(0,0,0,.05); }
    .eir-avatar { width:52px; height:52px; border-radius:50%; object-fit:cover; background:#ECEFEF; flex:0 0 auto; }
    .eir-body { flex:1; min-width:0; }
    .eir-top { display:flex; justify-content:space-between; align-items:baseline; gap:6px; }
    .eir-player-name { font-weight:700; font-size:13.5px; color:#101418; text-decoration:none; }
    .eir-player-name:hover { text-decoration:underline; }
    .eir-pos { font-size:10px; font-weight:700; color:#565a5c; background:#ECEFEF; border-radius:6px; padding:2px 6px; }
    .eir-injury { font-size:12px; color:#5b6467; margin-top:2px; }
    .eir-practice-row { display:flex; gap:5px; margin-top:8px; }
    .eir-pill { flex:1; text-align:center; border-radius:7px; padding:3px 2px; font-size:10px; font-weight:700; background:#eef0f0; color:#8a9194; }
    .eir-pill .eir-day { display:block; font-size:8px; font-weight:600; opacity:.75; text-transform:uppercase; }
    .eir-pill.fp { background:#e7f6ee; color:#1b8a5a; }
    .eir-pill.lp { background:#fdf0da; color:#c47f00; }
    .eir-pill.dnp { background:#fbe9e7; color:#c0392b; }
    .eir-status { display:inline-block; margin-top:8px; font-size:10.5px; font-weight:700; padding:3px 9px; border-radius:999px; background:#eef0f0; color:#8a9194; }
    .eir-status.out { background:#fbe9e7; color:#c0392b; }
    .eir-status.doubtful { background:#fdf0da; color:#c47f00; }
    .eir-status.questionable { background:#fff6e0; color:#9a7b00; }
    .eir-empty { grid-column:1/-1; text-align:center; color:#5b6467; font-size:13px; padding:24px 0; }
    .eir-tabs { display:flex; gap:8px; margin:16px 0 22px; background:#fff; border:1px solid #e2e6e6; border-radius:14px; padding:6px; box-shadow:0 1px 2px rgba(0,0,0,.06); flex-wrap:wrap; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif; }
    .eir-tab { flex:1; min-width:150px; display:flex; align-items:center; gap:10px; justify-content:center; padding:10px 14px; border-radius:10px; cursor:pointer; font-weight:700; font-size:14px; color:#5b6467; border:1px solid transparent; }
    .eir-tab img { width:24px; height:24px; object-fit:contain; }
    .eir-tab .eir-tab-count { font-weight:600; font-size:11.5px; opacity:.75; }
    .eir-tab:hover { background:#ECEFEF; }
    .eir-tab.active { background:#004C54; color:#fff; border-color:#004C54; }
    .eir-tab.active .eir-tab-count { color:#cfe3e4; }
    .eir-tab .eir-flag-dot { width:7px; height:7px; border-radius:50%; background:#c0392b; display:none; }
    .eir-tab.has-concern .eir-flag-dot { display:inline-block; }
  `;
  const styleTag = document.createElement('style');
  styleTag.textContent = css;
  document.head.appendChild(styleTag);

  // --- scrape existing DOM, team by team ---------------------------------
  function practiceClass(v) {
    v = (v || '').toUpperCase();
    if (v === 'FP') return 'fp';
    if (v === 'LP') return 'lp';
    if (v === 'DNP') return 'dnp';
    return '';
  }
  function statusInfo(v) {
    v = (v || '').toUpperCase();
    if (v === 'OUT') return { cls: 'out', label: 'Out' };
    if (v === 'DOUBTFUL') return { cls: 'doubtful', label: 'Doubtful' };
    if (v === 'QUESTIONABLE') return { cls: 'questionable', label: 'Questionable' };
    return { cls: '', label: 'Not Listed' };
  }
  function severity(p) {
    const s = (p.status || '').toUpperCase();
    if (s === 'OUT') return 0;
    if (s === 'DOUBTFUL') return 1;
    if (s === 'QUESTIONABLE') return 2;
    const worst = [p.wed, p.thu, p.fri].map(v => (v || '').toUpperCase());
    if (worst.includes('DNP')) return 3;
    if (worst.includes('LP')) return 4;
    return 5;
  }
  const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);
  function lastNameKey(name) {
    const parts = name.trim().split(/\s+/);
    let idx = parts.length - 1;
    while (idx > 0 && NAME_SUFFIXES.has(parts[idx].toLowerCase().replace(/\.$/, ''))) idx--;
    return parts[idx].toLowerCase();
  }

  // The club logo URL from the DOM is like .../api/clubs/logos/PHI with no
  // extension; the CDN serves a raster PNG only when asked for one explicitly.
  function forcePngLogo(src) {
    if (!src) return src;
    return /\/clubs\/logos\/[A-Z]{2,3}$/.test(src) ? src + '.png' : src;
  }

  function scrapeContainer(container) {
    const clubName = container.querySelector('.nfl-o-injury-report__club-name')?.textContent.trim() || '';
    const logoImg = container.querySelector('.nfl-o-injury-report__club-logo img');
    const logoSrc = forcePngLogo(logoImg ? (logoImg.getAttribute('data-src') || logoImg.src) : '');
    const rows = Array.from(container.querySelectorAll('tbody tr'));
    const players = rows.map(row => {
      const tds = row.querySelectorAll('td');
      const nameLink = row.querySelector('.d3-o-player-roster__player-name a');
      const nameSpan = row.querySelector('.d3-o-player-roster__player-name');
      const img = row.querySelector('img[alt$="headshot"]');
      const clean = td => (td ? td.textContent.trim() : '');
      return {
        name: nameLink ? nameLink.textContent.trim() : (nameSpan ? nameSpan.textContent.trim() : '?'),
        href: nameLink ? nameLink.getAttribute('href') : '',
        img: img ? (img.getAttribute('data-src') || img.src) : '',
        position: clean(tds[1]),
        injury: clean(tds[2]),
        wed: clean(tds[3]),
        thu: clean(tds[4]),
        fri: clean(tds[5]),
        status: clean(tds[6]),
      };
    });
    return { clubName, logoSrc, players, originalTableWrap: container.querySelector('.d3-o-table--horizontal-scroll') };
  }

  function cardHTML(p) {
    const st = statusInfo(p.status);
    const days = [['Wed', p.wed], ['Thu', p.thu], ['Fri', p.fri]].map(([d, v]) => {
      const cls = practiceClass(v);
      return `<div class="eir-pill ${cls}"><span class="eir-day">${d}</span>${v || '–'}</div>`;
    }).join('');
    const nameInner = p.href
      ? `<a class="eir-player-name" href="${p.href}">${p.name}</a>`
      : `<span class="eir-player-name">${p.name}</span>`;
    return `
      <div class="eir-card" data-name="${p.name.toLowerCase()}" data-status="${st.cls || 'none'}">
        <img class="eir-avatar" src="${p.img}" alt="${p.name} headshot" loading="lazy" onerror="this.style.visibility='hidden'">
        <div class="eir-body">
          <div class="eir-top">
            ${nameInner}
            <span class="eir-pos">${p.position}</span>
          </div>
          <div class="eir-injury">${p.injury}</div>
          <div class="eir-practice-row">${days}</div>
          <div><span class="eir-status ${st.cls}">${st.label}</span></div>
        </div>
      </div>`;
  }

  function buildSection(team, idx) {
    const section = document.createElement('div');
    section.className = 'eir-section';
    section.dataset.teamIdx = idx;
    section.innerHTML = `
      <div class="eir-head">
        <div class="eir-id">
          ${team.logoSrc ? `<img class="eir-logo" src="${team.logoSrc}" alt="${team.clubName} logo" onerror="this.style.visibility='hidden'">` : ''}
          <div>
            <div class="eir-name">${team.clubName}</div>
            <div class="eir-count">${team.players.length} players listed</div>
          </div>
        </div>
        <div class="eir-toolbar">
          <select data-role="sort">
            <option value="severity">Sort: Status severity</option>
            <option value="position">Sort: Position</option>
            <option value="lastname">Sort: Last name (A–Z)</option>
          </select>
        </div>
      </div>
      <div class="eir-chip-row" data-role="filters">
        <div class="eir-chip active" data-filter="all">All</div>
        <div class="eir-chip" data-filter="out">Out</div>
        <div class="eir-chip" data-filter="doubtful">Doubtful</div>
        <div class="eir-chip" data-filter="questionable">Questionable</div>
        <div class="eir-chip" data-filter="dnp">DNP in practice</div>
      </div>
      <div class="eir-grid" data-role="grid"></div>
    `;

    function render() {
      const sortBy = section.querySelector('[data-role="sort"]').value;
      const activeFilter = section.querySelector('.eir-chip.active').dataset.filter;
      const grid = section.querySelector('[data-role="grid"]');

      let players = team.players.filter(p => {
        if (activeFilter === 'all') return true;
        if (activeFilter === 'dnp') return [p.wed, p.thu, p.fri].some(v => (v || '').toUpperCase() === 'DNP');
        return (p.status || '').toLowerCase() === activeFilter;
      });

      players = players.slice().sort((a, b) => {
        if (sortBy === 'lastname') return lastNameKey(a.name).localeCompare(lastNameKey(b.name));
        if (sortBy === 'position') return a.position.localeCompare(b.position);
        return severity(a) - severity(b);
      });

      grid.innerHTML = players.length
        ? players.map(cardHTML).join('')
        : `<div class="eir-empty">No players match this filter.</div>`;
    }

    section.querySelector('[data-role="sort"]').addEventListener('change', render);
    section.querySelectorAll('.eir-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        section.querySelectorAll('.eir-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        render();
      });
    });

    render();
    return section;
  }

  function hasConcern(team) {
    return team.players.some(p => {
      const s = (p.status || '').toUpperCase();
      return s === 'OUT' || s === 'DOUBTFUL' || s === 'QUESTIONABLE';
    });
  }

  function buildTabs(teams, containers) {
    const tabs = document.createElement('div');
    tabs.className = 'eir-tabs';
    tabs.innerHTML = teams.map((team, idx) => `
      <div class="eir-tab${idx === 0 ? ' active' : ''}${hasConcern(team) ? ' has-concern' : ''}" data-tab-idx="${idx}">
        ${team.logoSrc ? `<img src="${team.logoSrc}" alt="${team.clubName} logo" onerror="this.style.visibility='hidden'">` : ''}
        <span>${team.clubName}</span>
        <span class="eir-tab-count">${team.players.length}</span>
        <span class="eir-flag-dot" title="Has Out/Doubtful/Questionable players"></span>
      </div>`).join('');

    const parent = containers[0].parentNode;
    const anchorNode = containers[containers.length - 1].nextSibling;

    function showTab(idx) {
      tabs.querySelectorAll('.eir-tab').forEach(t => {
        const isActive = Number(t.dataset.tabIdx) === idx;
        t.classList.toggle('active', isActive);
        if (isActive) {
          const color = teamColor(teams[idx]);
          t.style.background = color;
          t.style.borderColor = color;
          t.style.color = readableTextColor(color);
        } else {
          t.style.background = '';
          t.style.borderColor = '';
          t.style.color = '';
        }
      });
      // reorder, don't hide: selected team's container moves to the front,
      // the rest keep their relative order.
      const order = [idx, ...containers.map((_, i) => i).filter(i => i !== idx)];
      order.forEach(i => parent.insertBefore(containers[i], anchorNode));
    }
    tabs.addEventListener('click', e => {
      const tab = e.target.closest('.eir-tab');
      if (tab) showTab(Number(tab.dataset.tabIdx));
    });

    parent.insertBefore(tabs, containers[0]);
    showTab(0);
  }

  function run() {
    const containers = Array.from(document.querySelectorAll('.nfl-o-injury-report__container'));
    if (!containers.length) return false;

    const teams = containers.map((container, idx) => {
      const team = scrapeContainer(container);
      if (!team.players.length) return team;

      // hide the original table only (keep title/logo visible above our section)
      if (team.originalTableWrap) team.originalTableWrap.classList.add('eir-hide-original');

      const section = buildSection(team, idx);
      container.appendChild(section);
      return team;
    });

    if (containers.length > 1 && !document.querySelector('.eir-tabs')) {
      buildTabs(teams, containers);
    }
    return true;
  }

  // the server-rendered table is present on load for this page; still guard
  // with a short retry in case of a future render delay.
  if (!run()) {
    let attempts = 0;
    const interval = setInterval(() => {
      attempts++;
      if (run() || attempts > 20) clearInterval(interval);
    }, 250);
  }
})();

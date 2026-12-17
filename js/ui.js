// ui.js : shared header/nav/footer and small helpers.
'use strict';
(function () {
  const OT = (window.OT = window.OT || {});
  const TZ = 'Australia/Sydney';

  // ---------- DOM ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(9).forEach(c => { if (c === null || c === undefined || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  // keep ?mock / ?now when moving between pages
  function link(href) {
    const q = new URLSearchParams(location.search); const keep = new URLSearchParams();
    ['mock', 'now'].forEach(k => { if (q.get(k)) keep.set(k, q.get(k)); });
    const s = keep.toString();
    return s ? href + (href.includes('?') ? '&' : '?') + s : href;
  }

  // ---------- time (always shown in Sydney) ----------
  function parts(ms, opts) {
    const p = {}; new Intl.DateTimeFormat('en-AU', Object.assign({ timeZone: TZ }, opts)).formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
    return p;
  }
  function fmtKo(ms) { // "Sat 19 Dec, 11:30pm"
    const p = parts(ms, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
    return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute}${(p.dayPeriod || '').toLowerCase().replace(/\s|\./g, '')}`;
  }
  function fmtDay(ms) { const p = parts(ms, { weekday: 'long', day: 'numeric', month: 'long' }); return `${p.weekday} ${p.day} ${p.month}`; }
  function fmtTime(ms) { const p = parts(ms, { hour: 'numeric', minute: '2-digit', hour12: true }); return `${p.hour}:${p.minute}${(p.dayPeriod || '').toLowerCase().replace(/\s|\./g, '')}`; }
  // Sydney wall-clock fields -> UTC ms
  function sydneyToUtc(y, mo, d, hh, mm) {
    let guess = Date.UTC(y, mo - 1, d, hh, mm);
    for (let i = 0; i < 3; i++) {
      const p = parts(guess, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
      const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
      guess -= asUtc - Date.UTC(y, mo - 1, d, hh, mm);
    }
    return guess;
  }
  function utcToSydneyFields(ms) {
    const p = parts(ms, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${String(+p.hour % 24).padStart(2, '0')}:${p.minute}` };
  }
  function countdown(ms) {
    if (ms <= 0) return 'now';
    const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d > 0) return `${d}d ${hh}h ${mm}m`;
    if (hh > 0) return `${hh}h ${mm}m`;
    return `${mm}m`;
  }

  // ---------- clubs (badges are coloured initials, not real crests) ----------
  const CLUBS = {
    'Arsenal': ['ARS', '#DB0007', '#fff'], 'Aston Villa': ['AVL', '#670E36', '#95BFE5'], 'Bournemouth': ['BOU', '#B50E12', '#fff'],
    'Brentford': ['BRE', '#E30613', '#fff'], 'Brighton': ['BHA', '#0057B8', '#fff'], 'Chelsea': ['CHE', '#034694', '#fff'],
    'Coventry City': ['COV', '#59CBE8', '#0D283E'], 'Crystal Palace': ['CRY', '#1B458F', '#fff'], 'Everton': ['EVE', '#003399', '#fff'],
    'Fulham': ['FUL', '#F5F5F5', '#111'], 'Hull City': ['HUL', '#F5A12D', '#111'], 'Ipswich Town': ['IPS', '#0044A9', '#fff'],
    'Leeds United': ['LEE', '#FFFFFF', '#1D428A'], 'Liverpool': ['LIV', '#C8102E', '#F6EB61'], 'Man City': ['MCI', '#6CABDD', '#0D283E'],
    'Man United': ['MUN', '#DA291C', '#FBE122'], 'Newcastle': ['NEW', '#241F20', '#fff'], "Nott'm Forest": ['NFO', '#DD0000', '#fff'],
    'Sunderland': ['SUN', '#EB172B', '#fff'], 'Tottenham': ['TOT', '#FFFFFF', '#132257']
  };
  const CLUB_NAMES = Object.keys(CLUBS);
  function badge(team, size) {
    const c = CLUBS[team] || [String(team || '?').slice(0, 3).toUpperCase(), '#3F5B73', '#fff'];
    return h('span', { class: 'badge' + (size ? ' badge-' + size : ''), style: { background: c[1], color: c[2] }, 'aria-hidden': 'true' }, c[0]);
  }
  const abbr = team => (CLUBS[team] ? CLUBS[team][0] : String(team).slice(0, 3).toUpperCase());

  // ---------- chrome ----------
  function chrome(active) {
    const nav = [['index.html', 'Tips', 'tips'], ['results.html', 'Results', 'results'], ['table.html', 'Table & Stats', 'table'], ['alltime.html', 'All-time', 'alltime']];
    const header = h('header', { class: 'masthead' },
      h('div', { class: 'masthead-in' },
        h('a', { class: 'brand', href: link('index.html') },
          h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'CH'),
          h('span', { class: 'brand-text' }, h('span', { class: 'brand-title' }, 'CH Premier Tipping'), h('span', { class: 'brand-sub' }, 'Office tipping · 2026/27'))),
        h('nav', { class: 'nav', 'aria-label': 'Main' },
          nav.map(([href, label, key]) => h('a', { href: link(href), class: key === active ? 'active' : null, 'aria-current': key === active ? 'page' : null }, label)))));
    const footer = h('footer', { class: 'foot' },
      h('div', { class: 'foot-in' },
        h('div', { class: 'wordmark' }, 'CobdenHayson', h('span', { class: 'dot' }, '.')),
        h('p', { class: 'tagline' }, 'Good people, doing good things, together.'),
        h('p', { class: 'foot-links' }, h('a', { href: link('admin.html'), class: active === 'admin' ? 'active' : null }, 'Admin'),
          OT.api && OT.api.mode === 'mock' ? h('span', { class: 'mock-flag' }, 'Test mode: data stays on this device') : null)));
    document.body.prepend(header);
    document.body.append(footer);
  }

  // ---------- feedback ----------
  let toastT = null;
  function toast(msg, kind) {
    let t = $('#toast');
    if (!t) { t = h('div', { id: 'toast', class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
    t.textContent = msg; t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastT); toastT = setTimeout(() => { t.className = 'toast'; }, 3200);
  }
  // Promise<boolean> confirm dialog
  function confirmBox(title, body, okLabel, cancelLabel) {
    return new Promise(resolve => {
      const d = h('dialog', { class: 'dlg', 'aria-labelledby': 'dlg-t' },
        h('h2', { id: 'dlg-t' }, title), typeof body === 'string' ? h('p', {}, body) : body,
        h('div', { class: 'dlg-actions' },
          h('button', { class: 'btn btn-ghost', type: 'button', 'data-act': 'cancel' }, cancelLabel || 'Cancel'),
          h('button', { class: 'btn btn-go', type: 'button', 'data-act': 'ok' }, okLabel || 'OK')));
      document.body.append(d);
      const done = v => { d.close(); d.remove(); resolve(v); };
      d.addEventListener('click', e => { const a = e.target.closest('[data-act]'); if (a) done(a.dataset.act === 'ok'); });
      d.addEventListener('cancel', e => { e.preventDefault(); done(false); });
      d.showModal();
      $('[data-act=ok]', d).focus();
    });
  }
  function errorBox(container, err) {
    container.replaceChildren(h('div', { class: 'panel panel-error', role: 'alert' },
      h('h2', {}, 'Could not load the competition'),
      h('p', {}, (err && err.message) || String(err)),
      h('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, 'Try again')));
  }

  // Points pill. pts null -> blank cell.
  function pill(pts) {
    if (pts === null || pts === undefined) return h('span', { class: 'pts pts-none', 'aria-label': 'no result yet' }, '');
    return h('span', { class: 'pts pts-' + pts }, String(pts));
  }

  // ---------- champion stars ----------
  // One gold star next to the name of the MOST RECENT champion only, everywhere it appears.
  // Every title (all seasons) is still listed on the All-time page (titlesOf).
  let TITLES = {}; let REIGNING = null;
  const SEASON_LABEL = sid => String(sid).replace(/^(\d{4})-(\d{2})$/, '$1/$2');
  function setChampions(champions) {
    champions = champions || {}; TITLES = OT.Scoring.titlesByPid(champions);
    const last = Object.keys(champions).filter(k => champions[k] && champions[k].pid).sort().pop();
    REIGNING = last ? { pid: champions[last].pid, sid: last } : null;
  }
  function titlesOf(pid) { return TITLES[pid] || []; }
  function isReigning(pid) { return !!REIGNING && REIGNING.pid === pid; }
  function stars(pid) {
    if (!isReigning(pid)) return null;
    const label = 'Reigning champion (' + SEASON_LABEL(REIGNING.sid) + ')';
    return h('span', { class: 'stars', title: label, role: 'img', 'aria-label': label }, '★');
  }
  // name + star
  function nm(pid, name) { return h('span', { class: 'pname' }, name, stars(pid)); }
  // plain-text version (for SVG labels, toasts)
  function nmText(pid, name) { return name + (isReigning(pid) ? ' ★' : ''); }
  // list of {pid,name} -> "A★, B" as nodes
  function nmList(arr) { const out = []; arr.forEach((s, i) => { if (i) out.push(', '); out.push(nm(s.pid, s.name)); }); return out; }

  // Load everything a page needs: public data + readable tips + season table.
  async function loadSeason() {
    const pub = await OT.api.loadPublic();
    const tips = await OT.api.loadTips(pub);
    setChampions(pub.champions);
    const season = { fixtures: pub.fixtures, gws: pub.gws, tips, players: pub.players, now: OT.api.now(), capRule: pub.capRule };
    return { pub, tips, season };
  }

  OT.ui = { h, $, $$, link, fmtKo, fmtDay, fmtTime, sydneyToUtc, utcToSydneyFields, countdown, CLUBS, CLUB_NAMES, badge, abbr, chrome, toast, confirmBox, errorBox, pill, loadSeason, stars, nm, nmText, nmList, titlesOf, isReigning, SEASON_LABEL };
})();

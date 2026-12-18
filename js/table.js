// table.js : season ladder + fun stats + season race chart.
'use strict';
(function () {
  const { h, $, badge, chrome, errorBox, loadSeason, nm, nmText, nmList } = OT.ui;
  const S = OT.Scoring;
  const app = $('#app');
  const COLORS = ['#7A1F8F', '#E90052', '#0B8A4B', '#0F6FA8', '#C77700', '#3F5B73', '#8C6B00', '#B5179E'];
  chrome('table');

  const fmt1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const pct = n => Math.round(n * 100) + '%';
  const names = arr => nmList(arr);

  async function load() {
    let D, T, ST;
    try { D = await loadSeason(); T = S.seasonTable(D.season); ST = S.stats(D.season, T); }
    catch (e) { errorBox(app, e); return; }
    const colorOf = {}; T.players.forEach((p, i) => { colorOf[p.pid] = COLORS[i % COLORS.length]; });
    app.replaceChildren(
      h('h1', { class: 'page-title' }, 'Table & Stats'),
      h('p', { class: 'page-sub' }, T.latest ? 'After Gameweek ' + T.latest + (T.perGw[T.latest].complete ? '' : ' (in progress)') : 'No results yet'),
      ladder(T),
      h('section', { class: 'stats', 'aria-label': 'Stats' }, statCards(T, ST, colorOf, D.pub)));
  }

  function ladder(T) {
    const rows = T.ladder.map(r => {
      const mv = r.prevPos === null ? h('span', { class: 'mv same' }, '') :
        r.move > 0 ? h('span', { class: 'mv up', 'aria-label': 'up ' + r.move }, '▲' + r.move) :
          r.move < 0 ? h('span', { class: 'mv down', 'aria-label': 'down ' + (-r.move) }, '▼' + (-r.move)) : h('span', { class: 'mv same', 'aria-label': 'no change' }, '–');
      return h('tr', { 'data-pid': r.pid },
        h('td', { class: 'pos' }, r.pos + (r.shared ? '=' : '')),
        h('td', { class: 'l name' }, nm(r.pid, r.name)),
        h('td', {}, r.thisGw === null ? '' : String(r.thisGw) + (r.thisGwMissed ? '*' : '')),
        h('td', { class: 'tot' }, String(r.total)),
        h('td', {}, String(r.exact)),
        h('td', {}, mv));
    });
    return h('div', {},
      h('div', { class: 'scroller', role: 'region', 'aria-label': 'Season ladder' },
        h('table', { class: 'ladder', id: 'ladder' },
          h('caption', { class: 'sr' }, 'Season ladder'),
          h('thead', {}, h('tr', {}, h('th', { class: 'pos', scope: 'col' }, 'Pos'), h('th', { class: 'l', scope: 'col' }, 'Player'),
            h('th', { scope: 'col' }, T.latest ? 'GW' + T.latest : 'GW'), h('th', { scope: 'col' }, 'Total'), h('th', { scope: 'col' }, 'Exact'), h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Movement'), '±'))),
          h('tbody', {}, rows))),
      T.ladder.some(r => r.thisGwMissed) ? h('p', { class: 'footnote' }, '* equal-lowest (missed lock-in)') : null,
      h('p', { class: 'footnote' }, 'Equal points share a position. Ties are listed by exact scores, then name. ± is the move since the previous gameweek.'));
  }

  // ---------- stat card helpers ----------
  function card(id, title, q, ...body) { return h('article', { class: 'stat', id: 'stat-' + id }, h('h3', {}, title), q ? h('p', { class: 'q' }, q) : null, body); }
  function lead(big, who) { return h('div', { class: 'lead' }, h('span', { class: 'big' }, big), h('span', { class: 'who' }, who)); }
  function leaders(list, key) { const best = Math.max.apply(null, list.map(s => s[key])); return list.filter(s => s[key] === best); }
  function barRows(list, key, fmt, max) {
    const m = max || Math.max(1, Math.max.apply(null, list.map(s => s[key])));
    return h('ul', { class: 'rows' }, list.slice().sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name)).map(s =>
      h('li', {}, h('span', { class: 'n' }, nm(s.pid, s.name)), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: Math.max(0, (s[key] / m) * 100) + '%' } })), h('span', { class: 'v' }, fmt ? fmt(s[key], s) : String(s[key])))));
  }

  function statCards(T, ST, colorOf, pub) {
    const P = ST.players;
    const out = [];
    if (!T.latest) return [h('div', { class: 'panel' }, h('p', {}, 'Stats appear once results are in.'))];

    // highest average
    const avgL = leaders(P, 'avg');
    out.push(card('avg', 'Highest average per gameweek', 'Points per gameweek played (' + ST.playedGws.length + ' so far).',
      lead(fmt1(avgL[0].avg), names(avgL)), barRows(P, 'avg', v => fmt1(v))));

    // most picked captain teams
    out.push(card('captains', 'Most-picked captain teams', 'The team each captain pick backed to win. Captained draws are not counted.',
      h('ul', { class: 'rows' }, ST.capTop.map((c, i) => h('li', {}, h('span', { class: 'n' }, '#' + (i + 1)), h('span', { class: 'team-cell' }, badge(c.team, 'sm'), c.team), h('span', { class: 'v' }, c.n + '×')))),
      h('p', { class: 'q', style: { margin: '12px 0 4px' } }, 'Favourite captain team'),
      h('ul', { class: 'rows' }, P.map(s => h('li', {}, h('span', { class: 'n' }, nm(s.pid, s.name)), s.favCap ? h('span', { class: 'team-cell' }, badge(s.favCap.key, 'sm'), s.favCap.key) : h('span', {}, '–'), h('span', { class: 'v' }, s.favCap ? s.favCap.n + '×' : ''))))));

    // most wins picked
    const corL = leaders(P, 'correct');
    out.push(card('correct', 'Most results picked', 'Matches where the tip had the right outcome (exact scores included).',
      lead(String(corL[0].correct), names(corL)), barRows(P, 'correct', (v, s) => v + ' / ' + s.tipped),
      h('p', { class: 'q', style: { margin: '12px 0 4px' } }, 'How each player tips: home wins / draws / away wins'),
      h('ul', { class: 'rows' }, P.map(s => {
        const n = Math.max(1, s.home + s.draw + s.away);
        return h('li', {}, h('span', { class: 'n' }, nm(s.pid, s.name)),
          h('span', { class: 'split', role: 'img', 'aria-label': `${s.home} home, ${s.draw} draws, ${s.away} away` },
            h('i', { class: 'h', style: { width: (s.home / n * 100) + '%' } }), h('i', { class: 'd', style: { width: (s.draw / n * 100) + '%' } }), h('i', { class: 'a', style: { width: (s.away / n * 100) + '%' } })),
          h('span', { class: 'v' }, `${s.home}/${s.draw}/${s.away}`));
      })),
      h('div', { class: 'legend', style: { color: 'var(--slate)' } }, h('span', {}, h('i', { class: 'swatch', style: { width: '12px', height: '12px', background: 'var(--navy)', display: 'inline-block', borderRadius: '3px' } }), 'Home'),
        h('span', {}, h('i', { style: { width: '12px', height: '12px', background: 'var(--olive2)', display: 'inline-block', borderRadius: '3px' } }), 'Draw'),
        h('span', {}, h('i', { style: { width: '12px', height: '12px', background: 'var(--pink)', display: 'inline-block', borderRadius: '3px' } }), 'Away'))));

    // best captain record
    const capL = leaders(P, 'capPts');
    out.push(card('captain', 'Best captain record', 'Points from captain picks, and how often the captain scored.',
      lead(String(capL[0].capPts), names(capL)),
      barRows(P, 'capPts', (v, s) => v + ' pts · ' + pct(s.capRate))));

    // most exact
    const exL = leaders(P, 'exact');
    out.push(card('exact', 'Most exact scores', 'Spot-on scorelines (3 points, or 6 as captain).', lead(String(exL[0].exact), names(exL)), barRows(P, 'exact')));

    // best + worst single GW
    out.push(card('bestworst', 'Best and worst single gameweek', 'Completed gameweeks only.',
      h('ul', { class: 'rows rows-wide' },
        h('li', {}, h('span', { class: 'n' }, 'Best'), h('span', {}, ST.bestGw ? ST.bestGw.all.map((x, i) => [i ? ', ' : '', nm(x.pid, x.name), ' (GW' + x.gw + ')']) : '–'), h('span', { class: 'v' }, ST.bestGw ? ST.bestGw.pts + ' pts' : '')),
        h('li', {}, h('span', { class: 'n' }, 'Worst'), h('span', {}, ST.worstGw ? ST.worstGw.all.map((x, i) => [i ? ', ' : '', nm(x.pid, x.name), ' (GW' + x.gw + ')']) : '–'), h('span', { class: 'v' }, ST.worstGw ? ST.worstGw.pts + ' pts' : '')))));

    // GW wins
    const winL = leaders(P, 'gwWins');
    out.push(card('wins', 'Gameweek wins', 'Times top of a gameweek. Shared tops count for everyone on that score.', lead(String(winL[0].gwWins), names(winL)), barRows(P, 'gwWins')));

    // form
    const formMax = Math.max(1, Math.max.apply(null, P.flatMap(s => s.form.map(f => f.pts))));
    out.push(card('form', 'Form: last 5 gameweeks', 'GW' + (T.gwNums.slice(-5)[0] || '') + ' to GW' + T.latest + '.',
      h('ul', { class: 'rows' }, P.slice().sort((a, b) => b.form.reduce((x, f) => x + f.pts, 0) - a.form.reduce((x, f) => x + f.pts, 0) || a.name.localeCompare(b.name)).map(s =>
        h('li', {}, h('span', { class: 'n' }, nm(s.pid, s.name)),
          h('span', { class: 'form-bars', role: 'img', 'aria-label': s.form.map(f => 'GW' + f.gw + ' ' + f.pts).join(', ') }, s.form.map(f => h('i', { class: f.missed ? 'missed' : null, title: 'GW' + f.gw + ': ' + f.pts, style: { height: Math.max(6, f.pts / formMax * 100) + '%' } }))),
          h('span', { class: 'v' }, String(s.form.reduce((x, f) => x + f.pts, 0))))))));

    // optimist / pessimist
    const byOpt = P.slice().sort((a, b) => b.optimism - a.optimism);
    const actual = P.length ? P[0].avgGoalsActual : 0;
    out.push(card('goals', 'Most optimistic and pessimistic', 'Average goals tipped per match, against ' + fmt1(actual) + ' actually scored.',
      h('ul', { class: 'rows rows-wide' },
        h('li', {}, h('span', { class: 'n' }, 'Optimist'), h('span', {}, nm(byOpt[0].pid, byOpt[0].name)), h('span', { class: 'v' }, fmt1(byOpt[0].avgGoalsTipped))),
        h('li', {}, h('span', { class: 'n' }, 'Pessimist'), h('span', {}, nm(byOpt[byOpt.length - 1].pid, byOpt[byOpt.length - 1].name)), h('span', { class: 'v' }, fmt1(byOpt[byOpt.length - 1].avgGoalsTipped)))),
      barRows(P, 'avgGoalsTipped', v => fmt1(v), Math.max(actual, Math.max.apply(null, P.map(s => s.avgGoalsTipped))))));

    // draw specialist
    const drL = leaders(P, 'draws');
    out.push(card('draws', 'Draw specialist', 'Draws tipped, and how many finished level.', lead(String(drL[0].draws), names(drL)),
      barRows(P, 'draws', (v, s) => v + ' tipped · ' + s.drawsLanded + ' landed')));

    // team whisperer
    out.push(card('whisperer', 'Team whisperer', 'The club each player has scored the most points on (home or away).',
      h('ul', { class: 'rows' }, P.map(s => h('li', {}, h('span', { class: 'n' }, nm(s.pid, s.name)), s.whisperer ? h('span', { class: 'team-cell' }, badge(s.whisperer.key, 'sm'), s.whisperer.key) : h('span', {}, '–'), h('span', { class: 'v' }, s.whisperer ? s.whisperer.n + ' pts' : ''))))));

    // lone wolf
    const lwL = leaders(P, 'loneWolfPts');
    out.push(card('lonewolf', 'Lone wolf', 'Points from tips that went against the majority of the group.', lead(String(lwL[0].loneWolfPts), names(lwL)),
      barRows(P, 'loneWolfPts', (v, s) => v + ' pts from ' + s.loneWolfTips)));

    // wooden spoons
    const spL = leaders(P, 'spoons');
    out.push(card('spoons', 'Wooden spoons', 'Times bottom of a completed gameweek (shared bottoms count).', lead(String(spL[0].spoons), names(spL)), barRows(P, 'spoons')));

    // last-second merchant (lock-in timing, from GW16)
    const ls = lastSecondCard(T, pub);
    if (ls) out.push(ls);

    // season race chart
    out.push(raceChart(T, colorOf));
    return out;
  }

  // ---------- lock-in timing ----------
  // Time left on the clock when each player locked in (server timestamp in locks/<gw>/<pid>) vs the GW's first kick-off.
  // Imported gameweeks (GW1-15) have no timestamps, so tracking starts at GW16.
  const TRACK_FROM = 16;
  function fmtLeft(ms) {
    const s = Math.max(0, Math.round(ms / 1000)), d = Math.floor(s / 86400), hr = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
    if (d) return d + 'd ' + hr + 'h' + (m ? ' ' + m + 'm' : '');
    if (hr) return hr + 'h ' + m + 'm';
    if (m) return m + 'm ' + (s % 60) + 's';
    return s + 's';
  }
  function lockTiming(T, pub) {
    const locks = (pub && pub.locks) || {}, gws = (pub && pub.gws) || {};
    const by = {}; T.players.forEach(p => { by[p.pid] = { pid: p.pid, name: p.name, n: 0, sum: 0, min: null, minGw: null }; });
    let closest = null; const tracked = [];
    Object.keys(locks).map(Number).filter(g => g >= TRACK_FROM).sort((a, b) => a - b).forEach(g => {
      const dl = gws[g] && gws[g].deadline; if (!dl) return;
      let any = false;
      Object.keys(locks[g] || {}).forEach(pid => {
        const at = Number(locks[g][pid]); const s = by[pid];
        if (!s || !(at > 0) || at > dl) return;
        const left = dl - at; any = true;
        s.n++; s.sum += left;
        if (s.min === null || left < s.min) { s.min = left; s.minGw = g; }
        if (!closest || left < closest.left) closest = { pid, name: s.name, left, gw: g };
      });
      if (any) tracked.push(g);
    });
    const list = Object.values(by).filter(s => s.n).map(s => Object.assign(s, { avg: s.sum / s.n }));
    return { list, closest, tracked };
  }
  function lastSecondCard(T, pub) {
    const L = lockTiming(T, pub);
    const q = 'Average time left on the clock when each player locked in, before the first kick-off. Tracking since GW' + TRACK_FROM + '.';
    if (!L.list.length) return card('lastsecond', 'Last-second merchant', q, h('p', { class: 'src' }, 'No lock-ins recorded yet.'));
    const asc = L.list.slice().sort((a, b) => a.avg - b.avg || a.name.localeCompare(b.name));
    const merchant = asc[0], bird = asc[asc.length - 1];
    const max = Math.max(1, bird.avg);
    return card('lastsecond', 'Last-second merchant', q,
      h('ul', { class: 'rows rows-wide rows-ls' },
        h('li', {}, h('span', { class: 'n' }, '⏱️ Merchant'), h('span', {}, nm(merchant.pid, merchant.name)), h('span', { class: 'v' }, fmtLeft(merchant.avg))),
        asc.length > 1 ? h('li', {}, h('span', { class: 'n' }, '🐦 Early bird'), h('span', {}, nm(bird.pid, bird.name)), h('span', { class: 'v' }, fmtLeft(bird.avg))) : null,
        L.closest ? h('li', {}, h('span', { class: 'n' }, '😬 Closest call'), h('span', {}, nm(L.closest.pid, L.closest.name), ' (GW' + L.closest.gw + ')'), h('span', { class: 'v' }, fmtLeft(L.closest.left))) : null),
      h('ul', { class: 'rows', id: 'lastsecond-rows' }, asc.map(s =>
        h('li', { 'data-pid': s.pid }, h('span', { class: 'n' }, nm(s.pid, s.name)), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: Math.max(2, (s.avg / max) * 100) + '%' } })),
          h('span', { class: 'v' }, fmtLeft(s.avg) + (s.n > 1 ? ' avg' : ''))))),
      h('p', { class: 'q', style: { margin: '10px 0 0' } }, 'Shortest bar = latest locker. ' + L.tracked.length + ' gameweek' + (L.tracked.length === 1 ? '' : 's') + ' tracked (GW' + L.tracked.join(', GW') + '). Lock times are stamped by the server.'));
  }
  OT.lockTiming = lockTiming;

  function raceChart(T, colorOf) {
    // size the viewBox to the real width so text stays legible on phones
    const avail = Math.max(300, Math.min(920, ($('main') ? $('main').clientWidth : 360) - 32 - 28));
    const W = avail, H = avail < 500 ? 260 : 320, L = 34, R = 84, TOP = 12, B = 28;
    const gws = T.gwNums;
    const maxV = Math.max(10, Math.max.apply(null, T.players.map(p => (T.cumulative[p.pid].slice(-1)[0] || { total: 0 }).total)));
    const niceMax = Math.ceil(maxV / 20) * 20;
    const x = i => L + (gws.length <= 1 ? 0 : (i / (gws.length - 1)) * (W - L - R));
    const y = v => TOP + (1 - v / niceMax) * (H - TOP - B);
    const ns = 'http://www.w3.org/2000/svg';
    const el = (t, a, txt) => { const e = document.createElementNS(ns, t); for (const k in a) e.setAttribute(k, a[k]); if (txt !== undefined) e.textContent = txt; return e; };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-labelledby': 'race-t race-d' });
    svg.append(el('title', { id: 'race-t' }, 'Season race: cumulative points by gameweek'));
    const finals = T.players.map(p => ({ p, v: (T.cumulative[p.pid].slice(-1)[0] || { total: 0 }).total }));
    svg.append(el('desc', { id: 'race-d' }, finals.map(f => f.p.name + ' ' + f.v).join(', ') + ' after GW' + T.latest));
    for (let v = 0; v <= niceMax; v += 20) {
      svg.append(el('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: 'rgba(13,40,62,.12)', 'stroke-width': 1 }));
      svg.append(el('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', 'font-size': 12, fill: '#3F5B73' }, String(v)));
    }
    gws.forEach((g, i) => { if (i === 0 || i === gws.length - 1 || (g % 5 === 0 && gws.length - 1 - i >= 2)) svg.append(el('text', { x: x(i), y: H - 10, 'text-anchor': 'middle', 'font-size': 12, fill: '#3F5B73' }, 'GW' + g)); });
    // end labels, nudged apart so they don't overlap
    const labels = finals.map(f => ({ f, y: y(f.v) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
    T.players.forEach(p => {
      const pts = T.cumulative[p.pid].map((c, i) => `${x(i).toFixed(1)},${y(c.total).toFixed(1)}`).join(' ');
      svg.append(el('polyline', { points: pts, fill: 'none', stroke: colorOf[p.pid], 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    });
    labels.forEach(l => {
      svg.append(el('circle', { cx: x(gws.length - 1), cy: y(l.f.v), r: 4, fill: colorOf[l.f.p.pid] }));
      svg.append(el('text', { x: x(gws.length - 1) + 8, y: l.y + 4, 'font-size': 13, 'font-weight': 800, fill: colorOf[l.f.p.pid] }, nmText(l.f.p.pid, l.f.p.name.slice(0, 6)) + ' ' + l.f.v));
    });
    // data table for screen readers
    const tbl = h('table', { class: 'sr' }, h('caption', {}, 'Cumulative points by gameweek'),
      h('thead', {}, h('tr', {}, h('th', {}, 'GW'), T.players.map(p => h('th', {}, p.name)))),
      h('tbody', {}, gws.map((g, i) => h('tr', {}, h('th', {}, String(g)), T.players.map(p => h('td', {}, String(T.cumulative[p.pid][i].total)))))));
    return h('article', { class: 'stat wide', id: 'stat-race' }, h('h3', {}, 'Season race'), h('p', { class: 'q' }, 'Cumulative points after each gameweek.'),
      h('div', { class: 'chart-wrap' }, svg), tbl,
      h('div', { class: 'chart-legend' }, T.players.map(p => h('span', {}, h('i', { style: { background: colorOf[p.pid] } }), nm(p.pid, p.name)))));
  }

  load();
})();

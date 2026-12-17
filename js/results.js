// results.js : gameweek results grid (everyone's tips vs real results), any GW.
'use strict';
(function () {
  const { h, $, fmtKo, abbr, badge, chrome, errorBox, pill, loadSeason, nm } = OT.ui;
  const S = OT.Scoring; const api = OT.api;
  const app = $('#app');
  let D = null, T = null, gw = null;
  chrome('results');

  async function load() {
    try { D = await loadSeason(); T = S.seasonTable(D.season); }
    catch (e) { errorBox(app, e); return; }
    const want = +new URLSearchParams(location.search).get('gw');
    gw = want >= 1 && want <= 38 ? want : (T.latest || 1);
    render();
  }
  function goGw(g) {
    if (g < 1 || g > 38) return;
    gw = g; const q = new URLSearchParams(location.search); q.set('gw', g); history.replaceState(null, '', '?' + q.toString());
    render();
  }

  function render() {
    const t = T.perGw[gw];
    const dl = t ? t.deadline : null;
    const sel = h('select', { id: 'gw-select', 'aria-label': 'Choose gameweek', onchange: e => goGw(+e.target.value) },
      Array.from({ length: 38 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === gw ? true : null }, 'GW ' + (i + 1) + (T.perGw[i + 1] && T.perGw[i + 1].hasResults ? '' : T.perGw[i + 1] && T.perGw[i + 1].deadlinePassed ? ' (in play)' : ''))));
    const hero = h('section', { class: 'hero' },
      h('div', {}, h('h1', {}, 'Gameweek ', h('span', { class: 'gwnum' }, String(gw))),
        capLine(),
        h('p', { class: 'sub' }, t ? (t.complete ? 'Final results' : t.hasResults ? t.resultsCount + ' of ' + t.fixtures.length + ' results in' : dl && api.now() >= dl ? 'Locked ' + fmtKo(dl) + ' Sydney, waiting on results' : dl ? 'Locks ' + fmtKo(dl) + ' Sydney' : '') : '')),
      h('div', { class: 'gw-switch' },
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Previous gameweek', disabled: gw <= 1 ? true : null, onclick: () => goGw(gw - 1) }, '‹'), sel,
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Next gameweek', disabled: gw >= 38 ? true : null, onclick: () => goGw(gw + 1) }, '›')));
    if (!t) { app.replaceChildren(hero, h('div', { class: 'panel' }, h('p', {}, 'No fixtures in this gameweek.'))); return; }
    if (!t.deadlinePassed) { app.replaceChildren(hero, beforeDeadline(t)); return; }
    app.replaceChildren(hero, grid(t), legend(t));
  }

  function capLine() {
    const ci = S.capInfo(D.pub.fixtures, D.pub.gws, gw, D.pub.capRule);
    if (!ci.active) return null;
    return h('p', { class: 'cap-line' }, h('span', { class: 'arm-mini' }, 'C'), ' Captain rule: ' + (ci.half === 'top' ? 'top' : 'bottom') + '-half week');
  }
  function beforeDeadline(t) {
    const players = T.players; const lk = D.pub.locks[gw] || {};
    return h('section', { class: 'panel', id: 'pre-deadline' },
      h('h2', {}, 'Tips are hidden until kickoff'),
      h('p', {}, "Everyone's tips appear here when the gameweek locks at " + fmtKo(t.deadline) + ' Sydney.'),
      h('ul', { class: 'rows', style: { marginTop: '10px' } }, players.map(p => h('li', {}, h('span', { class: 'n' }, nm(p.pid, p.name)), h('span', {}, ''), h('span', { class: 'v' }, lk[p.pid] ? 'Locked in' : 'Not yet')))),
      h('p', { style: { marginTop: '12px' } }, h('a', { class: 'btn btn-go', href: OT.ui.link('index.html?gw=' + gw) }, 'Enter my tips')));
  }

  function grid(t) {
    const players = T.players;
    const head = h('tr', {}, h('th', { class: 'fixcol', scope: 'col' }, 'Match'),
      players.map(p => {
        const r = t.rows[p.pid];
        return h('th', { scope: 'col' }, nm(p.pid, p.name), r.missed ? h('span', { class: 'admin-note' }, 'not locked in') : null, r.byAdmin ? h('span', { class: 'admin-note', title: r.adminNote || '' }, 'edited by admin') : null);
      }));
    const body = t.fixtures.map(f => {
      const res = S.resultOf(f);
      const fxCell = h('th', { class: 'fixcol', scope: 'row' },
        h('span', { class: 'fx-name' }, badge(f.home, 'sm'), abbr(f.home) + (res ? '' : ''), res ? h('span', { class: 'score' }, res.h + '–' + res.a) : h('span', { class: 'pending' }, f.status === 'postponed' ? 'postponed' : fmtKo(f.ko).split(',')[0]),
          badge(f.away, 'sm'), abbr(f.away), ''),
        h('span', { class: 'sr' }, f.home + ' v ' + f.away));
      return h('tr', { 'data-fid': f.fid }, fxCell, players.map(p => {
        const r = t.rows[p.pid]; const c = r.cells[f.fid];
        if (r.missed) return h('td', {}, h('div', { class: 'cell' }, c.tip ? h('span', { class: 'tip', style: { opacity: .5 } }, c.tip.h + '-' + c.tip.a) : h('span', { class: 'tip' }, '–')));
        return h('td', {}, h('div', { class: 'cell' },
          h('span', { class: 'tip' }, c.tip ? c.tip.h + '-' + c.tip.a : '–', c.cap ? h('span', { class: 'arm-mini', title: 'Captain (double points)' }, 'C') : null),
          pill(c.pts)));
      }));
    });
    const vals = players.map(p => t.rows[p.pid].total);
    const hi = t.hasResults ? Math.max.apply(null, vals.map(v => v || 0)) : null;
    const totRow = h('tr', { id: 'gw-totals' }, h('th', { class: 'fixcol', scope: 'row' }, 'GW total'),
      players.map(p => {
        const r = t.rows[p.pid];
        const txt = r.total === null ? '' : String(r.total) + (r.missed ? '*' : '');
        return h('td', { class: t.hasResults && r.total === hi ? 'win' : null, 'data-pid': p.pid }, txt, t.hasResults && r.total === hi && t.complete ? h('small', {}, 'GW winner') : null);
      }));
    const cum = h('tr', {}, h('th', { class: 'fixcol', scope: 'row' }, 'Season'),
      players.map(p => { const c = (T.cumulative[p.pid] || []).filter(x => x.gw <= gw).pop(); return h('td', { style: { fontSize: '15px', fontWeight: 700 } }, c ? String(c.total) : ''); }));
    const table = h('table', { class: 'grid', id: 'results-grid' }, h('caption', { class: 'sr' }, 'Gameweek ' + gw + ' tips and points'), h('thead', {}, head), h('tbody', {}, body), h('tfoot', {}, totRow, cum));
    return h('div', { class: 'scroller', tabindex: '0', role: 'region', 'aria-label': 'Results grid, scrolls sideways' }, table);
  }

  function legend(t) {
    const anyMissed = T.players.some(p => t.rows[p.pid].missed);
    return h('div', {},
      h('div', { class: 'legend', 'aria-label': 'Points key' },
        h('span', {}, pill(0), 'wrong'), h('span', {}, pill(1), 'right result'), h('span', {}, pill(2), 'captain, right result'),
        h('span', {}, pill(3), 'exact score'), h('span', {}, pill(6), 'captain, exact'), h('span', {}, h('span', { class: 'arm-mini' }, 'C'), 'captain')),
      anyMissed ? h('p', { class: 'footnote', id: 'missed-note' }, '* equal-lowest (missed lock-in): gets the lowest total of the players who locked in.') : null,
      !t.complete && t.hasResults ? h('p', { class: 'footnote' }, 'Blank points mean the match has no result yet.') : null);
  }

  load();
})();

// alltime.js : All-time records across every season (honours board, titles, all-time table, records).
// Past seasons come from the database: champions/<season> {pid,name} and, when the admin imports them,
// history/<season> {name, players:{pid:{name, points, exact, ...}}}. Nothing is invented: a season with no
// imported numbers is listed as "numbers not imported".
'use strict';
(function () {
  const { h, $, chrome, errorBox, loadSeason, nm, nmList, titlesOf, SEASON_LABEL } = OT.ui;
  const S = OT.Scoring; const api = OT.api;
  const app = $('#app');
  chrome('alltime');

  const fmt1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const pct = n => Math.round(n * 100) + '%';

  function card(id, title, q, ...body) { return h('article', { class: 'stat', id: 'at-' + id }, h('h3', {}, title), q ? h('p', { class: 'q' }, q) : null, body); }
  function lead(big, who) { return h('div', { class: 'lead' }, h('span', { class: 'big' }, big), h('span', { class: 'who' }, who)); }
  function leaders(list, key) { const best = Math.max.apply(null, list.map(s => s[key] || 0)); return list.filter(s => (s[key] || 0) === best); }
  function barRows(list, key, fmt) {
    const m = Math.max(1, Math.max.apply(null, list.map(s => s[key] || 0)));
    return h('ul', { class: 'rows' }, list.slice().sort((a, b) => (b[key] || 0) - (a[key] || 0) || a.name.localeCompare(b.name)).map(s =>
      h('li', {}, h('span', { class: 'n' }, nm(s.pid, s.name)), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: { width: Math.max(0, ((s[key] || 0) / m) * 100) + '%' } })), h('span', { class: 'v' }, fmt ? fmt(s[key] || 0, s) : String(s[key] || 0)))));
  }

  async function load() {
    let D, T, ST;
    try { D = await loadSeason(); T = S.seasonTable(D.season); ST = S.stats(D.season, T); }
    catch (e) { errorBox(app, e); return; }
    const sid = api.sid; const curName = (D.pub.meta && D.pub.meta.name) || SEASON_LABEL(sid);
    const champions = D.pub.champions || {};
    const history = D.pub.history || {};
    // seasons with numbers: imported past seasons + this season (live)
    const seasons = Object.keys(history).filter(k => k !== sid && history[k] && history[k].players).sort()
      .map(k => ({ sid: k, name: history[k].name || SEASON_LABEL(k), players: history[k].players }));
    const live = { sid, name: curName, live: true, players: T.latest ? S.seasonSummary(T, ST) : {} };
    const withLive = seasons.concat(T.latest ? [live] : []);
    const AT = S.allTime(withLive, champions);
    const seasonIds = Array.from(new Set(Object.keys(champions).concat(Object.keys(history), [sid]))).sort().reverse();
    const missing = seasonIds.filter(k => k !== sid && !(history[k] && history[k].players));

    app.replaceChildren(
      h('h1', { class: 'page-title' }, 'All-time records'),
      h('p', { class: 'page-sub' }, 'Every season of CH Premier Tipping. The gold star marks the reigning champion; every title is listed here.'),
      h('div', { class: 'notice', id: 'at-notice', role: 'note' },
        'Full numbers so far: ', h('strong', {}, curName + ' (in progress)'), '. ',
        missing.length ? ['Past seasons: ', missing.map((k, i) => [i ? ', ' : '', SEASON_LABEL(k)]), " are on the honours board, but their points weren't kept in this site, so they're not in the totals below yet. The admin can import a past season's final table any time."] :
          [seasons.length ? ['Also included: ', seasons.map(x => x.name).join(', '), ' (final tables imported by the admin). '] : null, 'Past seasons are added by the admin at the end of each season, and their numbers then count here.']),
      h('section', { class: 'stats', 'aria-label': 'All-time records' },
        honours(seasonIds, champions, sid, T, curName),
        cabinet(AT, D),
        allTimeTable(AT, withLive),
        records(AT, T, ST, withLive, curName)));
  }

  // Season-by-season winners
  function honours(ids, champions, sid, T, curName) {
    return card('honours', 'Honours board', 'Season-by-season winners.',
      h('ul', { class: 'honours', id: 'honours' }, ids.map(k => {
        const c = champions[k];
        if (c) return h('li', {}, h('span', { class: 'yr' }, SEASON_LABEL(k)), h('span', { class: 'champ' }, nm(c.pid, c.name)), h('span', { class: 'tag' }, 'Champion'));
        if (k === sid) {
          const top = T.latest ? T.ladder.filter(r => r.pos === 1) : [];
          return h('li', {}, h('span', { class: 'yr' }, SEASON_LABEL(k)), h('span', {}, top.length ? ['Leader: ', nmList(top)] : 'Under way'), h('span', { class: 'tag' }, T.latest ? 'In progress, after GW' + T.latest : 'In progress'));
        }
        return h('li', {}, h('span', { class: 'yr' }, SEASON_LABEL(k)), h('span', {}, '–'), h('span', { class: 'tag' }, 'No champion recorded'));
      })));
  }

  // Titles won per player (stars)
  function cabinet(AT, D) {
    const pids = Array.from(new Set(S.playerList(D.pub.players).map(p => p.pid).concat(AT.players.filter(a => a.titles.length).map(a => a.pid))));
    const nameOf = pid => (D.pub.players[pid] && D.pub.players[pid].name) || (AT.players.find(a => a.pid === pid) || {}).name || pid;
    const list = pids.map(pid => ({ pid, name: nameOf(pid), n: titlesOf(pid).length })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    return h('article', { class: 'stat wide', id: 'at-titles' }, h('h3', {}, 'Titles won'), h('p', { class: 'q' }, 'One star per title. Around the site, only the reigning champion wears the star.'),
      h('div', { class: 'trophy-cabinet' }, list.map(p => h('div', { class: 't', 'data-pid': p.pid }, h('b', {}, p.name),
        h('div', { class: 'big-stars', 'aria-label': p.n + ' titles' }, '★'.repeat(p.n)),
        h('small', {}, p.n ? p.n + ' title' + (p.n > 1 ? 's' : '') + ': ' + titlesOf(p.pid).map(SEASON_LABEL).join(', ') : 'No titles yet')))));
  }

  function allTimeTable(AT, withLive) {
    if (!AT.ladder.length) return card('table', 'All-time table', null, h('p', {}, 'Appears once results are in.'));
    const rows = AT.ladder.map(r => h('tr', { 'data-pid': r.pid },
      h('td', { class: 'pos' }, r.pos + (r.shared ? '=' : '')), h('td', { class: 'l name' }, nm(r.pid, r.name)),
      h('td', { class: 'tot' }, String(r.points)), h('td', {}, String(r.gws)), h('td', {}, fmt1(r.avg)), h('td', {}, String(r.exact)), h('td', {}, String(r.seasons))));
    return h('article', { class: 'stat wide', id: 'at-table' }, h('h3', {}, 'All-time table'),
      h('p', { class: 'q' }, 'Points across ' + withLive.map(s => s.name + (s.live ? ' (so far)' : '')).join(', ') + '.'),
      h('div', { class: 'scroller' }, h('table', { class: 'ladder', id: 'alltime-ladder' }, h('caption', { class: 'sr' }, 'All-time table'),
        h('thead', {}, h('tr', {}, h('th', { class: 'pos', scope: 'col' }, 'Pos'), h('th', { class: 'l', scope: 'col' }, 'Player'), h('th', { scope: 'col' }, 'Points'), h('th', { scope: 'col' }, 'GWs'), h('th', { scope: 'col' }, 'Avg'), h('th', { scope: 'col' }, 'Exact'), h('th', { scope: 'col' }, 'Seasons'))),
        h('tbody', {}, rows))));
  }

  // Records. Totals use every season with numbers; match-by-match records use seasons played on this site.
  function records(AT, T, ST, withLive, curName) {
    const P = AT.players; const out = [];
    if (!P.length) return out;
    // best-ever GW
    const best = P.filter(a => a.best).sort((a, b) => b.best.pts - a.best.pts);
    if (best.length) {
      const top = best.filter(a => a.best.pts === best[0].best.pts);
      const allTop = []; // every GW where someone hit the record (live season has the detail)
      if (T.latest) ST.completeGws.forEach(g => T.players.forEach(p => { if ((T.perGw[g].rows[p.pid].total || 0) === best[0].best.pts) allTop.push({ pid: p.pid, name: p.name, gw: g, season: curName }); }));
      const list = allTop.length ? allTop : top.map(a => ({ pid: a.pid, name: a.name, gw: a.best.gw, season: a.best.season }));
      out.push(card('bestgw', 'Best-ever gameweek', 'Highest score in a single completed gameweek.', lead(best[0].best.pts + ' pts', list.map((x, i) => [i ? ', ' : '', nm(x.pid, x.name), ' (GW' + x.gw + (withLive.length > 1 ? ' ' + x.season : '') + ')']))));
    }
    const exL = leaders(P, 'exact');
    out.push(card('exact', 'Most exact scores, all-time', 'Spot-on scorelines.', lead(String(exL[0].exact), nmList(exL)), barRows(P, 'exact')));
    const capL = leaders(P, 'capPts');
    out.push(card('captain', 'Best captain record, all-time', 'Points from captain picks, and how often the captain scored.', lead(String(capL[0].capPts), nmList(capL)), barRows(P, 'capPts', (v, s) => v + ' pts · ' + pct(s.capRate))));
    const winL = leaders(P, 'gwWins');
    out.push(card('gwwins', 'Most gameweek wins', 'Times top of a gameweek (shared tops count).', lead(String(winL[0].gwWins), nmList(winL)), barRows(P, 'gwWins')));
    const avgL = leaders(P, 'avg');
    out.push(card('avg', 'Best average per gameweek', 'All-time points per gameweek.', lead(fmt1(avgL[0].avg), nmList(avgL)), barRows(P, 'avg', v => fmt1(v))));
    // best single season (finished seasons; the live one counts "so far")
    const seasonRows = [];
    withLive.forEach(se => Object.keys(se.players).forEach(pid => seasonRows.push({ pid, name: se.players[pid].name, pts: se.players[pid].points || 0, season: se.name + (se.live ? ' (so far)' : '') })));
    seasonRows.sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
    out.push(card('season', 'Highest season total', 'Best points haul in one season.', lead(String(seasonRows[0].pts), [nm(seasonRows[0].pid, seasonRows[0].name), ' · ' + seasonRows[0].season]),
      h('ul', { class: 'rows rows-wide' }, seasonRows.slice(0, 5).map((r, i) => h('li', {}, h('span', { class: 'n' }, '#' + (i + 1)), h('span', {}, nm(r.pid, r.name), h('span', { class: 'src' }, ' ' + r.season)), h('span', { class: 'v' }, String(r.pts)))))));
    const spL = leaders(P, 'spoons');
    out.push(card('spoons', 'Most wooden spoons', 'Times bottom of a completed gameweek. Character building.', lead(String(spL[0].spoons), nmList(spL)), barRows(P, 'spoons')));
    // match-by-match fun records from seasons played on this site
    if (T.latest) out.push(...funRecords(T, ST, curName));
    return out;
  }

  function funRecords(T, ST, curName) {
    const out = []; const plist = T.players;
    const six = {}, capStreak = {}, hitStreak = {};
    plist.forEach(p => { six[p.pid] = 0; capStreak[p.pid] = { best: 0, cur: 0 }; hitStreak[p.pid] = { best: 0, cur: 0 }; });
    let margin = null;
    T.gwNums.forEach(g => {
      const t = T.perGw[g];
      plist.forEach(p => {
        const r = t.rows[p.pid]; if (r.missed) { capStreak[p.pid].cur = 0; return; }
        let capCell = null;
        t.fixtures.forEach(f => {
          const c = r.cells[f.fid]; if (!c || c.pts === null) return;
          if (c.pts === 6) six[p.pid]++;
          if (c.cap) capCell = c;
          // run of matches with points
          const hs = hitStreak[p.pid]; if (c.pts > 0) { hs.cur++; hs.best = Math.max(hs.best, hs.cur); } else hs.cur = 0;
        });
        if (capCell) { const cs = capStreak[p.pid]; if (capCell.pts > 0) { cs.cur++; cs.best = Math.max(cs.best, cs.cur); } else cs.cur = 0; }
      });
      if (t.complete) {
        const vals = plist.map(p => ({ pid: p.pid, name: p.name, v: t.rows[p.pid].total || 0 })).sort((a, b) => b.v - a.v);
        if (vals.length > 1 && vals[0].v > vals[1].v) { const m = vals[0].v - vals[1].v; if (!margin || m > margin.m) margin = { m, pid: vals[0].pid, name: vals[0].name, gw: g }; }
      }
    });
    const mk = (obj, k) => plist.map(p => ({ pid: p.pid, name: p.name, v: k ? obj[p.pid][k] : obj[p.pid] }));
    const sixL = mk(six); const sixTop = leaders(sixL, 'v');
    out.push(card('six', 'Six-pointers', 'Captain on an exact score: the perfect pick. (' + curName + ' on.)', lead(String(sixTop[0].v), nmList(sixTop)), barRows(sixL, 'v')));
    const cs = mk(capStreak, 'best'); const csTop = leaders(cs, 'v');
    out.push(card('capstreak', 'Captain hot streak', 'Most gameweeks in a row with a captain that scored.', lead(String(csTop[0].v), nmList(csTop)), barRows(cs, 'v')));
    const hs = mk(hitStreak, 'best'); const hsTop = leaders(hs, 'v');
    out.push(card('hitstreak', 'On a roll', 'Most tips in a row that scored points.', lead(String(hsTop[0].v), nmList(hsTop)), barRows(hs, 'v')));
    out.push(card('margin', 'Biggest gameweek win', 'Largest winning margin in a completed gameweek.',
      margin ? lead('+' + margin.m, [nm(margin.pid, margin.name), ' (GW' + margin.gw + ')']) : h('p', {}, 'No outright gameweek win yet.')));
    return out;
  }

  load();
})();

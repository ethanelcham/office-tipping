// scoring.js : pure scoring + stats for Office Premier League Tipping.
// No DOM. Works in the browser (window.OT.Scoring) and in node (module.exports).
// Points are ALWAYS computed here from tips + results; nothing computed is ever stored.
'use strict';
(function () {

  const sign = n => (n > 0 ? 1 : n < 0 ? -1 : 0);
  const isNum = v => typeof v === 'number' && isFinite(v);

  // Result of a fixture: {h,a} when played with both scores, else null (postponed / scheduled = no result).
  function resultOf(f) {
    if (!f || f.status !== 'played' || !isNum(f.hs) || !isNum(f.as)) return null;
    return { h: f.hs, a: f.as };
  }

  // tip {h,a} | null, result {h,a} | null (or a fixture), isCap bool.
  // Returns null when there is no result yet (blank, not 0); 0 when there is no tip.
  function matchPoints(tip, result, isCap) {
    if (result && result.status !== undefined) result = resultOf(result);
    if (!result || !isNum(result.h) || !isNum(result.a)) return null;
    if (!tip || !isNum(tip.h) || !isNum(tip.a)) return 0;
    let base = 0;
    if (tip.h === result.h && tip.a === result.a) base = 3;
    else if (sign(tip.h - tip.a) === sign(result.h - result.a)) base = 1;
    return base * (isCap ? 2 : 1);
  }

  const outcome = (h, a) => sign(h - a); // 1 home, 0 draw, -1 away

  // Players: object {pid:{name,active,order}} -> sorted array [{pid,name,order}], active only.
  function playerList(players) {
    return Object.keys(players || {})
      .filter(pid => players[pid] && players[pid].active !== false)
      .map(pid => ({ pid, name: players[pid].name || pid, order: isNum(players[pid].order) ? players[pid].order : 999 }))
      .sort((x, y) => x.order - y.order || x.name.localeCompare(y.name));
  }

  // Fixtures of one GW, sorted by kickoff then id.
  function gwFixtures(fixtures, gw) {
    return Object.keys(fixtures || {})
      .filter(fid => fixtures[fid] && +fixtures[fid].gw === +gw)
      .map(fid => Object.assign({ fid }, fixtures[fid]))
      .sort((x, y) => (x.ko || 0) - (y.ko || 0) || (x.fid < y.fid ? -1 : 1));
  }

  // GW deadline = earliest kickoff of non-postponed fixtures.
  function computeDeadline(fixtures, gw) {
    const ko = gwFixtures(fixtures, gw).filter(f => f.status !== 'postponed').map(f => f.ko).filter(isNum);
    return ko.length ? Math.min.apply(null, ko) : null;
  }

  // For fixtures moved into this GW from another GW, tips entered earlier stay in place:
  // fall back to the tip stored under any other GW for that fixture (never as captain).
  function resolveTips(allTips, gw, fxList, pids) {
    const own = (allTips && allTips[gw]) || {};
    const out = {};
    pids.forEach(pid => {
      const ts = own[pid] ? Object.assign({}, own[pid], { p: Object.assign({}, own[pid].p || {}) }) : null;
      let merged = ts;
      fxList.forEach(f => {
        if (merged && merged.p[f.fid]) return;
        for (const g in (allTips || {})) {
          if (+g === +gw) continue;
          const o = allTips[g] && allTips[g][pid];
          if (o && o.p && o.p[f.fid]) {
            if (!merged) merged = { p: {}, locked: false, carried: true };
            merged.p[f.fid] = o.p[f.fid];
            merged.carriedFids = (merged.carriedFids || []).concat(f.fid);
            break;
          }
        }
      });
      if (merged) out[pid] = merged;
    });
    return out;
  }

  // fixtures: array of the GW's fixtures (with fid). tipsForGw: {pid: tipset}. players: array [{pid,name}] or object.
  // opts.deadlinePassed: apply the missed-lock rule (default true).
  // Returns {rows:{pid:row}, order:[pid], hasResults, resultsCount, complete, lowestLocked, anyLocked}
  function gwTotals(fixtures, tipsForGw, players, opts) {
    opts = opts || {};
    const deadlinePassed = opts.deadlinePassed !== false;
    const plist = Array.isArray(players) ? players : playerList(players);
    const fx = Array.isArray(fixtures) ? fixtures : Object.keys(fixtures).map(fid => Object.assign({ fid }, fixtures[fid]));
    const results = {};
    let resultsCount = 0;
    fx.forEach(f => { const r = resultOf(f); results[f.fid] = r; if (r) resultsCount++; });
    const hasResults = resultsCount > 0;
    const complete = hasResults && fx.every(f => results[f.fid] || f.status === 'postponed');
    const rows = {};
    plist.forEach(pl => {
      const ts = (tipsForGw || {})[pl.pid] || null;
      const locked = !!(ts && ts.locked);
      const missed = deadlinePassed && !locked;
      const row = {
        pid: pl.pid, name: pl.name, locked, missed, cells: {}, raw: 0, exact: 0, correct: 0,
        capPts: 0, capFid: ts && ts.cap || null, byAdmin: !!(ts && ts.byAdmin), adminNote: ts && ts.adminNote || '',
        imported: !!(ts && ts.imported), hasTips: !!(ts && ts.p && Object.keys(ts.p).length)
      };
      fx.forEach(f => {
        const tip = ts && ts.p && ts.p[f.fid] && isNum(ts.p[f.fid].h) && isNum(ts.p[f.fid].a) ? { h: ts.p[f.fid].h, a: ts.p[f.fid].a } : null;
        const cap = !!(ts && ts.cap === f.fid && !(ts.carriedFids && ts.carriedFids.indexOf(f.fid) >= 0));
        let pts = matchPoints(tip, results[f.fid], cap);
        if (missed && pts !== null) pts = null; // not locked in: per-match points don't count
        row.cells[f.fid] = { tip, cap, pts, result: results[f.fid] };
        if (pts !== null) {
          row.raw += pts;
          const r = results[f.fid];
          if (tip && tip.h === r.h && tip.a === r.a) row.exact++;
          if (tip && outcome(tip.h, tip.a) === outcome(r.h, r.a)) row.correct++;
          if (cap) row.capPts += pts;
        }
      });
      rows[pl.pid] = row;
    });
    const lockedRows = plist.map(p => rows[p.pid]).filter(r => !r.missed);
    const anyLocked = lockedRows.length > 0;
    const lowestLocked = anyLocked ? Math.min.apply(null, lockedRows.map(r => r.raw)) : 0;
    plist.forEach(p => {
      const r = rows[p.pid];
      if (!hasResults) r.total = null;
      else r.total = r.missed ? lowestLocked : r.raw;
    });
    return { rows, order: plist.map(p => p.pid), hasResults, resultsCount, complete, lowestLocked, anyLocked };
  }

  // Equal points share a position (1, 2=, 2=, 4). Display tie-break: more exact scores, then name.
  function rankRows(items, key) {
    key = key || 'total';
    const s = items.slice().sort((x, y) => (y[key] || 0) - (x[key] || 0) || (y.exact || 0) - (x.exact || 0) || String(x.name).localeCompare(String(y.name)));
    s.forEach((r, i) => {
      const first = s.findIndex(o => (o[key] || 0) === (r[key] || 0));
      r.pos = first + 1;
      r.shared = s.filter(o => (o[key] || 0) === (r[key] || 0)).length > 1;
    });
    return s;
  }

  // season: {fixtures, gws:{gw:{deadline}}, tips:{gw:{pid:tipset}}, players:{pid:{...}}, now:ms}
  // Returns per-GW totals, cumulative and the ladder.
  function seasonTable(season) {
    const now = isNum(season.now) ? season.now : Date.now();
    const plist = playerList(season.players);
    const pids = plist.map(p => p.pid);
    const perGw = {};
    const gwNums = [];
    for (let gw = 1; gw <= 38; gw++) {
      const fx = gwFixtures(season.fixtures, gw);
      if (!fx.length) continue;
      const dl = season.gws && season.gws[gw] && isNum(season.gws[gw].deadline) ? season.gws[gw].deadline : computeDeadline(season.fixtures, gw);
      const deadlinePassed = dl !== null && now >= dl;
      const tips = resolveTips(season.tips, gw, fx, pids);
      const t = gwTotals(fx, tips, plist, { deadlinePassed });
      t.gw = gw; t.deadline = dl; t.deadlinePassed = deadlinePassed; t.fixtures = fx;
      perGw[gw] = t;
      if (t.hasResults) gwNums.push(gw);
    }
    const cumulative = {};
    pids.forEach(pid => { cumulative[pid] = []; });
    let run = {}; pids.forEach(pid => { run[pid] = 0; });
    const cumByGw = {};
    gwNums.forEach(gw => {
      pids.forEach(pid => { run[pid] += perGw[gw].rows[pid].total || 0; cumulative[pid].push({ gw, total: run[pid] }); });
      cumByGw[gw] = Object.assign({}, run);
    });
    const latest = gwNums.length ? gwNums[gwNums.length - 1] : null;
    const prev = gwNums.length > 1 ? gwNums[gwNums.length - 2] : null;
    const exactTo = (pid, upto) => gwNums.filter(g => g <= upto).reduce((s, g) => s + perGw[g].rows[pid].exact, 0);
    const mk = upto => plist.map(p => ({ pid: p.pid, name: p.name, total: upto ? cumByGw[upto][p.pid] : 0, exact: upto ? exactTo(p.pid, upto) : 0 }));
    const ladder = rankRows(mk(latest));
    const prevRanked = prev ? rankRows(mk(prev)) : null;
    ladder.forEach(r => {
      r.thisGw = latest ? perGw[latest].rows[r.pid].total : null;
      r.thisGwMissed = latest ? perGw[latest].rows[r.pid].missed : false;
      if (prevRanked) { const pr = prevRanked.find(x => x.pid === r.pid); r.prevPos = pr.pos; r.move = pr.pos - r.pos; } else { r.prevPos = null; r.move = 0; }
    });
    return { players: plist, perGw, gwNums, latest, cumulative, ladder };
  }

  // Fun stats. Uses only locked (counted) tips and fixtures with results.
  function stats(season, table) {
    table = table || seasonTable(season);
    const plist = table.players;
    const S = {};
    plist.forEach(p => {
      S[p.pid] = { pid: p.pid, name: p.name, total: 0, gws: 0, exact: 0, correct: 0, tipped: 0, home: 0, draw: 0, away: 0,
        capPts: 0, capCount: 0, capHits: 0, capTeams: {}, goalsTipped: 0, goalsActual: 0, draws: 0, drawsLanded: 0,
        teamPts: {}, loneWolfPts: 0, loneWolfTips: 0, gwWins: 0, spoons: 0, best: null, worst: null };
    });
    const allCapTeams = {};
    const completeGws = [];
    table.gwNums.forEach(gw => {
      const t = table.perGw[gw];
      if (t.complete) completeGws.push(gw);
      plist.forEach(p => { const r = t.rows[p.pid]; S[p.pid].total += r.total || 0; S[p.pid].gws++; });
      t.fixtures.forEach(f => {
        const res = resultOf(f);
        // majority outcome among counted tips for this fixture
        const counts = { 1: 0, 0: 0, '-1': 0 };
        plist.forEach(p => { const c = t.rows[p.pid].cells[f.fid]; if (c && c.tip && !t.rows[p.pid].missed) counts[outcome(c.tip.h, c.tip.a)]++; });
        const nTips = counts[1] + counts[0] + counts[-1];
        plist.forEach(p => {
          const row = t.rows[p.pid]; const c = row.cells[f.fid]; const s = S[p.pid];
          if (row.missed || !c || !c.tip) return;
          const o = outcome(c.tip.h, c.tip.a);
          // tip habits count every counted tip (even before a result)
          if (c.cap && o !== 0) {
            const team = o > 0 ? f.home : f.away;
            s.capTeams[team] = (s.capTeams[team] || 0) + 1; allCapTeams[team] = (allCapTeams[team] || 0) + 1;
          }
          if (!res) return;
          s.tipped++;
          if (o > 0) s.home++; else if (o < 0) s.away++; else s.draw++;
          s.goalsTipped += c.tip.h + c.tip.a; s.goalsActual += res.h + res.a;
          if (o === 0) { s.draws++; if (outcome(res.h, res.a) === 0) s.drawsLanded++; }
          if (c.pts > 0) s.correct++;
          if (c.tip.h === res.h && c.tip.a === res.a) s.exact++;
          if (c.cap) { s.capCount++; s.capPts += c.pts; if (c.pts > 0) s.capHits++; }
          [f.home, f.away].forEach(team => { s.teamPts[team] = (s.teamPts[team] || 0) + c.pts; });
          // lone wolf: tip outcome picked by fewer than half of the group's tippers
          if (nTips >= 3 && counts[o] * 2 < nTips) { s.loneWolfTips++; s.loneWolfPts += c.pts; }
        });
      });
    });
    // GW wins / spoons / best / worst on completed GWs
    completeGws.forEach(gw => {
      const t = table.perGw[gw];
      const vals = plist.map(p => t.rows[p.pid].total || 0);
      const hi = Math.max.apply(null, vals), lo = Math.min.apply(null, vals);
      plist.forEach(p => {
        const v = t.rows[p.pid].total || 0, s = S[p.pid];
        if (v === hi) s.gwWins++;
        if (v === lo) s.spoons++;
        if (!s.best || v > s.best.pts) s.best = { gw, pts: v };
        if (!s.worst || v < s.worst.pts) s.worst = { gw, pts: v };
      });
    });
    const list = plist.map(p => {
      const s = S[p.pid];
      s.avg = s.gws ? s.total / s.gws : 0;
      s.capRate = s.capCount ? s.capHits / s.capCount : 0;
      s.avgGoalsTipped = s.tipped ? s.goalsTipped / s.tipped : 0;
      s.avgGoalsActual = s.tipped ? s.goalsActual / s.tipped : 0;
      s.optimism = s.avgGoalsTipped - s.avgGoalsActual;
      s.favCap = topKey(s.capTeams);
      s.whisperer = topKey(s.teamPts);
      s.form = table.gwNums.slice(-5).map(gw => ({ gw, pts: table.perGw[gw].rows[p.pid].total || 0, missed: table.perGw[gw].rows[p.pid].missed }));
      return s;
    });
    const capTop = Object.keys(allCapTeams).map(team => ({ team, n: allCapTeams[team] })).sort((a, b) => b.n - a.n || a.team.localeCompare(b.team)).slice(0, 5);
    let bestGw = null, worstGw = null;
    list.forEach(s => {
      if (s.best && (!bestGw || s.best.pts > bestGw.pts)) bestGw = { name: s.name, gw: s.best.gw, pts: s.best.pts };
      if (s.worst && (!worstGw || s.worst.pts < worstGw.pts)) worstGw = { name: s.name, gw: s.worst.gw, pts: s.worst.pts };
    });
    // all players sharing best/worst values
    const allAt = (key, pts) => {
      const out = [];
      completeGws.forEach(gw => plist.forEach(p => { if ((table.perGw[gw].rows[p.pid].total || 0) === pts) out.push({ name: p.name, gw }); }));
      return out;
    };
    if (bestGw) bestGw.all = allAt('best', bestGw.pts);
    if (worstGw) worstGw.all = allAt('worst', worstGw.pts);
    return { players: list, capTop, bestGw, worstGw, completeGws, playedGws: table.gwNums.slice() };
  }

  function topKey(obj) {
    const ks = Object.keys(obj || {});
    if (!ks.length) return null;
    ks.sort((a, b) => obj[b] - obj[a] || a.localeCompare(b));
    return { key: ks[0], n: obj[ks[0]] };
  }

  const api = { sign, outcome, resultOf, matchPoints, playerList, gwFixtures, computeDeadline, resolveTips, gwTotals, rankRows, seasonTable, ladder: s => seasonTable(s).ladder, stats };
  if (typeof window !== 'undefined') { window.OT = window.OT || {}; window.OT.Scoring = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

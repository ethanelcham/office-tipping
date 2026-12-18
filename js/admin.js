// admin.js : admin sign-in + Results / Tips / Fixtures / Players / Settings tabs.
'use strict';
(function () {
  const { h, $, $$, fmtKo, badge, chrome, toast, confirmBox, errorBox, loadSeason, CLUB_NAMES, sydneyToUtc, utcToSydneyFields, nm, SEASON_LABEL } = OT.ui;
  const S = OT.Scoring; const api = OT.api; const A = api.admin;
  const SV = { '.sv': 'timestamp' };
  const app = $('#app');
  let D = null, tab = 'results', gwSel = null, playerSel = null;
  chrome('admin');

  const isAdmin = () => { const w = api.who(); return !!(w && w.admin); };
  const strip = f => { const o = Object.assign({}, f); delete o.fid; return o; };

  async function load() {
    if (!isAdmin()) { signIn(); return; }
    try { D = await loadSeason(); }
    catch (e) { errorBox(app, e); return; }
    if (!isAdmin()) { signIn('Your admin session has ended. Sign in again.'); return; }
    if (gwSel === null) {
      const t = api.now(); gwSel = 1;
      for (let g = 1; g <= 38; g++) { const d = D.pub.gws[g] && D.pub.gws[g].deadline; if (d && d <= t) gwSel = g; }
    }
    render();
  }
  async function refresh(msg) { D = await loadSeason(); render(); if (msg) toast(msg); }

  // ---------- sign in ----------
  // Mock/test mode only: the live database always has an admin PIN (set by JARVIS), so the live page only offers "Change".
  function firstSetup() {
    const a = h('input', { id: 'setup-pin', type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 });
    const b = h('input', { id: 'setup-pin2', type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 });
    const e2 = h('p', { class: 'form-err', role: 'alert' });
    const f = h('form', { class: 'pin-form', id: 'setup-form' }, h('p', {}, 'Only works while no admin PIN exists.'),
      h('label', { for: 'setup-pin' }, 'New admin PIN (4 to 8 digits)', a), h('label', { for: 'setup-pin2' }, 'Type it again', b), e2,
      h('button', { class: 'btn', type: 'submit' }, 'Set admin PIN'));
    f.addEventListener('submit', async ev => {
      ev.preventDefault(); e2.textContent = '';
      if (a.value !== b.value) { e2.textContent = "The PINs don't match."; return; }
      try { await api.setupAdminPin(a.value.trim()); OT.ui.toast('Admin PIN set'); load(); } catch (ex) { e2.textContent = ex.message; }
    });
    return h('details', { id: 'setup-details', style: { marginTop: '8px' } }, h('summary', { style: { cursor: 'pointer', minHeight: '44px', paddingTop: '10px' } }, 'First-time setup (test mode)'), f);
  }

  function signIn(note) {
    const err = h('p', { class: 'form-err', role: 'alert', id: 'admin-err' }, note || '');
    const inp = h('input', { id: 'admin-pin', type: 'password', inputmode: 'numeric', autocomplete: 'current-password', maxlength: 8 });
    const form = h('form', { class: 'pin-form', id: 'admin-form' }, h('label', { for: 'admin-pin' }, 'Admin PIN', inp), err,
      h('button', { class: 'btn btn-go', type: 'submit' }, 'Sign in as admin'));
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = '';
      try { await api.signInAdmin(inp.value.trim()); toast('Signed in as admin'); load(); }
      catch (ex) { err.textContent = ex.code === 'wrong-pin' ? 'Wrong PIN.' : ex.message; inp.value = ''; inp.focus(); }
    });
    const setup = h('details', { style: { marginTop: '16px' }, id: 'change-pin-details' }, h('summary', { style: { cursor: 'pointer', minHeight: '44px', paddingTop: '10px' } }, 'Change the admin PIN'),
      (() => {
        const o = h('input', { id: 'cp-old', type: 'password', inputmode: 'numeric', autocomplete: 'current-password', maxlength: 8 });
        const a = h('input', { id: 'cp-new', type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 });
        const b = h('input', { id: 'cp-new2', type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 });
        const e2 = h('p', { class: 'form-err', role: 'alert', id: 'cp-err' });
        const f = h('form', { class: 'pin-form', id: 'change-pin-form' }, h('p', {}, 'You need the current admin PIN to set a new one.'),
          h('label', { for: 'cp-old' }, 'Current admin PIN', o), h('label', { for: 'cp-new' }, 'New admin PIN (4 to 8 digits)', a), h('label', { for: 'cp-new2' }, 'New PIN again', b), e2,
          h('button', { class: 'btn', type: 'submit' }, 'Change admin PIN'));
        f.addEventListener('submit', async ev => {
          ev.preventDefault(); e2.textContent = '';
          if (a.value !== b.value) { e2.textContent = "The new PINs don't match."; return; }
          if (!/^[0-9]{4,8}$/.test(a.value)) { e2.textContent = 'The new PIN must be 4 to 8 digits.'; return; }
          try { await api.changeAdminPin(o.value.trim(), a.value.trim()); toast('Admin PIN changed. You are signed in.'); load(); } catch (ex) { e2.textContent = ex.message; o.value = ''; o.focus(); }
        });
        return f;
      })());
    app.replaceChildren(h('h1', { class: 'page-title' }, 'Admin'), h('section', { class: 'panel' }, h('h2', {}, 'Admin sign-in'), form, setup, api.mode === 'mock' ? firstSetup() : null));
    inp.focus();
  }

  // ---------- frame ----------
  const TABS = [['results', 'Results'], ['tips', 'Tips'], ['captain', 'Captain rule'], ['fixtures', 'Fixtures'], ['players', 'Players'], ['seasons', 'Champions'], ['settings', 'Settings']];
  function render() {
    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Admin sections' }, TABS.map(([k, l]) =>
      h('button', { type: 'button', role: 'tab', id: 'tab-' + k, 'aria-selected': k === tab ? 'true' : 'false', 'aria-controls': 'panel', onclick: () => { tab = k; if (k === 'captain') { const nx = Object.keys(D.pub.gws).map(Number).sort((x, y) => x - y).find(g => D.pub.gws[g].deadline > api.now()); if (nx) gwSel = nx; } render(); } }, l)));
    const panel = h('section', { class: 'tabpanel', id: 'panel', role: 'tabpanel', 'aria-labelledby': 'tab-' + tab });
    ({ results: resultsTab, tips: tipsTab, captain: captainTab, fixtures: fixturesTab, players: playersTab, seasons: seasonsTab, settings: settingsTab })[tab](panel);
    app.replaceChildren(h('h1', { class: 'page-title' }, 'Admin'), tabs, panel);
  }
  function gwPicker(onChange) {
    return h('label', { class: 'field inline' }, 'Gameweek',
      h('select', { id: 'adm-gw', onchange: e => { gwSel = +e.target.value; onChange(); } },
        Array.from({ length: 38 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === gwSel ? true : null }, 'GW ' + (i + 1)))));
  }
  const fxTitle = f => h('div', { class: 'ttl' }, badge(f.home, 'sm'), f.home, h('span', { class: 'muted' }, 'v'), badge(f.away, 'sm'), f.away);
  async function guard(fn, okMsg) {
    try { await fn(); await refresh(okMsg); }
    catch (e) { toast(e.code === 'denied' ? 'Not allowed: your admin session may have ended. Sign in again.' : e.message, 'err'); }
  }
  async function writeDeadlines(gws) {
    for (const g of new Set(gws)) { const d = S.computeDeadline(D.pub.fixtures, g); await A.putDeadline(g, d); }
  }

  // ---------- Results ----------
  function resultsTab(panel) {
    const fx = S.gwFixtures(D.pub.fixtures, gwSel);
    const t = S.seasonTable(D.season).perGw[gwSel];
    const list = fx.map(f => {
      const hs = h('input', { class: 'num', type: 'number', inputmode: 'numeric', min: 0, max: 30, 'aria-label': f.home + ' goals', value: S.resultOf(f) ? f.hs : '', 'data-k': 'hs' });
      const as = h('input', { class: 'num', type: 'number', inputmode: 'numeric', min: 0, max: 30, 'aria-label': f.away + ' goals', value: S.resultOf(f) ? f.as : '', 'data-k': 'as' });
      const post = h('input', { type: 'checkbox', checked: f.status === 'postponed' ? true : null });
      const save = () => {
        const a = hs.value === '' ? NaN : +hs.value, b = as.value === '' ? NaN : +as.value;
        if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a <= 30 && b <= 30)) { toast('Enter both scores (0 to 30).', 'err'); return; }
        const o = Object.assign(strip(f), { status: 'played', hs: a, as: b, src: 'admin' });
        guard(() => A.putFixture(f.fid, o), 'Result saved. Points updated.');
      };
      const clear = () => { const o = strip(f); delete o.hs; delete o.as; delete o.src; o.status = 'scheduled'; guard(() => A.putFixture(f.fid, o), 'Result cleared'); };
      post.addEventListener('change', () => {
        const o = strip(f); delete o.hs; delete o.as;
        o.status = post.checked ? 'postponed' : 'scheduled'; o.src = 'admin';
        guard(async () => { await A.putFixture(f.fid, o); D.pub.fixtures[f.fid] = o; await writeDeadlines([f.gw]); }, post.checked ? 'Marked postponed' : 'Back on the schedule');
      });
      return h('div', { class: 'adm-row', 'data-fid': f.fid }, fxTitle(f),
        h('div', { class: 'src' }, fmtKo(f.ko) + ' Sydney' + (f.src ? ' · result from ' + (f.src === 'admin' ? 'admin' : 'auto feed') : '') + (f.status === 'postponed' ? ' · postponed' : '')),
        h('div', { class: 'ctl' }, hs, h('span', {}, '–'), as,
          h('button', { class: 'btn btn-go btn-sm', type: 'button', 'data-act': 'save', onclick: save }, 'Save result'),
          S.resultOf(f) ? h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: clear }, 'Clear') : null,
          h('label', { class: 'check' }, post, 'Postponed')));
    });
    const totals = t && t.hasResults ? h('p', { class: 'src', id: 'adm-totals', style: { marginTop: '12px', fontSize: '14px' } }, 'GW totals: ' + t.order.map(pid => t.rows[pid].name + ' ' + t.rows[pid].total + (t.rows[pid].missed ? '*' : '')).join(', ')) : null;
    panel.append(h('h2', {}, 'Enter results'), h('div', { class: 'toolbar' }, gwPicker(render)), h('div', { class: 'adm-list' }, list), totals);
  }

  // ---------- Tips ----------
  function tipsTab(panel) {
    const players = S.playerList(D.pub.players);
    if (!playerSel || !D.pub.players[playerSel]) playerSel = players[0] && players[0].pid;
    const fx = S.gwFixtures(D.pub.fixtures, gwSel);
    const ts = (D.tips[gwSel] && D.tips[gwSel][playerSel]) || null;
    const pSel = h('label', { class: 'field inline' }, 'Player', h('select', { id: 'adm-player', onchange: e => { playerSel = e.target.value; render(); } },
      players.map(p => h('option', { value: p.pid, selected: p.pid === playerSel ? true : null }, p.name))));
    const rows = fx.map(f => {
      const t = ts && ts.p && ts.p[f.fid];
      return h('div', { class: 'adm-row', 'data-fid': f.fid }, fxTitle(f),
        h('div', { class: 'ctl' },
          h('input', { class: 'num', type: 'number', min: 0, max: 20, inputmode: 'numeric', 'aria-label': f.home + ' goals', value: t ? t.h : '', 'data-k': 'h' }), h('span', {}, '–'),
          h('input', { class: 'num', type: 'number', min: 0, max: 20, inputmode: 'numeric', 'aria-label': f.away + ' goals', value: t ? t.a : '', 'data-k': 'a' }),
          h('label', { class: 'check' }, h('input', { type: 'radio', name: 'adm-cap', value: f.fid, checked: ts && ts.cap === f.fid ? true : null }), 'Captain')));
    });
    const locked = h('input', { type: 'checkbox', id: 'adm-locked', checked: ts && ts.locked ? true : null });
    const note = h('input', { type: 'text', id: 'adm-note', maxlength: 140, value: (ts && ts.adminNote) || '', placeholder: 'e.g. Sent by message on Friday' });
    const save = async () => {
      const p = {}; let bad = false;
      fx.forEach(f => {
        const r = $(`.adm-row[data-fid="${f.fid}"]`, panel); const a = $('[data-k=h]', r).value, b = $('[data-k=a]', r).value;
        if (a === '' && b === '') return;
        if (a === '' || b === '' || +a < 0 || +b < 0 || +a > 20 || +b > 20) { bad = true; return; }
        p[f.fid] = { h: +a, a: +b };
      });
      if (bad) { toast('Each tip needs both scores (0 to 20).', 'err'); return; }
      if (!Object.keys(p).length) { toast('Enter at least one tip.', 'err'); return; }
      const capEl = $('input[name=adm-cap]:checked', panel);
      const o = { p, locked: locked.checked, savedAt: SV, byAdmin: true };
      if (capEl && p[capEl.value]) o.cap = capEl.value;
      if (note.value.trim()) o.adminNote = note.value.trim().slice(0, 140);
      if (ts && ts.imported) o.imported = true;
      if (locked.checked) o.lockedAt = ts && ts.locked && ts.lockedAt ? ts.lockedAt : SV;
      await guard(async () => {
        await A.putTips(gwSel, playerSel, o);
        const lk = D.pub.locks[gwSel] && D.pub.locks[gwSel][playerSel];
        if (locked.checked && !lk) await A.putLock(gwSel, playerSel, SV);
        if (!locked.checked && lk) await A.putLock(gwSel, playerSel, null);
      }, 'Tips saved for ' + D.pub.players[playerSel].name);
    };
    const del = async () => {
      if (!await confirmBox('Delete these tips?', 'This removes ' + D.pub.players[playerSel].name + "'s Gameweek " + gwSel + ' tips.', 'Delete')) return;
      guard(async () => { await A.putTips(gwSel, playerSel, null); await A.putLock(gwSel, playerSel, null); }, 'Tips deleted');
    };
    panel.append(h('h2', {}, 'Edit tips for a player'),
      h('div', { class: 'toolbar' }, pSel, gwPicker(render)),
      h('p', { class: 'src' }, ts ? (ts.locked ? 'Locked in' + (ts.lockedAt ? ' ' + fmtKo(ts.lockedAt) : '') : 'Draft, not locked') + (ts.byAdmin ? ' · edited by admin' : '') + (ts.imported ? ' · imported from the spreadsheet' : '') : 'No tips yet'),
      h('div', { class: 'adm-list' }, rows),
      h('div', { class: 'toolbar', style: { marginTop: '12px' } },
        h('label', { class: 'check' }, locked, 'Locked in'),
        h('label', { class: 'field', style: { flex: '1 1 220px' } }, 'Admin note (shown on the results grid)', note)),
      h('div', { class: 'toolbar' }, h('button', { class: 'btn btn-go', type: 'button', id: 'adm-tips-save', onclick: save }, 'Save tips'),
        ts ? h('button', { class: 'btn btn-ghost', type: 'button', onclick: del }, 'Delete tips') : null));
  }

  // ---------- Captain rule ----------
  // Shows the half + qualifying teams per GW, flags locked captains that break the rule, and saves the
  // official list (gws/<gw>/cap) that the security rules check on lock-in. The results bot also saves it
  // automatically until each GW's deadline; after the deadline it is frozen.
  function captainTab(panel) {
    const rule = D.pub.capRule;
    const info = S.capInfo(D.pub.fixtures, D.pub.gws, gwSel, rule);
    const dl = (D.pub.gws[gwSel] && D.pub.gws[gwSel].deadline) || S.computeDeadline(D.pub.fixtures, gwSel);
    const defHalf = S.capHalf(rule, gwSel);
    const table = S.leagueTable(D.pub.fixtures, dl); const n = Math.floor(table.length / 2);
    const live = h => (h === 'top' ? table.slice(0, n) : table.slice(n)).map(r => r.team);
    const stored = D.pub.gws[gwSel] && D.pub.gws[gwSel].cap;
    const halfSel = h('select', { id: 'cap-half', 'aria-label': 'Half for this gameweek' },
      ['top', 'bottom'].map(x => h('option', { value: x, selected: (info.half || defHalf || 'top') === x ? true : null }, x === 'top' ? 'Top half (1st to 10th)' : 'Bottom half (11th to 20th)')));
    // tick boxes: start from the saved list (or the live table), the admin can adjust (e.g. points deductions)
    const cur = info.active ? info.teams : live(defHalf || 'top');
    const boxes = table.map(r => h('label', { class: 'cap-tick' }, h('input', { type: 'checkbox', value: r.team, checked: cur.indexOf(r.team) >= 0 ? true : null }), ' ' + r.pos + '. ' + r.team));
    const tickHalf = () => { const l = live(halfSel.value); boxes.forEach(b => { const i = b.querySelector('input'); i.checked = l.indexOf(i.value) >= 0; }); };
    halfSel.addEventListener('change', tickHalf);
    const save = () => { const half = halfSel.value; const teams = {}; boxes.forEach(b => { const i = b.querySelector('input'); if (i.checked) teams[i.value] = true; });
      if (!Object.keys(teams).length) { toast('Tick at least one team.', 'err'); return; }
      guard(() => A.putCap(gwSel, { half, teams, src: 'admin', at: SV }), 'GW' + gwSel + ' qualifying teams saved (' + half + ' half, ' + Object.keys(teams).length + ' teams)'); };
    const clear = () => guard(() => A.putCap(gwSel, null), 'Saved list removed: the site works it out from the table again');
    const diff = info.active && info.stored && (() => { const a = live(info.half).slice().sort().join('|'), b = info.teams.slice().sort().join('|'); return a !== b; })();
    // locked captains that break the rule in this GW
    const fx = S.gwFixtures(D.pub.fixtures, gwSel); const flags = [];
    if (info.active) S.playerList(D.pub.players).forEach(p => {
      const ts = D.tips[gwSel] && D.tips[gwSel][p.pid]; if (!ts || !ts.locked) return;
      const f = ts.cap && D.pub.fixtures[ts.cap]; const chk = S.capCheck(f, f && ts.p && ts.p[ts.cap], info);
      if (!chk.ok) flags.push({ p, why: chk.reason, f });
    });
    panel.append(h('h2', {}, 'Captain rule'),
      h('p', { class: 'src' }, 'From GW' + rule.from + ' the captain must back a ' + rule.first + '-half team to win, then it alternates every gameweek. Earlier gameweeks have no restriction.'),
      h('div', { class: 'toolbar' }, gwPicker(render)),
      h('div', { class: 'adm-row', id: 'cap-admin' },
        h('div', { class: 'ttl' }, 'GW' + gwSel + ': ' + (info.active ? info.half + ' half' : defHalf ? defHalf + ' half (no table yet)' : 'no restriction')),
        h('p', { class: 'src' }, info.active ? (info.stored ? 'Saved list' + (D.pub.gws[gwSel].cap.src === 'admin' ? ' (by admin)' : ' (by the results bot)') + ', this is what lock-in is checked against: ' : 'Not saved yet, worked out live from the table: ') + info.teams.join(', ') : ''),
        diff ? h('p', { class: 'warn-txt' }, 'The table has changed since this list was saved. Current ' + info.half + ' half: ' + live(info.half).join(', ') + '. Save again only if the gameweek has not started.') : null,
        info.pending ? h('p', { class: 'warn-txt' }, 'Provisional: ' + info.waiting + ' earlier match(es) still to be played or entered, so the table is not final yet.') : null,
        defHalf || stored ? h('div', { class: 'cap-ticks', id: 'cap-ticks' }, boxes) : null,
        defHalf || stored ? h('p', { class: 'src' }, 'A list you save here is final for this gameweek: the results bot will not change it. Remove it to go back to the automatic list.') : null,
        !(defHalf || stored) ? null : h('div', { class: 'ctl' }, h('label', { class: 'field inline' }, 'Half', halfSel),
          h('button', { class: 'btn btn-go btn-sm', type: 'button', id: 'cap-save', onclick: save }, 'Save qualifying teams'),
          stored ? h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: clear }, 'Remove saved list') : null)),
      h('div', { class: 'adm-row', id: 'cap-flags' }, h('div', { class: 'ttl' }, 'Captain check, GW' + gwSel),
        !info.active ? h('p', { class: 'src' }, 'No captain restriction this gameweek.') :
          flags.length ? flags.map(x => h('p', { class: 'warn-txt' }, x.p.name + ': ' + (x.f ? x.f.home + ' v ' + x.f.away + '. ' : '') + x.why)) :
            h('p', { class: 'ok-txt' }, 'Every locked-in captain follows the rule.'),
        h('p', { class: 'src' }, 'Policy: a captain that was valid when locked in stays valid, even if a result is corrected later. Points are never taken away for that. The admin can fix a captain in the Tips tab.')));
  }

  // ---------- Champions + past seasons ----------
  function seasonsTab(panel) {
    const ch = D.pub.champions || {}; const hist = D.pub.history || {};
    const players = S.playerList(D.pub.players);
    const rows = Object.keys(ch).sort().reverse().map(k => h('div', { class: 'adm-row', 'data-season': k },
      h('div', { class: 'ttl' }, SEASON_LABEL(k), ' · ', nm(ch[k].pid, ch[k].name)),
      h('div', { class: 'ctl' }, h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
        if (!await confirmBox('Remove the ' + SEASON_LABEL(k) + ' champion?', 'That title is removed from the All-time page (and the star, if it was the most recent).', 'Remove')) return;
        guard(() => A.putChampion(k, null), 'Champion removed');
      } }, 'Remove'))));
    const seasonIn = h('input', { type: 'text', id: 'ch-season', maxlength: 7, placeholder: 'e.g. 2026-27', value: api.sid });
    const who = h('select', { id: 'ch-player' }, players.map(p => h('option', { value: p.pid }, p.name)), h('option', { value: '' }, 'Someone else (type the name)'));
    const other = h('input', { type: 'text', id: 'ch-other', maxlength: 24, placeholder: 'Name, if not in the list' });
    const addChamp = () => {
      const k = seasonIn.value.trim(); if (!/^\d{4}-\d{2}$/.test(k)) { toast('Season like 2026-27.', 'err'); return; }
      let pid = who.value, name = pid ? D.pub.players[pid].name : other.value.trim();
      if (!name) { toast('Pick or type the winner.', 'err'); return; }
      if (!pid) pid = name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'player';
      guard(() => A.putChampion(k, { pid, name }), SEASON_LABEL(k) + ' champion: ' + name);
    };
    // past season import (CSV)
    const hSeason = h('input', { type: 'text', id: 'hist-season', maxlength: 7, placeholder: 'e.g. 2025-26' });
    const csv = h('textarea', { id: 'hist-csv', placeholder: 'name,points,exact,captain_points,gw_wins,best_gw' });
    const importHist = () => {
      const k = hSeason.value.trim(); if (!/^\d{4}-\d{2}$/.test(k)) { toast('Season like 2025-26.', 'err'); return; }
      const lines = csv.value.trim().split(/\r?\n/).filter(Boolean); if (lines.length < 2) { toast('Paste a header line and one line per player.', 'err'); return; }
      const head = lines[0].toLowerCase().split(',').map(x => x.trim());
      const MAP = { points: 'points', exact: 'exact', captain_points: 'capPts', gw_wins: 'gwWins', best_gw: 'bestGw', spoons: 'spoons', gameweeks: 'gws', correct: 'correct' };
      if (head[0] !== 'name' || head.indexOf('points') < 0) { toast('First column must be name, and include a points column.', 'err'); return; }
      const ps = {}; let bad = '';
      lines.slice(1).forEach(l => {
        const c = l.split(',').map(x => x.trim()); const name = c[0]; if (!name) return;
        const pid = Object.keys(D.pub.players).find(x => D.pub.players[x].name.toLowerCase() === name.toLowerCase()) || name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 20);
        const o = { name: name.slice(0, 24) };
        head.forEach((k2, i) => { if (!i || !MAP[k2] || c[i] === '' || c[i] === undefined) return; const v = Number(c[i]); if (!isFinite(v)) bad = name + ' ' + k2; else o[MAP[k2]] = v; });
        if (o.gwWins === undefined) delete o.gwWins;
        ps[pid] = o;
      });
      if (bad) { toast('Not a number: ' + bad, 'err'); return; }
      guard(() => A.putHistory(k, { name: SEASON_LABEL(k), players: ps }), SEASON_LABEL(k) + ' imported (' + Object.keys(ps).length + ' players)');
    };
    panel.append(h('h2', {}, 'Champions'),
      h('p', { class: 'src' }, 'The most recent champion wears a gold star next to their name across the site; every title is listed on the All-time page. At the end of a season, add the winner here.'),
      h('div', { class: 'adm-list', id: 'champ-list' }, rows.length ? rows : h('p', {}, 'No champions recorded yet.')),
      h('div', { class: 'adm-row' }, h('div', { class: 'ttl' }, 'Add a champion'),
        h('div', { class: 'ctl' }, h('label', { class: 'field inline' }, 'Season', seasonIn), h('label', { class: 'field inline' }, 'Winner', who), h('label', { class: 'field inline' }, 'Other name', other),
          h('button', { class: 'btn btn-go btn-sm', type: 'button', id: 'ch-add', onclick: addChamp }, 'Save champion'))),
      h('h2', { style: { marginTop: '18px' } }, 'Past seasons (All-time page)'),
      h('p', { class: 'src' }, 'Imported: ' + (Object.keys(hist).length ? Object.keys(hist).sort().map(SEASON_LABEL).join(', ') : 'none yet') + '. Paste a past season\'s final table as CSV. Columns: name, points, and any of exact, captain_points, gw_wins, best_gw, spoons, gameweeks, correct.'),
      h('div', { class: 'adm-row' }, h('div', { class: 'ctl' }, h('label', { class: 'field inline' }, 'Season', hSeason)), csv,
        h('div', { class: 'ctl' }, h('button', { class: 'btn btn-go btn-sm', type: 'button', id: 'hist-import', onclick: importHist }, 'Import season'),
          Object.keys(hist).map(k => h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
            if (!await confirmBox('Delete imported ' + SEASON_LABEL(k) + '?', 'Its numbers leave the all-time records.', 'Delete')) return;
            guard(() => A.putHistory(k, null), SEASON_LABEL(k) + ' removed');
          } }, 'Delete ' + SEASON_LABEL(k))))));
  }

  // ---------- Fixtures ----------
  function fixturesTab(panel) {
    const fx = S.gwFixtures(D.pub.fixtures, gwSel);
    const clubSel = (val, label) => h('select', { 'aria-label': label }, CLUB_NAMES.map(c => h('option', { value: c, selected: c === val ? true : null }, c)));
    const rows = fx.map(f => {
      const sy = utcToSydneyFields(f.ko);
      const home = clubSel(f.home, 'Home team'), away = clubSel(f.away, 'Away team');
      const date = h('input', { type: 'date', value: sy.date, 'aria-label': 'Kickoff date (Sydney)' });
      const time = h('input', { type: 'time', value: sy.time, 'aria-label': 'Kickoff time (Sydney)' });
      const gwI = h('select', { 'aria-label': 'Gameweek' }, Array.from({ length: 38 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === f.gw ? true : null }, 'GW ' + (i + 1))));
      const save = () => {
        if (home.value === away.value) { toast('Home and away must be different clubs.', 'err'); return; }
        const [y, mo, d] = date.value.split('-').map(Number); const [hh, mm] = time.value.split(':').map(Number);
        if (!y || isNaN(hh)) { toast('Enter a date and time.', 'err'); return; }
        const o = Object.assign(strip(f), { home: home.value, away: away.value, ko: sydneyToUtc(y, mo, d, hh, mm), gw: +gwI.value });
        guard(async () => { await A.putFixture(f.fid, o); D.pub.fixtures[f.fid] = o; await writeDeadlines([f.gw, o.gw]); }, 'Fixture saved. Deadline updated.');
      };
      return h('div', { class: 'adm-row', 'data-fid': f.fid }, fxTitle(f),
        h('div', { class: 'ctl' },
          h('label', { class: 'field inline' }, 'Home', home), h('label', { class: 'field inline' }, 'Away', away)),
        h('div', { class: 'ctl' },
          h('label', { class: 'field inline' }, 'Date (Sydney)', date), h('label', { class: 'field inline' }, 'Time (Sydney)', time), h('label', { class: 'field inline' }, 'Gameweek', gwI),
          h('button', { class: 'btn btn-go btn-sm', type: 'button', onclick: save }, 'Save fixture')));
    });
    const dl = D.pub.gws[gwSel] && D.pub.gws[gwSel].deadline;
    panel.append(h('h2', {}, 'Fixtures'), h('div', { class: 'toolbar' }, gwPicker(render)),
      h('p', { class: 'src' }, 'Deadline: ' + (dl ? fmtKo(dl) + ' Sydney (first kickoff of the gameweek)' : 'none') + '. Teams can only be picked from the 20 clubs.'),
      h('div', { class: 'adm-list' }, rows));
  }

  // ---------- Players ----------
  function playersTab(panel) {
    const all = Object.keys(D.pub.players).map(pid => Object.assign({ pid }, D.pub.players[pid])).sort((a, b) => (a.order || 99) - (b.order || 99));
    const rows = all.map(p => {
      const name = h('input', { type: 'text', value: p.name, maxlength: 24, 'aria-label': 'Name' });
      const active = h('input', { type: 'checkbox', checked: p.active !== false ? true : null });
      return h('div', { class: 'adm-row', 'data-pid': p.pid },
        h('div', { class: 'ttl' }, p.name, h('span', { class: 'src' }, D.pub.pinSet[p.pid] ? 'PIN set' : 'No PIN yet'), p.active === false ? h('span', { class: 'src' }, 'inactive') : null),
        h('div', { class: 'ctl' }, h('label', { class: 'field inline' }, 'Name', name), h('label', { class: 'check' }, active, 'Active'),
          h('button', { class: 'btn btn-go btn-sm', type: 'button', onclick: () => {
            const n = name.value.trim(); if (!n) { toast('Enter a name.', 'err'); return; }
            guard(() => A.putPlayer(p.pid, { name: n, active: active.checked, order: p.order || all.length }), 'Player saved');
          } }, 'Save'),
          h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
            if (!await confirmBox('Reset ' + p.name + "'s PIN?", 'They will choose a new PIN next time they sign in.', 'Reset PIN')) return;
            guard(() => A.resetPin(p.pid), 'PIN reset for ' + p.name);
          } }, 'Reset PIN'),
          h('button', { class: 'btn btn-danger btn-sm', type: 'button', onclick: async () => {
            if (!await confirmBox('Remove ' + p.name + '?', 'They disappear from the ladder. Their tips stay stored. To hide someone but keep them, untick Active instead.', 'Remove')) return;
            guard(() => A.removePlayer(p.pid), p.name + ' removed');
          } }, 'Remove')));
    });
    const nn = h('input', { type: 'text', id: 'new-player', maxlength: 24, placeholder: 'First name' });
    const add = () => {
      const n = nn.value.trim(); if (!n) { toast('Enter a name.', 'err'); return; }
      let pid = n.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'player';
      const base = pid; let i = 2; while (D.pub.players[pid]) pid = base + '-' + (i++);
      guard(() => A.putPlayer(pid, { name: n, active: true, order: all.length + 1 }), n + ' added');
    };
    panel.append(h('h2', {}, 'Players'), h('div', { class: 'adm-list' }, rows),
      h('div', { class: 'toolbar', style: { marginTop: '14px' } }, h('label', { class: 'field', style: { flex: '1 1 200px' } }, 'Add a player', nn),
        h('button', { class: 'btn btn-go', type: 'button', onclick: add }, 'Add player')),
      h('p', { class: 'src' }, 'A new player chooses their own PIN the first time they sign in. Players who miss a lock-in get the equal-lowest score for that gameweek.'));
  }

  // ---------- Settings ----------
  function settingsTab(panel) {
    const o = h('input', { type: 'password', id: 'cur-admin-pin', inputmode: 'numeric', autocomplete: 'current-password', maxlength: 8 });
    const a = h('input', { type: 'password', id: 'new-admin-pin', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 });
    const b = h('input', { type: 'password', id: 'new-admin-pin2', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 });
    const change = async () => {
      if (a.value !== b.value || !/^[0-9]{4,8}$/.test(a.value)) { toast('New PINs must match and be 4 to 8 digits.', 'err'); return; }
      try { await api.changeAdminPin(o.value.trim(), a.value); o.value = a.value = b.value = ''; toast('Admin PIN changed'); } catch (e) { toast(e.message, 'err'); }
    };
    const empty = !Object.keys(D.pub.fixtures).length;
    panel.append(h('h2', {}, 'Settings'),
      h('div', { class: 'adm-row' }, h('div', { class: 'ttl' }, 'Change admin PIN'),
        h('div', { class: 'ctl' }, h('label', { class: 'field inline' }, 'Current PIN', o), h('label', { class: 'field inline' }, 'New PIN', a), h('label', { class: 'field inline' }, 'Again', b), h('button', { class: 'btn btn-go btn-sm', type: 'button', onclick: change }, 'Change PIN'))),
      h('div', { class: 'adm-row' }, h('div', { class: 'ttl' }, 'Export'), h('p', { class: 'src' }, 'Every fixture, tip, captain and point for the season, as a spreadsheet file.'),
        h('div', { class: 'ctl' }, h('button', { class: 'btn btn-sm', type: 'button', id: 'export-csv', onclick: exportCsv }, 'Download CSV'))),
      empty ? h('div', { class: 'adm-row' }, h('div', { class: 'ttl' }, 'Load season data'), h('p', { class: 'src' }, 'The database has no fixtures yet. Load the 2026/27 fixtures, deadlines, players and the GW1-15 tips from the spreadsheet.'),
        h('div', { class: 'ctl' }, h('button', { class: 'btn btn-go btn-sm', type: 'button', onclick: () => guard(() => A.loadSeasonData(), 'Season data loaded') }, 'Load season data'))) : null,
      h('div', { class: 'adm-row' }, h('div', { class: 'ttl' }, 'Session'), h('div', { class: 'ctl' }, h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => { await api.signOut(); load(); } }, 'Sign out of admin'))));
  }

  function exportCsv() {
    const T = S.seasonTable(D.season); const players = T.players;
    const q = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['GW', 'Match', 'Kickoff (Sydney)', 'Home', 'Away', 'Status', 'Home goals', 'Away goals'];
    players.forEach(p => head.push(p.name + ' tip', p.name + ' captain', p.name + ' points'));
    const lines = [head.map(q).join(',')];
    for (let g = 1; g <= 38; g++) {
      const t = T.perGw[g]; if (!t) continue;
      t.fixtures.forEach(f => {
        const r = [g, f.fid, fmtKo(f.ko), f.home, f.away, f.status, S.resultOf(f) ? f.hs : '', S.resultOf(f) ? f.as : ''];
        players.forEach(p => { const c = t.rows[p.pid].cells[f.fid]; r.push(c.tip ? c.tip.h + '-' + c.tip.a : '', c.cap ? 'C' : '', c.pts === null ? '' : c.pts); });
        lines.push(r.map(q).join(','));
      });
      const tr = [g, 'TOTAL', '', '', '', '', '', ''];
      players.forEach(p => { const r = t.rows[p.pid]; tr.push('', r.missed ? 'missed lock-in' : '', r.total === null ? '' : r.total); });
      lines.push(tr.map(q).join(','));
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'ch-premier-tipping-' + api.sid + '.csv' });
    document.body.append(a); a.click(); a.remove();
    toast('CSV downloaded');
  }

  load();
})();

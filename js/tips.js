// tips.js : the Tips page (sign in, enter scores + captain, autosave draft, lock in).
'use strict';
(function () {
  const { h, $, $$, link, fmtKo, countdown, badge, chrome, toast, confirmBox, errorBox, pill, loadSeason } = OT.ui;
  const S = OT.Scoring; const api = OT.api;
  const app = $('#app');
  const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const lockIcon = () => { const s = h('span', { class: 'lock-ic' }); s.innerHTML = LOCK_SVG; return s.firstChild; };

  let D = null;           // {pub, tips, season}
  let gw = null;          // GW on screen
  let work = null;        // working copy {p:{fid:{h,a}}, cap}
  let saveT = null, saving = false, pendingSave = false;
  let signStep = null;    // {pid} while signing in

  chrome('tips');

  const me = () => { const w = api.who(); return w && w.player && D && D.pub.players[w.player] ? w.player : null; };
  const deadline = g => (D.pub.gws[g] && D.pub.gws[g].deadline) || S.computeDeadline(D.pub.fixtures, g);
  function currentGw() {
    const t = api.now();
    for (let g = 1; g <= 38; g++) { const d = deadline(g); if (d && d > t) return g; }
    return 38;
  }
  const myTips = g => (D.tips[g] && me() && D.tips[g][me()]) || null;
  const isOpen = g => api.now() < deadline(g);
  const editable = g => !!me() && isOpen(g) && !(myTips(g) && myTips(g).locked);

  async function load() {
    try { D = await loadSeason(); }
    catch (e) { errorBox(app, e); return; }
    const q = new URLSearchParams(location.search);
    const want = +q.get('gw');
    gw = want >= 1 && want <= 38 ? want : currentGw();
    resetWork();
    render();
  }
  function resetWork() {
    const ts = myTips(gw);
    work = { p: JSON.parse(JSON.stringify((ts && ts.p) || {})), cap: (ts && ts.cap) || null };
  }

  // ---------- render ----------
  function render() {
    const fx = S.gwFixtures(D.pub.fixtures, gw);
    const dl = deadline(gw);
    const kids = [];
    if (me()) kids.push(signedBar());
    kids.push(hero(dl));
    kids.push(lockedChips());
    if (!me()) { kids.push(signInPanel()); app.replaceChildren(...kids); focusSignIn(); return; }
    kids.push(stateBanner(fx));
    kids.push(h('section', { class: 'fixtures', 'aria-label': 'Fixtures' }, fx.map(f => fixtureCard(f))));
    if (editable(gw)) kids.push(lockBar(fx));
    app.replaceChildren(...kids);
    updateLockBar();
  }

  function signedBar() {
    const w = me();
    return h('div', { class: 'signed-bar' },
      h('span', {}, 'Signed in as ', h('strong', {}, D.pub.players[w].name)),
      h('button', { class: 'linkbtn', type: 'button', onclick: changePin }, 'Change PIN'),
      h('button', { class: 'linkbtn', type: 'button', onclick: async () => { await api.signOut(); render(); } }, 'Sign out'));
  }

  function hero(dl) {
    const open = api.now() < dl;
    const sel = h('select', { id: 'gw-select', 'aria-label': 'Choose gameweek', onchange: e => goGw(+e.target.value) },
      Array.from({ length: 38 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === gw ? true : null }, 'GW ' + (i + 1))));
    return h('section', { class: 'hero' },
      h('div', {},
        h('h1', {}, 'Gameweek ', h('span', { class: 'gwnum' }, String(gw))),
        h('p', { class: 'sub' }, dl ? (open ? 'Locks ' + fmtKo(dl) + ' Sydney' : 'Locked ' + fmtKo(dl) + ' Sydney') : 'No kickoff times yet'),
        dl ? h('span', { class: 'countdown' + (open ? '' : ' closed'), id: 'countdown', 'aria-live': 'off' }, open ? 'Locks in ' + countdown(dl - api.now()) : 'Tips closed') : null),
      h('div', { class: 'gw-switch' },
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Previous gameweek', disabled: gw <= 1 ? true : null, onclick: () => goGw(gw - 1) }, '‹'),
        sel,
        h('button', { class: 'btn', type: 'button', 'aria-label': 'Next gameweek', disabled: gw >= 38 ? true : null, onclick: () => goGw(gw + 1) }, '›')));
  }
  function goGw(g) {
    if (g < 1 || g > 38) return;
    flushSave();
    gw = g; resetWork();
    const q = new URLSearchParams(location.search); q.set('gw', g); history.replaceState(null, '', '?' + q.toString());
    render();
  }

  function lockedChips() {
    const players = S.playerList(D.pub.players);
    const lk = D.pub.locks[gw] || {};
    const tg = D.tips[gw] || {};
    return h('div', {},
      h('p', { class: 'section-label', id: 'chips-l' }, "Who's locked in"),
      h('ul', { class: 'chips', 'aria-labelledby': 'chips-l', id: 'locked-chips' }, players.map(p => {
        const on = !!lk[p.pid] || !!(tg[p.pid] && tg[p.pid].locked);
        const li = h('li', { class: 'chip' + (on ? ' on' : ''), 'data-pid': p.pid }, on ? lockIcon() : null, p.name, h('span', { class: 'sr' }, on ? ' locked in' : ' not locked in yet'));
        return li;
      })));
  }

  // ---------- sign in ----------
  function signInPanel() {
    const players = S.playerList(D.pub.players);
    if (!signStep) {
      return h('section', { class: 'panel', id: 'signin' },
        h('h2', {}, 'Who are you?'),
        h('p', {}, 'Pick your name to enter your tips.'),
        h('div', { class: 'who-grid' }, players.map(p => h('button', { class: 'who-btn', type: 'button', 'data-pid': p.pid, onclick: () => { signStep = { pid: p.pid }; render(); } },
          h('span', { class: 'ini', 'aria-hidden': 'true' }, p.name.slice(0, 1)), p.name))));
    }
    const pid = signStep.pid; const name = D.pub.players[pid].name;
    const first = !D.pub.pinSet[pid];
    const err = h('p', { class: 'form-err', role: 'alert', id: 'pin-err' });
    const pinIn = (id, label) => h('label', { for: id }, label, h('input', { id, type: 'password', inputmode: 'numeric', pattern: '[0-9]*', autocomplete: first ? 'new-password' : 'current-password', minlength: 4, maxlength: 8, required: true }));
    const form = h('form', { class: 'pin-form', id: 'pin-form' },
      first ? pinIn('pin1', 'Choose a 4 to 8 digit PIN') : pinIn('pin1', 'Your PIN'),
      first ? pinIn('pin2', 'Type it again') : null,
      err,
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
        h('button', { class: 'btn btn-go', type: 'submit' }, first ? 'Set PIN and sign in' : 'Sign in'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { signStep = null; render(); } }, 'Not ' + name + '?')));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const p1 = $('#pin1').value.trim(); const p2 = first ? $('#pin2').value.trim() : p1;
      if (!/^[0-9]{4,8}$/.test(p1)) { err.textContent = 'PIN must be 4 to 8 digits.'; return; }
      if (p1 !== p2) { err.textContent = "The two PINs don't match."; return; }
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; err.textContent = '';
      try {
        if (first) await api.choosePin(pid, p1); else await api.signInPlayer(pid, p1);
        signStep = null; toast('Signed in as ' + name);
        D = await loadSeason(); resetWork(); render();
      } catch (ex) {
        btn.disabled = false;
        err.textContent = ex.code === 'wrong-pin' ? 'Wrong PIN. Try again, or ask the admin to reset it.' : ex.message;
        $('#pin1').value = ''; $('#pin1').focus();
      }
    });
    return h('section', { class: 'panel', id: 'signin' },
      h('h2', {}, first ? 'Hi ' + name + ', set your PIN' : 'Hi ' + name),
      first ? h('p', {}, "You'll use this PIN to sign in on any device. Keep it to yourself.") : null,
      form);
  }
  function focusSignIn() { const i = $('#pin1'); if (i) i.focus(); }

  async function changePin() {
    const body = h('div', { class: 'pin-form' },
      h('label', { for: 'np1' }, 'New PIN (4 to 8 digits)', h('input', { id: 'np1', type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 })),
      h('label', { for: 'np2' }, 'Type it again', h('input', { id: 'np2', type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 8 })));
    const ok = await confirmBox('Change your PIN', body, 'Change PIN');
    if (!ok) return;
    const a = body.querySelector('#np1').value.trim(), b = body.querySelector('#np2').value.trim();
    if (!/^[0-9]{4,8}$/.test(a) || a !== b) { toast('PINs must match and be 4 to 8 digits.', 'err'); return; }
    try { await api.changePin(a); toast('PIN changed'); } catch (e) { toast(e.message, 'err'); }
  }

  // ---------- state banner ----------
  function stateBanner(fx) {
    const ts = myTips(gw); const dl = deadline(gw);
    const ban = (cls, title, small) => { const b = h('div', { class: 'state-banner ' + cls, id: 'state-banner', role: 'status' }, lockIcon(), h('div', {}, title, small ? h('small', {}, small) : null)); return b; };
    if (ts && ts.locked) {
      const t = S.gwTotals(fx, D.tips[gw] || {}, S.playerList(D.pub.players), { deadlinePassed: !isOpen(gw) });
      const mine = t.rows[me()];
      const pts = t.hasResults && mine ? ' · ' + mine.total + ' pts so far' : '';
      return ban('', 'Locked in' + pts, (ts.lockedAt ? 'Locked ' + fmtKo(ts.lockedAt) + '. ' : '') + (ts.byAdmin ? 'Edited by the admin. ' : '') + 'Your tips are final.');
    }
    if (!isOpen(gw)) {
      if (!D.tips[gw] && !ts) return ban('info', 'Tips closed', 'This gameweek locked ' + fmtKo(dl) + '.');
      return ban('warn', 'Not locked in', "You didn't lock in before kickoff, so you get the equal-lowest score of the gameweek.");
    }
    return h('div', { class: 'state-banner info', id: 'state-banner' }, h('div', {}, 'Tip every match and pick one captain (double points).', h('small', {}, 'Your tips save as you go. Press Lock in when you are happy: locked tips are final.')));
  }

  // ---------- fixture cards ----------
  function fixtureCard(f) {
    const ed = editable(gw);
    const t = work.p[f.fid] || null;
    const isCap = work.cap === f.fid;
    const started = api.now() >= f.ko;
    const res = S.resultOf(f);
    const card = h('article', { class: 'fx' + (isCap ? ' is-cap' : '') + (ed ? '' : ' readonly'), 'data-fid': f.fid, 'aria-label': f.home + ' v ' + f.away });
    const capBtn = h('button', { class: 'cap-btn', type: 'button', 'aria-pressed': isCap ? 'true' : 'false', disabled: ed ? null : true,
      'aria-label': (isCap ? 'Captain: ' : 'Make captain: ') + f.home + ' v ' + f.away, onclick: () => setCap(f.fid) },
    h('span', { class: 'arm', 'aria-hidden': 'true' }, 'C'), isCap ? 'Captain ×2' : 'Captain');
    const tags = [];
    if (f.status === 'postponed') tags.push(h('span', { class: 'tag' }, 'Postponed'));
    else if (started && !res) tags.push(h('span', { class: 'tag' }, 'Kicked off'));
    card.append(h('div', { class: 'fx-top' }, h('span', { class: 'fx-time' }, (started || !ed) ? lockIcon() : null, ' ', fmtKo(f.ko), tags), capBtn));
    card.append(teamRow(f, 'h', f.home, t ? t.h : null, ed), teamRow(f, 'a', f.away, t ? t.a : null, ed));
    if (res) {
      const tsx = myTips(gw); const counted = tsx && tsx.locked;
      const pts = counted ? S.matchPoints(t, res, isCap) : null;
      card.append(h('div', { class: 'fx-result' }, 'Result ', h('strong', {}, res.h + ' – ' + res.a), counted ? ['· you scored ', pill(pts)] : null));
    }
    return card;
  }
  function teamRow(f, side, team, val, ed) {
    const id = 'in-' + f.fid + '-' + side;
    const input = h('input', { id, type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 2, autocomplete: 'off',
      value: val === null || val === undefined ? '' : String(val), placeholder: '–', readonly: ed ? null : true, 'aria-label': team + ' goals', 'data-side': side });
    if (ed) {
      input.addEventListener('focus', () => input.select());
      input.addEventListener('input', () => {
        const v = input.value.replace(/\D/g, '').slice(0, 2);
        if (v === '') { setScore(f.fid, side, null, false); return; }
        setScore(f.fid, side, Math.min(20, +v), false);
      });
    }
    const btn = (lbl, d, aria) => h('button', { type: 'button', 'aria-label': aria, disabled: ed ? null : true, tabindex: ed ? null : '-1',
      onclick: () => { const cur = work.p[f.fid] ? work.p[f.fid][side] : null; let n = cur === null || cur === undefined ? (d > 0 ? 1 : 0) : cur + d; n = Math.max(0, Math.min(20, n)); setScore(f.fid, side, n, true); } }, lbl);
    const stepper = ed ? h('span', { class: 'stepper' }, btn('−', -1, 'One less goal for ' + team), input, btn('+', 1, 'One more goal for ' + team)) : h('span', { class: 'stepper' }, input);
    return h('div', { class: 'fx-row' }, badge(team), h('label', { class: 'team', for: id }, team), stepper);
  }

  function setScore(fid, side, v, sync) {
    if (v === null) {
      // clearing one side clears the match tip
      delete work.p[fid];
    } else {
      const cur = work.p[fid] || {};
      work.p[fid] = { h: side === 'h' ? v : (cur.h === undefined ? 0 : cur.h), a: side === 'a' ? v : (cur.a === undefined ? 0 : cur.a) };
    }
    // refresh inputs of this card
    const card = $(`.fx[data-fid="${fid}"]`);
    if (card) {
      const t = work.p[fid];
      ['h', 'a'].forEach(s => {
        if (s === side && !sync) return; // the box being typed in keeps what the player typed
        $(`input[data-side="${s}"]`, card).value = t ? String(t[s]) : '';
      });
    }
    updateLockBar(); scheduleSave();
  }
  function setCap(fid) {
    work.cap = work.cap === fid ? null : fid;
    $$('.fx').forEach(c => {
      const on = c.dataset.fid === work.cap; c.classList.toggle('is-cap', on);
      const b = $('.cap-btn', c); b.setAttribute('aria-pressed', on ? 'true' : 'false');
      const f = D.pub.fixtures[c.dataset.fid];
      b.setAttribute('aria-label', (on ? 'Captain: ' : 'Make captain: ') + f.home + ' v ' + f.away);
      b.lastChild.textContent = on ? 'Captain ×2' : 'Captain';
    });
    updateLockBar(); scheduleSave();
  }

  // ---------- lock bar + saving ----------
  function lockBar(fx) {
    return h('div', { class: 'lockbar', id: 'lockbar' },
      h('div', { class: 'prog' }, h('strong', { id: 'prog-n' }, ''), h('span', { id: 'prog-cap' }, ''), h('span', { class: 'save-state', id: 'save-state', 'aria-live': 'polite' }, '')),
      h('button', { class: 'btn btn-go', type: 'button', id: 'lock-btn', onclick: () => lockIn(fx) }, lockIcon(), 'Lock in my tips'));
  }
  function counts() {
    const fx = S.gwFixtures(D.pub.fixtures, gw);
    const n = fx.filter(f => work.p[f.fid]).length;
    return { n, total: fx.length, cap: !!(work.cap && fx.some(f => f.fid === work.cap)) };
  }
  function updateLockBar() {
    const b = $('#lock-btn'); if (!b) return;
    const c = counts();
    $('#prog-n').textContent = c.n + '/' + c.total + ' scores';
    $('#prog-cap').textContent = c.cap ? ' · captain picked' : ' · no captain yet';
    b.disabled = !(c.n === c.total && c.cap);
  }
  function cleaned() {
    const fxIds = S.gwFixtures(D.pub.fixtures, gw).map(f => f.fid);
    const p = {}; fxIds.forEach(fid => { if (work.p[fid]) p[fid] = { h: work.p[fid].h, a: work.p[fid].a }; });
    return { p, cap: work.cap && p[work.cap] ? work.cap : null };
  }
  function scheduleSave() {
    const st = $('#save-state'); if (st) st.textContent = 'Saving…';
    clearTimeout(saveT); saveT = setTimeout(doSave, 700);
  }
  function flushSave() { if (saveT) { clearTimeout(saveT); saveT = null; doSave(); } }
  async function doSave() {
    saveT = null;
    if (saving) { pendingSave = true; return; }
    const c = cleaned(); const g = gw;
    if (!Object.keys(c.p).length) { const st = $('#save-state'); if (st) st.textContent = ''; return; }
    saving = true;
    try {
      await api.saveDraft(g, c);
      D.tips[g] = D.tips[g] || {}; D.tips[g][me()] = Object.assign({}, c, { locked: false });
      const st = $('#save-state'); if (st && g === gw) st.textContent = 'Saved';
    } catch (e) {
      const st = $('#save-state'); if (st) st.textContent = 'Not saved';
      toast(e.message, 'err');
    } finally {
      saving = false;
      if (pendingSave) { pendingSave = false; doSave(); }
    }
  }
  async function lockIn(fx) {
    const c = cleaned();
    if (Object.keys(c.p).length !== fx.length || !c.cap) return;
    const capF = D.pub.fixtures[c.cap];
    const ok = await confirmBox('Lock in your Gameweek ' + gw + ' tips?',
      h('div', {}, h('p', {}, 'Captain: ' + capF.home + ' v ' + capF.away + ' (double points).'), h('p', {}, "Once locked, you can't change your tips. Ask the admin if you make a mistake.")),
      'Lock in', 'Keep editing');
    if (!ok) return;
    clearTimeout(saveT); saveT = null; pendingSave = false;
    const b = $('#lock-btn'); if (b) b.disabled = true;
    while (saving) await new Promise(r => setTimeout(r, 50)); // let an in-flight draft save land first
    try {
      await api.lockIn(gw, c);
      toast('Locked in. Good luck!');
      D = await loadSeason(); resetWork(); render();
    } catch (e) { toast(e.message, 'err'); if (b) b.disabled = false; }
  }

  // countdown tick
  setInterval(() => {
    const el = $('#countdown'); if (!el || !D) return;
    const dl = deadline(gw); const left = dl - api.now();
    if (left <= 0 && !el.classList.contains('closed')) { flushSave(); load(); return; }
    el.textContent = 'Locks in ' + countdown(left);
  }, 30000);
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });

  load();
})();

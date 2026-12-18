// api.js : backend for Office Premier League Tipping.
// Two low-level stores with the same interface {get, put, patch, del, uid, now}:
//   - Firebase Realtime Database over REST + anonymous auth (no SDK), when window.OT_FIREBASE_CONFIG is set
//   - Mock (localStorage), when ?mock=1 or there is no config. The mock mirrors database.rules.json closely
//     so wrong PINs, deadlines and locks behave like the real thing. ?now=<ISO> simulates the clock, ?reset=1 reseeds.
// The high-level API (sign in, tips, admin) is shared by both, so tests in mock mode exercise the same code paths.
'use strict';
(function () {
  const OT = (window.OT = window.OT || {});
  const qs = new URLSearchParams(location.search);
  const cfg = window.OT_FIREBASE_CONFIG || null;
  const hasCfg = !!(cfg && cfg.apiKey && cfg.databaseURL);
  const MOCK = qs.get('mock') === '1' || !hasCfg;
  const LS_AUTH = 'ot_auth';        // Firebase refresh token etc. (no PINs)
  const LS_WHO = 'ot_who';          // {player:pid} or {admin:true} - who is signed in on this device
  const DEFAULT_SID = '2026-27';

  class ApiError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
  const SV = { '.sv': 'timestamp' };

  // ---------- clock ----------
  const pageLoad = Date.now();
  const nowParam = qs.get('now') ? Date.parse(qs.get('now')) : NaN;
  const now = () => (MOCK && !isNaN(nowParam) ? nowParam + (Date.now() - pageLoad) : Date.now());

  // ---------- Firebase REST store ----------
  function firebaseStore() {
    let auth = null; // {idToken, refreshToken, uid, exp}
    try { auth = JSON.parse(localStorage.getItem(LS_AUTH) || 'null'); } catch (e) { auth = null; }
    const db = () => cfg.databaseURL.replace(/\/$/, '');
    async function j(url, opt) {
      let r;
      try { r = await fetch(url, opt); } catch (e) { throw new ApiError('network', 'No connection. Check your internet and try again.'); }
      if (r.status === 401 || r.status === 403) throw new ApiError('denied', 'Permission denied');
      if (!r.ok) throw new ApiError('http', 'Server error ' + r.status);
      return r.status === 204 ? null : r.json();
    }
    async function token() {
      if (auth && auth.exp > Date.now() + 60000) return auth.idToken;
      const k = encodeURIComponent(cfg.apiKey); let d;
      if (auth && auth.refreshToken) {
        try {
          d = await j('https://securetoken.googleapis.com/v1/token?key=' + k, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(auth.refreshToken) });
          auth = { idToken: d.id_token, refreshToken: d.refresh_token, uid: d.user_id, exp: Date.now() + (+d.expires_in) * 1000 };
        } catch (e) { auth = null; }
      }
      if (!auth || auth.exp <= Date.now()) {
        d = await j('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + k, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
        auth = { idToken: d.idToken, refreshToken: d.refreshToken, uid: d.localId, exp: Date.now() + (+d.expiresIn) * 1000 };
        // a new anonymous user has no session: whoever was signed in on this device must sign in again
        try { localStorage.removeItem(LS_WHO); } catch (e) {}
      }
      try { localStorage.setItem(LS_AUTH, JSON.stringify(auth)); } catch (e) {}
      return auth.idToken;
    }
    async function url(path, authed) {
      return db() + '/' + path + '.json' + (authed === false ? '' : '?auth=' + encodeURIComponent(await token()));
    }
    const body = v => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
    return {
      kind: 'firebase',
      // public reads don't need a token, but sending one is harmless; use it so per-user rules apply
      get: async (path, opt) => j(await url(path, opt && opt.public ? false : true)),
      put: async (path, v) => j(await url(path), Object.assign({ method: 'PUT' }, body(v))),
      patch: async (path, v) => j(await url(path), Object.assign({ method: 'PATCH' }, body(v))),
      del: async path => j(await url(path), { method: 'DELETE' }),
      uid: async () => { await token(); return auth.uid; },
      forget: () => { auth = null; try { localStorage.removeItem(LS_AUTH); } catch (e) {} }
    };
  }

  // ---------- Mock store (localStorage), mirrors database.rules.json ----------
  function mockStore() {
    const KEY = 'ot_mock_db_v1';
    let tree = null;
    const load = () => { if (!tree) { try { tree = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { tree = null; } } return tree; };
    const save = () => localStorage.setItem(KEY, JSON.stringify(tree));
    let uid = localStorage.getItem('ot_mock_uid');
    if (!uid) { uid = 'mock-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('ot_mock_uid', uid); }
    const segs = p => p.split('/').filter(Boolean);
    const at = (t, ss) => ss.reduce((o, s) => (o && typeof o === 'object' ? o[s] : undefined), t);
    const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
    const resolveSv = v => {
      if (v && typeof v === 'object') {
        if (v['.sv'] === 'timestamp') return now();
        const o = Array.isArray(v) ? [] : {};
        for (const k in v) { const r = resolveSv(v[k]); if (r !== null && r !== undefined) o[k] = r; }
        return Object.keys(o).length ? o : null;
      }
      return v;
    };
    function setAt(ss, v) {
      if (!ss.length) { tree = v || {}; return; }
      let o = tree;
      for (let i = 0; i < ss.length - 1; i++) { if (!o[ss[i]] || typeof o[ss[i]] !== 'object') o[ss[i]] = {}; o = o[ss[i]]; }
      if (v === null || v === undefined) delete o[ss[ss.length - 1]]; else o[ss[ss.length - 1]] = v;
    }
    // rule helpers
    const sess = () => at(load(), ['sessions', uid]) || {};
    const isAdmin = () => sess().admin === true && sess().pin === load().adminPin;
    const isPlayer = pid => sess().player === pid && sess().pin === at(load(), ['pins', pid]);
    const deadline = (sid, gw) => at(load(), ['seasons', sid, 'gws', gw, 'deadline']);
    function canRead(ss) {
      const [a, sid, b, gw, pid] = ss;
      if (['players', 'pinSet', 'config', 'champions', 'history'].includes(a)) return true;
      if (a === 'sessions') return ss[1] === uid;
      if (a === 'seasons' && ['meta', 'gws', 'fixtures', 'locks'].includes(b)) return true;
      if (a === 'seasons' && b === 'tips') {
        if (isAdmin()) return true;
        if (gw && deadline(sid, gw) !== undefined && now() >= deadline(sid, gw)) return true;
        if (gw && pid && isPlayer(pid)) return true;
        return false;
      }
      return false; // pins, adminPin, root
    }
    function canWrite(ss, nv) {
      const [a, x, b, gw, pid] = ss;
      const old = at(load(), ss);
      if (a === 'sessions') {
        if (x !== uid) return false;
        if (nv === null) return true;
        if (nv.player !== undefined) return nv.pin === at(load(), ['pins', nv.player]) && nv.admin === undefined;
        if (nv.admin === true) return load().adminPin !== undefined && nv.pin === load().adminPin;
        return false;
      }
      if (a === 'pinSet') return isAdmin() || (old === undefined && nv === true && at(load(), ['pins', x]) === undefined && at(load(), ['players', x]) !== undefined);
      if (a === 'pins') {
        if (nv !== null && !/^[0-9]{4,8}$/.test(String(nv))) return false;
        return isAdmin() || (old === undefined && at(load(), ['players', x]) !== undefined) || (old !== undefined && sess().player === x && sess().pin === old);
      }
      if (a === 'adminPin') return /^[0-9]{4,8}$/.test(String(nv)) && (old === undefined || (sess().admin === true && sess().pin === old));
      if (a === 'players' || a === 'config' || a === 'champions' || a === 'history') return isAdmin();
      if (a === 'seasons') {
        const sid = x;
        if (b === 'locks' && gw && pid) {
          if (isAdmin()) return true;
          return isPlayer(pid) && now() < deadline(sid, gw) && old === undefined && at(load(), ['seasons', sid, 'tips', gw, pid, 'locked']) === true;
        }
        if (b === 'tips' && gw && pid && !isAdmin()) {
          if (!(isPlayer(pid) && now() < deadline(sid, gw) && !(old && old.locked === true) && nv && nv.byAdmin !== true && nv.imported !== true)) return false;
          if (!nv.p || !Object.keys(nv.p).length) return false;
          if (nv.cap !== undefined && !nv.p[nv.cap]) return false;
          for (const f in nv.p) { const t = nv.p[f]; if (!(t && Number.isInteger(t.h) && Number.isInteger(t.a) && t.h >= 0 && t.h <= 20 && t.a >= 0 && t.a <= 20)) return false; }
          // captain rule (mirrors database.rules.json): on lock, the captain must back a stored qualifying team to win
          const capTeams = at(load(), ['seasons', sid, 'gws', gw, 'cap', 'teams']);
          if (nv.locked === true && capTeams) {
            if (!nv.cap) return false;
            const f = at(load(), ['seasons', sid, 'fixtures', nv.cap]); const t = nv.p[nv.cap];
            if (!f || !t) return false;
            if (!((capTeams[f.home] && t.h > t.a) || (capTeams[f.away] && t.a > t.h))) return false;
          }
          return true;
        }
        return isAdmin();
      }
      return false;
    }
    function deny() { throw new ApiError('denied', 'Permission denied'); }
    async function tick() { await new Promise(r => setTimeout(r, 15)); }
    return {
      kind: 'mock',
      seeded: () => !!load(),
      reset: () => { tree = null; localStorage.removeItem(KEY); },
      seed: t => { tree = t; save(); },
      get: async path => { await tick(); load(); const ss = segs(path); if (!canRead(ss)) deny(); return clone(at(tree, ss)); },
      put: async (path, v) => { await tick(); load(); const ss = segs(path); const nv = resolveSv(clone(v)); if (!canWrite(ss, nv)) deny(); setAt(ss, nv); save(); return nv; },
      patch: async (path, v) => {
        await tick(); load(); const ss = segs(path);
        const cur = clone(at(tree, ss)) || {}; const nv = resolveSv(clone(v)) || {};
        // a PATCH may name nested paths "a/b"
        const merged = cur; for (const k in v) { const ks = k.split('/'); let o = merged; for (let i = 0; i < ks.length - 1; i++) { o[ks[i]] = o[ks[i]] || {}; o = o[ks[i]]; } if (nv[k] === undefined || nv[k] === null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = nv[k]; }
        if (!canWrite(ss, merged)) deny(); setAt(ss, merged); save(); return nv;
      },
      del: async path => { await tick(); load(); const ss = segs(path); if (!canWrite(ss, null)) deny(); setAt(ss, null); save(); return null; },
      uid: async () => uid,
      forget: () => {}
    };
  }

  const store = MOCK ? mockStore() : firebaseStore();
  if (MOCK && qs.get('reset') === '1') { store.reset(); localStorage.removeItem(LS_WHO); }

  // ---------- seed data (mock first run, and admin "Load season data") ----------
  const PLAYERS_SEED = ['Ethan', 'Ben', 'Luke', 'Nick', 'Joe', 'Brody'];
  // Known past champions (Ethan won 2025/26). Stored in the database under champions/<season>.
  const CHAMPIONS_SEED = { '2025-26': { pid: 'ethan', name: 'Ethan' } };
  // Captain rule: from GW16 2026/27, top half first, then alternating. A season's meta.capRule overrides this;
  // new seasons default to starting at GW2 (there is no table before GW1).
  const DEFAULT_CAP_RULE = { from: 16, first: 'top' };
  const capRuleFor = (sid, meta) => (meta && meta.capRule && typeof meta.capRule.from === 'number') ? meta.capRule : (sid === '2026-27' ? DEFAULT_CAP_RULE : { from: 2, first: 'top' });
  async function seedData() {
    const base = new URL('data/', location.href.replace(/[^/]*$/, ''));
    const [fixtures, tips] = await Promise.all([
      fetch(new URL('fixtures_2026-27.json', base)).then(r => r.json()),
      fetch(new URL('imported_tips_gw1-15.json', base)).then(r => r.json())
    ]);
    const S = OT.Scoring; const gws = {};
    for (let gw = 1; gw <= 38; gw++) { const d = S.computeDeadline(fixtures, gw); if (d !== null) gws[gw] = { deadline: d }; }
    const players = {}; PLAYERS_SEED.forEach((n, i) => { players[n.toLowerCase()] = { name: n, active: true, order: i + 1 }; });
    return { players, config: { currentSeason: DEFAULT_SID }, champions: CHAMPIONS_SEED, season: { meta: { name: '2026/27', start: '2026-08-21', capRule: DEFAULT_CAP_RULE }, gws, fixtures, tips } };
  }
  let seeding = null;
  async function ensureMockSeed() {
    if (!MOCK || store.seeded()) return;
    if (!seeding) seeding = seedData().then(d => store.seed({ players: d.players, config: d.config, champions: d.champions, seasons: { [DEFAULT_SID]: d.season } }));
    return seeding;
  }

  // ---------- who is signed in on this device ----------
  const who = () => { try { return JSON.parse(localStorage.getItem(LS_WHO) || 'null'); } catch (e) { return null; } };
  const setWho = w => { if (w) localStorage.setItem(LS_WHO, JSON.stringify(w)); else localStorage.removeItem(LS_WHO); };

  let sid = DEFAULT_SID;
  const sp = p => 'seasons/' + sid + '/' + p;

  async function writeSession(obj) {
    const u = await store.uid();
    try { await store.put('sessions/' + u, Object.assign({}, obj, { at: SV })); }
    catch (e) { if (e.code === 'denied') throw new ApiError('wrong-pin', 'Wrong PIN'); throw e; }
  }

  const api = {
    mode: MOCK ? 'mock' : 'firebase',
    ApiError, now,
    get sid() { return sid; },
    who,

    // Everything public, in parallel. Returns {players, pinSet, meta, gws, fixtures, locks}
    async loadPublic() {
      await ensureMockSeed();
      const config = await store.get('config', { public: true }).catch(() => null);
      if (config && config.currentSeason) sid = config.currentSeason;
      const [players, pinSet, meta, gws, fixtures, locks, champions, history] = await Promise.all([
        store.get('players', { public: true }), store.get('pinSet', { public: true }),
        store.get(sp('meta'), { public: true }), store.get(sp('gws'), { public: true }),
        store.get(sp('fixtures'), { public: true }), store.get(sp('locks'), { public: true }),
        store.get('champions', { public: true }).catch(() => null), store.get('history', { public: true }).catch(() => null)
      ]);
      const g = {}; // RTDB may return numeric keys as an array
      if (Array.isArray(gws)) gws.forEach((v, i) => { if (v) g[i] = v; }); else Object.assign(g, gws || {});
      const lk = {}; if (Array.isArray(locks)) locks.forEach((v, i) => { if (v) lk[i] = v; }); else Object.assign(lk, locks || {});
      return { players: players || {}, pinSet: pinSet || {}, meta: meta || {}, gws: g, fixtures: fixtures || {}, locks: lk,
        champions: champions || {}, history: history || {}, capRule: capRuleFor(sid, meta) };
    },

    // Tips this device may read: every GW past its deadline (whole node), plus own tips for open GWs.
    // Admin reads the whole tips node. Returns {gw:{pid:tipset}}
    async loadTips(pub) {
      const w = who(); const out = {};
      if (w && w.admin) {
        try {
          const all = await store.get(sp('tips'));
          if (Array.isArray(all)) all.forEach((v, i) => { if (v) out[i] = v; }); else Object.assign(out, all || {});
          return out;
        } catch (e) { if (e.code === 'denied') { setWho(null); } else throw e; }
      }
      const t = now(); const jobs = [];
      Object.keys(pub.gws).forEach(gw => {
        const dl = pub.gws[gw] && pub.gws[gw].deadline;
        if (dl && t >= dl) jobs.push(store.get(sp('tips/' + gw)).then(v => { if (v) out[gw] = v; }).catch(() => {}));
        else if (w && w.player) jobs.push(store.get(sp('tips/' + gw + '/' + w.player)).then(v => { if (v) out[gw] = { [w.player]: v }; }).catch(e => { if (e.code === 'denied') w.stale = true; }));
      });
      await Promise.all(jobs);
      if (w && w.stale) setWho(null); // session no longer valid (PIN changed/reset elsewhere)
      return out;
    },

    // ----- players: sign in -----
    async signInPlayer(pid, pin) { await writeSession({ player: pid, pin: String(pin) }); setWho({ player: pid }); },
    // First time: PUT pinSet/<pid>=true, then PUT pins/<pid>, then the session.
    async choosePin(pid, pin) {
      if (!/^[0-9]{4,8}$/.test(String(pin))) throw new ApiError('bad-pin', 'PIN must be 4 to 8 digits');
      try { await store.put('pinSet/' + pid, true); } catch (e) { if (e.code !== 'denied') throw e; }
      try { await store.put('pins/' + pid, String(pin)); }
      catch (e) { if (e.code === 'denied') throw new ApiError('pin-exists', 'This player already has a PIN. Sign in with it, or ask the admin to reset it.'); throw e; }
      await api.signInPlayer(pid, pin);
    },
    async changePin(newPin) {
      const w = who(); if (!w || !w.player) throw new ApiError('signed-out', 'Sign in first');
      if (!/^[0-9]{4,8}$/.test(String(newPin))) throw new ApiError('bad-pin', 'PIN must be 4 to 8 digits');
      await store.put('pins/' + w.player, String(newPin));
      await writeSession({ player: w.player, pin: String(newPin) });
    },
    async signInAdmin(pin) { await writeSession({ admin: true, pin: String(pin) }); setWho({ admin: true }); },
    // First-time only: works while no admin PIN exists (rules refuse to overwrite one).
    async setupAdminPin(pin) {
      if (!/^[0-9]{4,8}$/.test(String(pin))) throw new ApiError('bad-pin', 'PIN must be 4 to 8 digits');
      try { await store.put('adminPin', String(pin)); }
      catch (e) { if (e.code === 'denied') throw new ApiError('admin-exists', 'An admin PIN is already set. Sign in with it.'); throw e; }
      await api.signInAdmin(pin);
    },
    // Change: proves the current PIN (admin session with it), then rules allow overwriting adminPin.
    async changeAdminPin(oldPin, newPin) {
      if (!/^[0-9]{4,8}$/.test(String(newPin))) throw new ApiError('bad-pin', 'New PIN must be 4 to 8 digits');
      try { await api.signInAdmin(String(oldPin)); }
      catch (e) { if (e.code === 'wrong-pin') throw new ApiError('wrong-pin', 'The current admin PIN is wrong.'); throw e; }
      try { await store.put('adminPin', String(newPin)); }
      catch (e) { if (e.code === 'denied') throw new ApiError('denied', 'Could not change the PIN. Check the current PIN and try again.'); throw e; }
      await writeSession({ admin: true, pin: String(newPin) });
      setWho({ admin: true });
    },
    async signOut() {
      try { const u = await store.uid(); await store.del('sessions/' + u); } catch (e) {}
      setWho(null);
    },

    // ----- player tips -----
    // tipset {p:{fid:{h,a}}, cap?}. Draft save (not locked).
    async saveDraft(gw, tipset) {
      const w = who(); if (!w || !w.player) throw new ApiError('signed-out', 'Sign in first');
      const body = { p: tipset.p, locked: false, savedAt: SV };
      if (tipset.cap && tipset.p[tipset.cap]) body.cap = tipset.cap;
      try { await store.put(sp('tips/' + gw + '/' + w.player), body); }
      catch (e) { if (e.code === 'denied') throw new ApiError('denied', 'Could not save: the deadline may have passed or your tips are already locked.'); throw e; }
    },
    // Lock in: PUT tips with locked:true, then PUT locks/<gw>/<pid> (public "who's locked in").
    async lockIn(gw, tipset) {
      const w = who(); if (!w || !w.player) throw new ApiError('signed-out', 'Sign in first');
      const body = { p: tipset.p, cap: tipset.cap, locked: true, lockedAt: SV, savedAt: SV };
      try { await store.put(sp('tips/' + gw + '/' + w.player), body); }
      catch (e) { if (e.code === 'denied') throw new ApiError('denied', "Could not lock in: the deadline has passed, your tips are already locked, or your captain doesn't meet this week's captain rule. Refresh the page and check your captain."); throw e; }
      try { await store.put(sp('locks/' + gw + '/' + w.player), SV); } catch (e) { /* tips are locked regardless */ }
    },

    // ----- admin -----
    admin: {
      putFixture: (fid, f) => store.put(sp('fixtures/' + fid), f),
      putDeadline: (gw, ms) => (ms === null ? store.del(sp('gws/' + gw)) : store.put(sp('gws/' + gw), { deadline: ms })),
      putTips: (gw, pid, ts) => (ts ? store.put(sp('tips/' + gw + '/' + pid), ts) : store.del(sp('tips/' + gw + '/' + pid))),
      putLock: (gw, pid, ms) => (ms ? store.put(sp('locks/' + gw + '/' + pid), ms) : store.del(sp('locks/' + gw + '/' + pid))),
      putPlayer: (pid, p) => store.put('players/' + pid, p),
      putCap: (gw, cap) => (cap ? store.put(sp('gws/' + gw + '/cap'), cap) : store.del(sp('gws/' + gw + '/cap'))),
      putChampion: (season, c) => (c ? store.put('champions/' + season, c) : store.del('champions/' + season)),
      putHistory: (season, hdat) => (hdat ? store.put('history/' + season, hdat) : store.del('history/' + season)),
      removePlayer: async pid => { await store.del('players/' + pid); await store.del('pins/' + pid); await store.del('pinSet/' + pid); },
      resetPin: async pid => { await store.del('pins/' + pid); await store.del('pinSet/' + pid); },
      // One-time load of the season (fixtures, deadlines, imported GW1-15 tips, players) - only fills what is missing.
      async loadSeasonData() {
        const d = await seedData();
        const have = await api.loadPublic();
        if (!Object.keys(have.players).length) await store.put('players', d.players);
        if (!Object.keys(have.champions || {}).length) await store.put('champions', d.champions);
        await store.put('config', d.config);
        if (!have.meta || !have.meta.name) await store.put(sp('meta'), d.season.meta);
        if (!Object.keys(have.fixtures).length) await store.put(sp('fixtures'), d.season.fixtures);
        if (!Object.keys(have.gws).length) await store.put(sp('gws'), d.season.gws);
        const tips = await store.get(sp('tips'));
        if (!tips) await store.put(sp('tips'), d.season.tips);
      }
    }
  };
  OT.api = api;
})();

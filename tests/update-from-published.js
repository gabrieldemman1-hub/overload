#!/usr/bin/env node
/* What the owner's phone does next: a phone on the published release, with real data, gets this tree.
 *
 *   node tests/update-from-published.js [--port=9270] [--only=overload|fuel|cloud|more]   (or --only=1, 2, 3, 4)
 *
 * The tree's release R is read from the tree (VERSION in overload.js; fuel/fuel.js says the same). The published
 * release P is the last one below R: lib.latestPublishedBefore(R), from lib.COMMITS and the tip of the local
 * origin/main (read from git, never fetched). P is taken from git (lib.gitTree) into a temporary folder. The first
 * line printed says which release goes to which, e.g. "3.0 (git 699a1a3) -> 3.1". With no published release below
 * R the run says so and fails.
 *
 * Steps 1 and 2 use real service workers in a sealed Chromium (tests/lib.js), against lib.startSite: the folder
 * served under /overload/ as GitHub Pages does, switched from P to the tree at the same address. Each versioned
 * file of both gets a marker at its end (lib.markRelease), so a check can tell which release's copy ran. Both
 * apps share one storage here (a browser tab, not two Home Screen apps), so the other app's cache is there to
 * be kept.
 *   1 overload  P's Overload with the main v2.8 fixture as P left it (P started on it), its worker installed and in
 *               control. Then the tree is published:
 *               open)    the app is open and comes back to the front: P's page looks for an update, says
 *                        "Updating…" and reloads once into R (Fuel installed beside it);
 *               closed)  the app is opened from the Home Screen: P's worker hands out R's page (a newer release's
 *                        page is shown, not stored), R's worker takes over; the page reloads at most once;
 *               mid-workout) with the workout of v28-state-active in progress the page does not reload, the top
 *                        bar offers "Update ready"; a set ticked meanwhile is kept; the tap reloads into R and the
 *                        workout resumes with the same sets ticked.
 *               Checked: P runs whole before (every set-up), R runs (Settings, every ?v= the page holds and loaded,
 *               the marker of every file), every stored key byte for byte, the automatic copies, Today and History
 *               as before, P's training cache gone and R's there, Fuel's cache entry for entry and byte for byte, R
 *               with no signal, Fuel (still P) with no signal next to it, each worker install the step needs seen to
 *               finish and none twice, no page error and no console error.
 *               R's worker takes over only once P's worker has no event open: skipWaiting does not cut those short,
 *               and P's worker keeps an event open until the file it fetches from the network is stored. Under a
 *               heavy load that can take long (a phone with a weak signal waits the same way). So the steps wait
 *               for R's worker by the states the browser reports for it, not for a set time, up to a hard limit
 *               (80 s); a takeover that stops on the way still fails, and the line says where it stood.
 *               Chromium hands over by stopping P's worker. When a request of the page reaches P's worker while it
 *               stops (the page has just loaded and asks for its files), Chromium starts it again and drops the
 *               hand-over; it tries again only when P's worker next stops. On a phone that comes by itself: Chrome
 *               stops a worker that has been idle for 30 s. Here it never comes: the test browser keeps every
 *               worker DevTools is attached to running (Playwright attaches to all of them), so R's worker would
 *               wait for Chromium's 5 minute limit. Only when the browser was seen to stop P's worker after R's
 *               install and start it again, and R's worker still waits 30 s after its install, does the step ask
 *               Chromium once more to hand over (DevTools' skipWaiting, which R's worker asked for itself at the
 *               end of its install). Chromium still waits for any event P's worker has open, as at an install; a
 *               worker that never asked to skip waiting is never stopped to hand over, so it is never asked again.
 *               The line says when this was needed; a takeover that does not follow still fails.
 *               The closed steps publish the tree only once no request has reached the site for 2.5 s after their
 *               set-up closed every page. The browser's own update check for the set-up's page (about 1.5 s after
 *               that page's last request) has then come and gone, as it has on a phone long before the next start.
 *               Without that wait it came just as the app was opened again (in about 1 run of 4 it found R's
 *               worker in the first 50 ms), and that is when Chromium drops its hand-over.
 *   2 fuel      P's Fuel with a food log of 110 days, yesterday and today among them, its worker installed, and
 *               Overload's beside it. The tree arrives the same two ways (open, back to the front; closed, opened
 *               from the Home Screen). Checked: P runs whole before, R runs, the food log and every stored key
 *               byte for byte, the automatic copies, Today shows today's entries, › goes to Tomorrow, a food
 *               logged there is stored under tomorrow's date and the rest of the food log stays as it was, the
 *               food is still there after a cold start with no signal, P's Fuel cache gone and R's there,
 *               Overload's cache untouched and Overload (still P) starts with no signal, no errors.
 *   3 cloud     One account (tests/fake-firebase), two phones that each have their own storage: A on P's Fuel,
 *               B on the tree's. Both orders: B logs a food onto tomorrow and copies a meal to tomorrow, then A
 *               logs on today; and A logs on today first, then B writes tomorrow. Checked: the account holds
 *               tomorrow's day as B wrote it; A takes it in and writes nothing for it (also after a cold start of
 *               P); B gets A's entry and keeps its own; A put away in the evening and opened the next morning
 *               shows B's entries under Today, and what A logs there reaches B's Tomorrow; nothing is lost on
 *               either phone or in the account: every day as A had it, with only the new entries added, and the
 *               settings, targets, saved foods and meals, deletion records and weigh-in as A had them (only when a
 *               saved food was last used may change: copying a meal to tomorrow sets it).
 *   4 more      Where P and the tree could still disagree about the food log:
 *               - a phone signed in on P takes the tree: its sync note (fuel.sync.v1) and the account are taken
 *                 as they are; nothing is sent again, nothing deleted, the stored log and the note byte for byte;
 *               - the hand-over text (Copy my food log, Paste from Overload) across releases: Overload P and
 *                 Overload R hand over the same log, and Fuel P bringing in R's text ends as Fuel R bringing in
 *                 P's, with the log Overload had (the two apps update on their own on a phone);
 *               (and, inside steps 1 and 2: every stored key and the automatic copies of P read by the tree;
 *               the other app, still on P, with no signal next to the one on R.)
 *               Looked at, P against the tree: fuel/fuel.js (storage keys fuel.state.v1, fuel.sync.v1,
 *               fuel.backup, fuel.theme; todayKey and the day format; normalize; the import rules),
 *               fuel/sync.js (meta/fuel, fuelDays/{date}, the note, the merge), fuel/backup.js (its database),
 *               fuel/food.js (what changed: tomorrow), both workers (cache names, what activate deletes),
 *               overload.js (its keys, the hand-over text), sync.js and backup.js (keys and copies).
 *
 * Ports: --port (the site) and the next one (the address step 3's phones are answered at inside the browser;
 * nothing listens there). Prints one PASS or FAIL line per check; exit code 1 when a check failed. No server or
 * browser is left running.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const T = require('./train-common');
const F = require('./fuel-common');
const { createCloud } = require('./fake-firebase/route');

const args = T.args();
const PORT = Number(args.port) || 9270;
const STEPS = { 1: 'overload', 2: 'fuel', 3: 'cloud', 4: 'more' };
const ONLY = args.only ? STEPS[args.only] || String(args.only) : '';
if (ONLY && !Object.values(STEPS).includes(ONLY)) { console.error('--only takes ' + Object.values(STEPS).join(', ') + ' (or 1 to 4)'); process.exit(2); }
const want = (k) => !ONLY || ONLY === k;
const run = T.runner('update-from-published');
const { need, same } = run;
const sleep = lib.sleep;
// A call that gives up after ms: a page caught between two documents never answers, and nothing may wait for ever.
const within = (p, ms, what) => { let t; return Promise.race([p, new Promise((ok, no) => { t = setTimeout(() => no(new Error((what || 'it') + ' did not answer within ' + Math.round(ms / 1000) + ' s')), ms); })]).finally(() => clearTimeout(t)); };
// run.step with a time limit of two minutes per check.
const check = (label, title, fn) => run.step(label, title, () => within(Promise.resolve().then(fn), 120000, 'the check'));

const fx = lib.loadFixture('v28-state');
const NOW = fx.meta.now, TZ = fx.meta.tz, TODAY = fx.meta.today;
const YESTERDAY = lib.dayKey(NOW - 864e5, TZ), TOMORROW = lib.dayKey(NOW + 864e5, TZ);
const FUEL_KEY = F.KEY;

// ---------------------------------------------------------------------------
// The two releases
// ---------------------------------------------------------------------------
const R = T.release().version;                       // the tree's (both apps say the same, or this throws)
const PUB = lib.latestPublishedBefore(R);            // { v, commit } or null

// The files a page asks for, per load (the page's clock is a stand-in, so its own performance entries are empty):
// page.loaded is reset by every navigation of the page and lists every address the document asked for after it.
function recordLoads(page) {
  page.loaded = [];
  page.on('request', (r) => {
    try { if (r.frame() !== page.mainFrame()) return; } catch (e) { return; }
    if (r.isNavigationRequest()) { page.loaded = []; return; }
    page.loaded.push(r.url());
  });
  return page;
}
const vOf = (u) => (/[?&]v=([^&#]+)/.exec(u || '') || [])[1];
// What runs in a page: the ?v= of every script and stylesheet it holds and of every file it loaded, which release's
// copy of each marked script and stylesheet ran, the "looks plain" line, the worker in control.
async function facts(page, cssKeys) {
  const f = await page.evaluate((keys) => {
    const cs = getComputedStyle(document.documentElement), css = {};
    keys.forEach((k) => { css[k] = (cs.getPropertyValue('--rel-' + k) || '').replace(/"/g, '').trim(); });
    const v = (u) => (/[?&]v=([^&#]+)/.exec(u || '') || [])[1];
    const tags = [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')].map((e) => e.getAttribute('src') || e.getAttribute('href'));
    return {
      started: !!window.__overload, food: !!window.__overloadFood,
      tags, versions: [...new Set(tags.map(v).filter(Boolean))],
      rel: Object.assign({}, window.__rel || {}), css,
      plain: (document.getElementById('boot-plain') || {}).textContent || null,
      note: (document.getElementById('boot-note') || {}).textContent || null,
      controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller)
    };
  }, cssKeys);
  const loaded = (page.loaded || []).filter(vOf);
  f.loaded = [...new Set(loaded.map(vOf))];
  f.loadedFiles = loaded.length;
  return f;
}
const CSS_OVERLOAD = [lib.markKey('shared/ui.css'), lib.markKey('train.css')];
const CSS_FUEL = [lib.markKey('shared/ui.css'), lib.markKey('fuel/fuel.css')];
// Every script and stylesheet of the page, every file it loaded with a ?v=, and the copy of each that ran are
// release v. (Overload: five marked scripts, Fuel: four; sync.js cannot run on a sealed phone: Firebase is
// on www.gstatic.com.)
function whole(f, v, scripts) {
  if (!f || !f.started) return 'the app did not start';
  if (f.versions.join() !== v) return 'the page holds files of ' + f.versions.join(', ') + ': ' + f.tags.join(' ');
  if (f.loaded.join() !== v || f.loadedFiles < scripts) return 'the page loaded ' + f.loadedFiles + ' files with ?v=, of ' + (f.loaded.join(', ') || 'no release');
  const rel = Object.entries(f.rel);
  if (rel.length < scripts || rel.some(([, x]) => x !== v)) return 'the copies that ran: ' + JSON.stringify(f.rel);
  if (Object.values(f.css).some((x) => x !== v)) return 'the stylesheets that ran: ' + JSON.stringify(f.css);
  if (f.plain) return 'the line at the top says: ' + f.plain;
  return '';
}
const brief = (f) => (f ? JSON.stringify({ versions: f.versions, loaded: f.loaded, rel: [...new Set(Object.values(f.rel))], css: f.css, plain: f.plain && f.plain.slice(0, 40), note: f.note }) : 'no page');

// A cache against the install list of the worker in `sub` of `dir` (with "installed"): '' when every entry of the
// list is there and anything more is a file the page fetched since that carries no other release's ?v= (the
// worker stores those as they are asked for, e.g. connector.json); else what is missing or more.
function unlike(entries, site, dir, sub, v) {
  const want = lib.workerOf(dir, sub).assets.map((a) => new URL(a, site.at(sub + 'sw.js')).href).concat([site.at(sub + 'installed')]);
  const more = (entries || []).filter((u) => !want.includes(u) && vOf(u) !== undefined && vOf(u) !== v), less = want.filter((u) => !(entries || []).includes(u));
  return (more.length ? 'other releases\' files: ' + more.map((u) => u.replace(site.url, '')).join(' ') : '') + (less.length ? (more.length ? '; ' : '') + 'missing: ' + less.map((u) => u.replace(site.url, '')).join(' ') : '');
}
// The entries of a cache that are not in that install list, by name (for the line printed).
const extras = (entries, site, dir, sub) => { const want = lib.workerOf(dir, sub).assets.map((a) => new URL(a, site.at(sub + 'sw.js')).href).concat([site.at(sub + 'installed')]); return (entries || []).filter((u) => !want.includes(u)).map((u) => u.replace(site.url + '/overload/', '')); };
// Every entry of a cache with a hash of its bytes: { address: sha-256 }, or null when there is no such cache.
const cacheHashes = (page, cache) => page.evaluate(async (c) => {
  if (!(await caches.has(c))) return null;
  const store = await caches.open(c), out = {};
  for (const req of await store.keys()) {
    const res = await store.match(req);
    const h = await crypto.subtle.digest('SHA-256', await res.arrayBuffer());
    out[req.url] = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return out;
}, cache);
// The automatic copies (IndexedDB, through the app's backup.js): [{ id, kind, at, text }], by id.
const copiesOf = (page) => page.evaluate(async () => {
  const B = window.__overloadBackup;
  const list = await B.list().catch(() => []);
  const out = [];
  for (const m of list) { const c = await B.get(m.id).catch(() => null); out.push({ id: m.id, kind: m.kind, at: m.at, text: c ? c.text : null }); }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
});
// Every stored key whose text differs between two lib.readStorage(page) snapshots.
const changedKeys = (a, b) => [...new Set(Object.keys(a).concat(Object.keys(b)))].filter((k) => a[k] !== b[k]);
// The same, said with the texts of the short ones.
const changedText = (a, b) => changedKeys(a, b).map((k) => k + (String(a[k]).length + String(b[k]).length < 400 ? ' (' + a[k] + ' -> ' + b[k] + ')' : ' (' + String(a[k]).length + ' -> ' + String(b[k]).length + ' characters)')).join(', ');
// The app goes to the background and comes back to the front: that is when a running app looks for an update.
// The update can be taken so fast that the page is already reloading when the call that showed it returns.
async function backToFront(page) {
  await F.hide(page); await sleep(200);
  await F.show(page).catch((e) => { if (!/Execution context was destroyed|navigat/i.test(e.message)) throw e; });
}

// ---------------------------------------------------------------------------
// Steps 1 and 2: a sealed phone with real workers
// ---------------------------------------------------------------------------
// Kept per tab across reloads: how often the page loaded, each load's facts, and every message it showed.
function noteLoads() {
  if (window.top !== window) return;
  try { sessionStorage.setItem('loads', String((+sessionStorage.getItem('loads') || 0) + 1)); } catch (e) { return; }
  document.addEventListener('DOMContentLoaded', () => {
    const t = document.querySelector('#toast'); if (!t) return;
    new MutationObserver(() => { if (!t.hidden && t.textContent) sessionStorage.setItem('toasts', (sessionStorage.getItem('toasts') || '') + t.textContent + '|'); }).observe(t, { childList: true, attributes: true, characterData: true, subtree: true });
  });
  window.addEventListener('load', () => {
    const v = (u) => (/[?&]v=([^&#]+)/.exec(u || '') || [])[1];
    const tags = [...document.querySelectorAll('script[src], link[rel="stylesheet"][href]')].map((e) => v(e.getAttribute('src') || e.getAttribute('href'))).filter(Boolean);
    const runs = JSON.parse(sessionStorage.getItem('runs') || '[]');
    runs.push({ versions: [...new Set(tags)], rel: [...new Set(Object.values(window.__rel || {}))] });
    sessionStorage.setItem('runs', JSON.stringify(runs));
  });
}
const loads = (page) => within(page.evaluate(() => +sessionStorage.getItem('loads')), 5000, 'the page');
const toasts = (page) => within(page.evaluate(() => sessionStorage.getItem('toasts') || ''), 5000, 'the page');
const runsOf = (page) => within(page.evaluate(() => JSON.parse(sessionStorage.getItem('runs') || '[]')), 5000, 'the page');

// The cache name a worker file gives (its const CACHE), or null.
const cacheIn = (text) => (/const CACHE = '([^']+)'/.exec(text || '') || [])[1] || null;
// Notes when the browser first reports each state of each worker of a phone (phone.workers, over CDP), and wakes
// whoever waits on phone.nextState(). Call it right after lib.watchWorkers, before the first page.
function watchStates(phone) {
  const times = phone.stateTimes = {}, runs = phone.runStates = {};
  let waiting = [];
  phone.workers.cdp.on('ServiceWorker.workerVersionUpdated', (e) => {
    e.versions.forEach((v) => {
      const t = times[v.versionId] = times[v.versionId] || {}; if (!(v.status in t)) t[v.status] = Date.now();
      // Every change of whether the worker runs (stopped, starting, running, stopping), with its state then.
      const r = runs[v.versionId] = runs[v.versionId] || [], last = r[r.length - 1];
      if (!last || last.run !== v.runningStatus || last.status !== v.status) r.push({ t: Date.now(), run: v.runningStatus, status: v.status });
    });
    const wake = waiting; waiting = []; wake.forEach((f) => f());
  });
  phone.nextState = () => new Promise((ok) => waiting.push(ok));
}
// Whether the browser, from `since` on, stopped the worker of version `id` and then started it again without that
// version becoming redundant: a hand-over Chromium began (it stops the old worker first) and dropped.
function restartedSince(phone, id, since) {
  const r = (phone.runStates[id] || []).filter((x) => x.t >= since);
  const stop = r.findIndex((x) => x.run === 'stopping' || x.run === 'stopped');
  return stop >= 0 && r.slice(stop + 1).some((x) => (x.run === 'starting' || x.run === 'running') && x.status !== 'redundant');
}
// How long after R's install the step asks Chromium once more to hand over (see the top of this file): the time
// Chrome lets a worker sit idle before it stops it.
const RETRY = 30000;
// Waits until the browser reports R's worker for one app (the file sub + 'sw.js' that names cache `cache`) activated.
// It installs, then takes over once P's worker has no event open (see the top of this file). Each state the browser
// reports wakes the wait; there is no set time, only the hard limit `end` (a time). When Chromium dropped its
// hand-over (it stopped P's worker after R's install and started it again) and R's worker still waits RETRY ms after
// its install, Chromium is asked once more (see the top of this file). Returns { ok, text }: when it installed and
// took over (seconds from `from`), or where it stood at `end`.
async function takeover(w, phone, sub, cache, from, end) {
  const script = w.site.at(sub + 'sw.js'), s = (t) => (t ? ((t - from) / 1000).toFixed(1) + ' s' : '?');
  let retried = null, retryError = null;
  // P's workers for this app: the same file, another cache, activated.
  const olds = () => Object.values(phone.workers.versions).filter((o) => o.script === script && cacheIn(o.text) !== cache && o.statuses.includes('activated'));
  const dropped = (since) => olds().some((o) => restartedSince(phone, o.id, since));
  const retryText = () => (retried ? '; the browser stopped ' + PUB.v + '\'s worker to hand over and started it again, so it was asked once more after ' + s(retried) + (retryError ? ', which it refused: ' + retryError : '') : '');
  for (;;) {
    const ours = Object.values(phone.workers.versions).filter((o) => o.script === script && cacheIn(o.text) === cache);
    const done = ours.find((o) => o.statuses.includes('activated'));
    if (done) { const t = phone.stateTimes[done.id] || {}; return { ok: true, text: R + '\'s worker installed after ' + s(t.installed || t.activating) + ' and took over after ' + s(t.activated) + retryText() }; }
    const last = ours[ours.length - 1], t = last ? phone.stateTimes[last.id] || {} : {};
    const waits = !!last && last.statuses.includes('installed') && !last.statuses.includes('activating') && !last.statuses.includes('redundant');
    if (waits && !retried && t.installed && Date.now() - t.installed >= RETRY && dropped(t.installing || t.installed)) {
      retried = Date.now();
      await within(phone.workers.cdp.send('ServiceWorker.skipWaiting', { scopeURL: w.site.at(sub) }), 5000, 'the browser').catch((e) => { retryError = String(e.message).split('\n')[0]; });
      continue;
    }
    if (Date.now() >= end) {
      const secs = Math.round((Date.now() - from) / 1000);
      if (!last) return { ok: false, text: 'the browser did not fetch ' + R + '\'s worker (' + sub + 'sw.js, ' + cache + ') within ' + secs + ' s' };
      const has = (x) => last.statuses.includes(x), states = ' (its states: ' + last.statuses.join(', ') + ')';
      if (has('activating')) return { ok: false, text: R + '\'s worker began to take over after ' + s(t.activating) + ' and was not active ' + secs + ' s after the start' + states + retryText() };
      if (has('redundant') && !has('installed')) return { ok: false, text: R + '\'s worker did not install: its install failed, and no other came within ' + secs + ' s' + states };
      if (has('installed')) {
        const how = retried ? retryText() : dropped(t.installing || t.installed) ? '; the browser stopped ' + PUB.v + '\'s worker to hand over and started it again' : '; the browser never stopped ' + PUB.v + '\'s worker to hand over';
        return { ok: false, text: R + '\'s worker finished installing after ' + s(t.installed) + ', then did not take over within ' + secs + ' s: it stayed waiting for ' + PUB.v + '\'s worker' + states + how };
      }
      return { ok: false, text: R + '\'s worker did not finish installing within ' + secs + ' s' + states };
    }
    await Promise.race([phone.nextState(), sleep(Math.min(1000, Math.max(0, end - Date.now())))]);
  }
}
// The installs a step needs, each [file, cache] (e.g. ['fuel/sw.js', 'fuel-v2']), against the worker versions the
// browser reported as installed: { ok, text }; ok when each of them finished installing and no worker file was
// installed twice.
function installCheck(phone, site, want) {
  const done = phone.workers.installed().map((o) => o.script.replace(site.at(''), '') + ' (' + (cacheIn(o.text) || 'no cache name') + ')');
  const twice = phone.workers.installedTwice(), missing = want.map(([f, c]) => f + ' (' + c + ')').filter((x) => !done.includes(x));
  const bad = [twice.length ? 'installed twice: ' + twice.map((x) => x.script + ' x' + x.times).join(', ') : '', missing.length ? 'never seen to finish installing: ' + missing.join(', ') : ''].filter(Boolean).join('; ');
  return { ok: !bad, text: (bad ? bad + '; ' : '') + done.length + ' installs finished: ' + done.join(', ') };
}
// How long a step waits for R's worker to take over (see the top of this file), and then for the page to settle.
const TAKEOVER = 80000, SETTLE = 30000;   // with the start, under the two minutes a check may take

function sealedWorld(site, browser, trees) {
  const { pub: pubDir, tree } = trees;
  const CP = lib.treeCaches(pubDir), CR = lib.treeCaches(tree);
  const assets = (dir, sub) => lib.workerOf(dir, sub).assets.length;
  return { site, browser, pubDir, tree, CP, CR, count: { pOverload: assets(pubDir, ''), pFuel: assets(pubDir, 'fuel/'), rOverload: assets(tree, ''), rFuel: assets(tree, 'fuel/') } };
}

async function swPhone(w) {
  const phone = await lib.newPhone(w.browser, { sealed: true, serviceWorkers: 'allow', now: NOW, timezoneId: TZ });
  phone.workers = await lib.watchWorkers(phone.context, w.site.served);
  watchStates(phone);
  await phone.context.addInitScript(noteLoads);
  // Both apps' data in the one storage: Overload's as v2.8 left it (P starts on it below and keeps what it keeps),
  // and a Fuel food log of 110 days (yesterday and today among them).
  await lib.seedV28(phone.context, fx, { extra: { [FUEL_KEY]: JSON.stringify(F.fuelStateFrom(fx.state)), 'fuel.theme': 'dark' } });
  return phone;
}
// A cold start of one app (sub '' or 'fuel/'): waits for the app (and food.js), or for the rescue's last word.
async function start(w, phone, sub, opts) {
  const page = recordLoads(await lib.coldPage(phone.context));
  page.dialogs = []; page.on('dialog', (d) => { page.dialogs.push(d.message()); d.accept().catch(() => {}); });
  const fuel = sub === 'fuel/';
  try {
    await page.goto(w.site.at(sub + 'index.html'), { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction((f) => (!!window.__overload && (!f || !!window.__overloadFood)) || /did not finish/.test((document.getElementById('boot-note') || {}).textContent || ''), fuel, { timeout: 25000 });
    if (opts && opts.only) return { page };
    await sleep(500);
    return { page, facts: await facts(page, fuel ? CSS_FUEL : CSS_OVERLOAD) };
  } catch (e) { return { page, error: String(e.message).split('\n')[0] }; }
}
// Opens an app on P and waits until its worker holds P's install list and controls the page.
async function installP(w, phone, sub, cache, count) {
  w.site.root = w.pubDir; w.site.down = false;
  const r = await start(w, phone, sub);
  if (r.error) throw new Error('P did not start at /' + sub + ': ' + r.error);
  const ok = await lib.until(async () => { const c = await lib.cachesOf(r.page); return c[cache] && c[cache].length >= count + 1 && (await r.page.evaluate(() => !!navigator.serviceWorker.controller)); }, 40000);
  await sleep(500);
  if (!ok) return { ok: false, page: r.page };
  // The app is used once more with signal, under its worker: what it fetches as it runs (connector.json) is stored too.
  await r.page.close();
  const again = await start(w, phone, sub);
  if (again.error) throw new Error('P did not start again at /' + sub + ': ' + again.error);
  return { ok: !!again.facts.controlled, page: again.page, facts: again.facts };
}
// Waits until a page has loaded more than `n` times, the app runs again, and no load has followed for 2 seconds.
async function reloaded(page, n, fuel) {
  let last = -1, since = 0;
  return lib.until(async () => {
    const k = await loads(page);
    if (k !== last) { last = k; since = Date.now(); return false; }
    return k > n && Date.now() - since > 2000 && (await within(page.evaluate((f) => !!window.__overload && (!f || !!window.__overloadFood), fuel), 5000));
  }, 45000);
}
const errorsOf = (phone) => phone.problems();
// A start from the Home Screen after the release: waits until the tree's worker is active (takeover: by the states
// the browser reports, up to TAKEOVER ms from `from`), then until its cache has its entry "installed", the page is
// controlled, the app runs, and no load has followed for 2 seconds (up to SETTLE ms more). Whether the page reloads
// once on the way depends on whether the new worker takes over before or after the page's script has started: both
// are right, as long as every load ran the tree's files. Returns { runs (the loads), text } or { why }.
async function settledOn(w, phone, page, sub, cache, from) {
  const t = await takeover(w, phone, sub, cache, from, from + TAKEOVER);
  if (!t.ok) return { why: t.text + ' (loads: ' + (await loads(page).catch(() => '?')) + ')' };
  let last = -1, since = 0;
  const ok = await lib.until(async () => {
    const k = await loads(page);
    if (k !== last) { last = k; since = Date.now(); return false; }
    if (Date.now() - since < 2000) return false;
    // The new worker has finished activating (its activate deletes the old caches) once its install has ended with
    // "installed" and nothing is installing or waiting while the active worker is activated.
    return within(page.evaluate(async ([c, done, fuel]) => {
      if (!window.__overload || (fuel && !window.__overloadFood) || !navigator.serviceWorker.controller) return false;
      if (!(await caches.has(c)) || !(await (await caches.open(c)).match(done))) return false;
      const reg = await navigator.serviceWorker.getRegistration();
      return !!reg && !!reg.active && reg.active.state === 'activated' && !reg.installing && !reg.waiting;
    }, [cache, w.site.at(sub + 'installed'), sub === 'fuel/']), 5000);
  }, SETTLE);
  if (!ok) return { why: t.text + ', but within ' + SETTLE / 1000 + ' s more the page did not settle on it (loads: ' + (await loads(page).catch(() => '?')) + ')' };
  return { runs: await runsOf(page), text: t.text };
}

// The browser looks again for an update of a worker on its own, about 1.5 s after the last request of a page under
// it. On a phone the release comes long after the app was put away, so that check is long done when the app is
// opened again. Here the release comes right after the set-up closed its page, so that check would come just as the
// app is opened again: it would find R's worker before the page has loaded, and R's install would end while the page
// asks P's worker for its files, which is when Chromium drops its hand-over (see the top of this file). So a closed
// step publishes the tree only once no request has reached the site for QUIET ms. Returns false when the site did
// not get that quiet within `limit` ms.
const QUIET = 2500;
async function quiet(site, ms, limit) {
  let n = site.log.length, since = Date.now();
  const end = Date.now() + limit;
  while (Date.now() < end) {
    await sleep(100);
    if (site.log.length !== n) { n = site.log.length; since = Date.now(); } else if (Date.now() - since >= ms) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. Overload
// ---------------------------------------------------------------------------
async function overloadOpen(w) {
  const L = '1 Overload, open';
  const step = (title, fn) => check(L, title, fn);
  const phone = await swPhone(w);
  const { site, CP, CR } = w;
  let page = null, before = null;
  const set = await step('set-up: ' + PUB.v + ' with the main fixture, its worker and Fuel\'s installed (' + CP.overload + ', ' + CP.fuel + '); the app open on Today', async () => {
    const fu = await installP(w, phone, 'fuel/', CP.fuel, w.count.pFuel);
    need(fu.ok, 'Fuel\'s worker did not install');
    await fu.page.close();
    const ov = await installP(w, phone, '', CP.overload, w.count.pOverload);
    need(ov.ok, 'Overload\'s worker did not install');
    await ov.page.close();
    const r = await start(w, phone, '');
    page = r.page;
    need(!r.error && !whole(r.facts, PUB.v, 5) && r.facts.controlled, 'P does not run whole: ' + (r.error || whole(r.facts, PUB.v, 5)));
    // P has kept its copy before the split (once stored, it notes it beside the data): wait for that.
    await page.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem('overload.backup')).split.at; } catch (e) { return false; } }, null, { timeout: 8000, polling: 100 });
    await sleep(800);
    before = { storage: await lib.readStorage(page), copies: await copiesOf(page), today: await T.readToday(page), history: await T.readHistory(page), fuel: await cacheHashes(page, CP.fuel), caches: Object.keys(await lib.cachesOf(page)).sort() };
    await lib.openTab(page, 'today');
    const odd = before.fuel ? unlike(Object.keys(before.fuel), site, w.pubDir, 'fuel/', PUB.v) : 'there is none';
    need(!odd, 'Fuel\'s cache: ' + odd);
    return 'caches ' + before.caches.join(', ') + '; ' + Object.keys(before.storage).length + ' stored keys, ' + before.copies.length + ' automatic copies';
  });
  if (!set) { await phone.close(); return; }

  site.root = w.tree;
  await step('the tree is published; the app comes back to the front: "Updating…", one reload, and the page runs ' + R, async () => {
    const n = await loads(page), from = Date.now();
    await backToFront(page);
    const t = await takeover(w, phone, '', CR.overload, from, from + TAKEOVER);
    if (!t.ok) throw new Error(t.text + ' (loads: ' + (await loads(page).catch(() => '?')) + ')');
    need(await reloaded(page, n), t.text + ', but the page did not reload, or did not stop reloading, within 45 s (loads: ' + (await loads(page)) + ')');
    need((await loads(page)) === n + 1, 'the page loaded ' + ((await loads(page)) - n) + ' more times: ' + JSON.stringify(await runsOf(page)));
    need(/Updating…/.test(await toasts(page)), 'no "Updating…": ' + await toasts(page));
    const f = await facts(page, CSS_OVERLOAD), bad = whole(f, R, 5);
    need(!bad, bad);
    need(f.controlled, 'no worker controls the page');
    return f.loadedFiles + ' files with ?v=' + R + ', every marker ' + R + '; messages: ' + (await toasts(page)).replace(/\|/g, ' / ') + '; ' + t.text;
  });
  await step('Settings says Overload · v' + R, async () => {
    await lib.openTab(page, 'settings');
    const line = await T.text(page, '#app p.version');
    need(line === 'Overload · v' + R, 'the version line reads ' + line);
    await lib.openTab(page, 'today');
    return line;
  });
  await step('every stored key is byte for byte what ' + PUB.v + ' left', async () => {
    const now = await lib.readStorage(page), diff = changedKeys(before.storage, now);
    need(!diff.length, 'changed: ' + diff.map((k) => k + ' (' + String(before.storage[k]).length + ' -> ' + String(now[k]).length + ' characters)').join(', '));
    need(now[lib.STATE_KEY] === fx.text, 'the training data is not the fixture text any more');
    return Object.keys(now).length + ' keys: ' + Object.keys(now).sort().join(', ');
  });
  await step('the automatic copies are all there, untouched (same time, same text); the copy before the split among them', async () => {
    const now = await copiesOf(page);
    same(now.map((c) => c.id), before.copies.map((c) => c.id), 'the copies');
    now.forEach((c, i) => need(c.text === before.copies[i].text && c.at === before.copies[i].at, 'the copy ' + c.id + ' was taken again or holds other text'));
    const split = now.find((c) => c.id === 'before-split'), was = before.copies.find((c) => c.id === 'before-split');
    need(split && split.text === fx.text && split.at === was.at, 'the copy before the split changed');
    return now.map((c) => c.id).join(', ');
  });
  await step('Today and History show what they showed on ' + PUB.v, async () => {
    same(await T.readToday(page), before.today, 'Today');
    const h = await T.readHistory(page);
    same(h, before.history, 'History');
    need(h.workoutRows === fx.state.workouts.filter((x) => x.finishedAt).length, h.workoutRows + ' workouts listed');
    await lib.openTab(page, 'today');
    return h.workoutRows + ' workouts; ' + h.stats.map((s) => s.k + ' ' + s.v).join(', ');
  });
  await step('caches: ' + CP.overload + ' is gone, ' + CR.overload + ' holds ' + R + '\'s install list; Fuel\'s ' + CP.fuel + ' entry for entry and byte for byte', async () => {
    const c = await lib.cachesOf(page);
    need(!c[CP.overload], CP.overload + ' is still there');
    need(c[CR.overload], 'there is no ' + CR.overload);
    const odd = unlike(c[CR.overload], site, w.tree, '', R);
    need(!odd, CR.overload + ' is not ' + R + '\'s install list: ' + odd);
    need((await lib.cacheText(page, CR.overload, site.at('installed'))) === R, 'its entry "installed" does not say ' + R);
    same(await cacheHashes(page, CP.fuel), before.fuel, 'Fuel\'s cache');
    same(Object.keys(c).sort(), before.caches.filter((k) => k !== CP.overload).concat([CR.overload]).sort(), 'the caches');
    return Object.keys(c).sort().join(', ') + '; stored since the install: ' + (extras(c[CR.overload], site, w.tree, '').join(' ') || 'nothing');
  });
  await page.close();
  site.down = true;
  await step('with no signal a cold start runs ' + R + ' whole, from ' + CR.overload, async () => {
    const r = await start(w, phone, '');
    await r.page.close();
    need(!r.error, r.error);
    const bad = whole(r.facts, R, 5);
    need(!bad, bad);
    return brief(r.facts);
  });
  await step('Fuel, still on ' + PUB.v + ', starts whole with no signal next to it; its cache is still as it was', async () => {
    const r = await start(w, phone, 'fuel/');
    if (r.error) { await r.page.close(); throw new Error('Fuel did not start: ' + r.error); }
    const h = await cacheHashes(r.page, CP.fuel);
    await r.page.close();
    const bad = whole(r.facts, PUB.v, 4);
    need(!bad, bad);
    same(h, before.fuel, 'Fuel\'s cache');
    return brief(r.facts);
  });
  site.down = false;
  const ins = installCheck(phone, site, [['fuel/sw.js', CP.fuel], ['sw.js', CP.overload], ['sw.js', CR.overload]]);
  run.say(ins.ok, L, 'no worker file was installed twice; the 3 installs the step needs finished (' + PUB.v + '\'s two workers, ' + R + '\'s Overload worker)', ins.text);
  const p = errorsOf(phone);
  run.say(!p.length, L, 'no page errors, no console errors', p.join(' | ').slice(0, 400));
  await phone.close();
}

async function overloadClosed(w) {
  const L = '1 Overload, closed';
  const step = (title, fn) => check(L, title, fn);
  const phone = await swPhone(w);
  const { site, CP, CR } = w;
  let before = null, page = null;
  const set = await step('set-up: ' + PUB.v + ' with the main fixture, its worker installed, the app running ' + PUB.v + ' whole; every page closed, and nothing asked of the site for ' + QUIET / 1000 + ' s', async () => {
    const ov = await installP(w, phone, '', CP.overload, w.count.pOverload);
    need(ov.ok, 'Overload\'s worker did not install');
    const bad = whole(ov.facts, PUB.v, 5);
    need(!bad, PUB.v + ' does not run whole: ' + bad);
    await ov.page.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem('overload.backup')).split.at; } catch (e) { return false; } }, null, { timeout: 8000, polling: 100 });
    await sleep(800);
    before = { storage: await lib.readStorage(ov.page), copies: await copiesOf(ov.page), today: await T.readToday(ov.page), history: await T.readHistory(ov.page) };
    await ov.page.close();
    need(await quiet(w.site, QUIET, 15000), 'requests kept reaching the site after every page was closed (' + QUIET / 1000 + ' s without one never came)');
    return Object.keys(before.storage).length + ' stored keys';
  });
  if (!set) { await phone.close(); return; }
  site.root = w.tree;
  await step('opened from the Home Screen: ' + PUB.v + '\'s worker hands out ' + R + '\'s page, which runs whole; ' + R + '\'s worker takes over (the page reloads at most once, into ' + R + ')', async () => {
    const from = Date.now(), r = await start(w, phone, '', { only: true });
    page = r.page;
    need(!r.error, r.error);
    const s = await settledOn(w, phone, page, '', CR.overload, from), runs = s.runs;
    need(runs, s.why);
    need(runs.length === 1 || runs.length === 2, 'the page loaded ' + runs.length + ' times: ' + JSON.stringify(runs));
    need(runs.every((x) => x.versions.join() === R && x.rel.join() === R), 'the loads ran ' + JSON.stringify(runs));
    const f = await facts(page, CSS_OVERLOAD), bad = whole(f, R, 5);
    need(!bad, bad);
    return runs.length + (runs.length === 1 ? ' load' : ' loads') + ', ' + R + ' each time; ' + s.text;
  });
  await step('caches: ' + CP.overload + ' is gone (with what it stored of ' + R + ' on the way), ' + CR.overload + ' holds ' + R + '\'s install list', async () => {
    const c = await lib.cachesOf(page);
    need(!c[CP.overload], CP.overload + ' is still there: ' + JSON.stringify(Object.keys(c)));
    need(c[CR.overload], 'there is no ' + CR.overload);
    const odd = unlike(c[CR.overload], site, w.tree, '', R);
    need(!odd, CR.overload + ' is not ' + R + '\'s install list: ' + odd);
    need((await lib.cacheText(page, CR.overload, site.at('installed'))) === R, 'its entry "installed" does not say ' + R);
    return Object.keys(c).sort().join(', ') + '; stored since the install: ' + (extras(c[CR.overload], site, w.tree, '').join(' ') || 'nothing');
  });
  await step('every stored key byte for byte, the automatic copies, Today and History as on ' + PUB.v + '; Settings says v' + R, async () => {
    const now = await lib.readStorage(page), diff = changedKeys(before.storage, now);
    need(!diff.length, 'changed: ' + diff.join(', '));
    const copies = await copiesOf(page);
    same(copies.map((c) => [c.id, c.at, c.text]), before.copies.map((c) => [c.id, c.at, c.text]), 'the copies');
    same(await T.readToday(page), before.today, 'Today');
    same(await T.readHistory(page), before.history, 'History');
    await lib.openTab(page, 'settings');
    const line = await T.text(page, '#app p.version');
    need(line === 'Overload · v' + R, 'the version line reads ' + line);
    return line;
  });
  await page.close();
  const ins = installCheck(phone, site, [['sw.js', CP.overload], ['sw.js', CR.overload]]);
  run.say(ins.ok, L, 'no worker file was installed twice; the 2 installs the step needs finished (' + PUB.v + '\'s and ' + R + '\'s Overload worker)', ins.text);
  const p = errorsOf(phone);
  run.say(!p.length, L, 'no page errors, no console errors', p.join(' | ').slice(0, 400));
  await phone.close();
}

// The release lands during a workout: P's page does not reload under it, it offers "Update ready" in the top bar.
async function overloadMidWorkout(w) {
  const L = '1 Overload, mid-workout';
  const step = (title, fn) => check(L, title, fn);
  const fxa = lib.loadFixture('v28-state-active');
  const phone = await lib.newPhone(w.browser, { sealed: true, serviceWorkers: 'allow', now: fxa.meta.now, timezoneId: fxa.meta.tz });
  phone.workers = await lib.watchWorkers(phone.context, w.site.served);
  watchStates(phone);
  await phone.context.addInitScript(noteLoads);
  await lib.seedV28(phone.context, fxa);
  const { site, CP, CR } = w;
  const ticked = (st) => { const x = st.workouts.find((y) => y.id === st.active); return x ? JSON.stringify(x.entries.map((e) => e.sets.map((t) => !!t.done))) : null; };
  let page = null, active = null;
  const set = await step('set-up: ' + PUB.v + ' with a workout in progress, its worker installed, the app running ' + PUB.v + ' whole; the workout on screen', async () => {
    const ov = await installP(w, phone, '', CP.overload, w.count.pOverload);
    need(ov.ok, 'Overload\'s worker did not install');
    page = ov.page;
    const bad = whole(ov.facts, PUB.v, 5);
    need(!bad, PUB.v + ' does not run whole: ' + bad);
    need(await T.count(page, '[data-action="finish-workout"]'), 'Today does not show the workout');
    active = await T.readActive(page);
    return active.title + ', ' + active.setsTicked + ' of ' + active.sets + ' sets ticked';
  });
  if (!set) { await phone.close(); return; }
  site.root = w.tree;
  let n = 0;
  await step('the tree is published; back to the front mid-workout: no reload, the top bar offers "Update ready"', async () => {
    n = await loads(page);
    const from = Date.now();
    await backToFront(page);
    const t = await takeover(w, phone, '', CR.overload, from, from + TAKEOVER);
    const offered = await page.waitForSelector('.topbar [data-action="reload"]', { timeout: t.ok ? 20000 : 1000 }).then(() => true, () => false);
    await sleep(2000);
    const k = await lib.until(() => loads(page), 10000);
    need(k === n, k ? 'the page was reloaded under the workout' : 'the page does not answer (it was reloading under the workout)');
    need(t.ok, t.text);
    need(offered, 'no "Update ready" in the top bar within 20 s of the takeover (' + t.text + ')');
    same(await T.readActive(page), active, 'the workout on screen');
    const c = await lib.cachesOf(page);
    need(c[CR.overload] && !c[CP.overload], 'the caches: ' + Object.keys(c).join(', '));
    return (await T.text(page, '.topbar [data-action="reload"]')) || 'the pill';
  });
  let stored = null;
  await step('meanwhile the next set can be ticked, and it is saved', async () => {
    need((await lib.until(() => loads(page), 10000)) === n, 'the page was reloaded under the workout');
    const before = (await T.readActive(page)).setsTicked;
    await page.click('.ex-card:not(.compact) .check:not(.on):not(.small)');
    need((await T.readActive(page)).setsTicked === before + 1, 'ticking a set did not log it');
    if (await T.count(page, '[data-action="rest-skip"]')) await page.click('[data-action="rest-skip"]').catch(() => {});
    await sleep(300);
    stored = await lib.readStorage(page);
    const st = JSON.parse(stored[lib.STATE_KEY]);
    need(st.active === fxa.state.active && ticked(st) !== ticked(fxa.state), 'the tick was not saved');
    return (before + 1) + ' sets ticked';
  });
  await step('a tap on "Update ready" reloads once into ' + R + '; the same workout resumes with the same sets ticked; every stored key byte for byte', async () => {
    const want = await T.readActive(page);
    await page.click('.topbar [data-action="reload"]');
    need(await reloaded(page, n), 'the page did not reload, or did not stop reloading (loads: ' + (await loads(page)) + ')');
    need((await loads(page)) === n + 1, 'the page loaded ' + ((await loads(page)) - n) + ' more times');
    const bad = whole(await facts(page, CSS_OVERLOAD), R, 5);
    need(!bad, bad);
    need(await page.evaluate(() => !!window.__overload.state.active), 'no workout in progress after the reload');
    same(await T.readActive(page), want, 'the workout on screen');
    const now = await lib.readStorage(page), diff = changedKeys(stored, now);
    need(!diff.length, 'changed: ' + diff.join(', '));
    return want.setsTicked + ' of ' + want.sets + ' sets ticked';
  });
  await page.close();
  const p = errorsOf(phone);
  run.say(!p.length, L, 'no page errors, no console errors', p.join(' | ').slice(0, 400));
  await phone.close();
}

// ---------------------------------------------------------------------------
// 2. Fuel
// ---------------------------------------------------------------------------
async function fuelOpen(w) {
  const L = '2 Fuel, open';
  const step = (title, fn) => check(L, title, fn);
  const phone = await swPhone(w);
  const { site, CP, CR } = w;
  const fuel = F.fuelStateFrom(fx.state);
  let page = null, before = null;
  const set = await step('set-up: ' + PUB.v + '\'s Fuel with ' + Object.keys(fuel.diary).length + ' days of food (' + YESTERDAY + ' and ' + TODAY + ' among them), its worker and Overload\'s installed (' + CP.fuel + ', ' + CP.overload + '); Fuel open on Today', async () => {
    need(fuel.diary[TODAY] && fuel.diary[YESTERDAY], 'the food log has no ' + (fuel.diary[TODAY] ? YESTERDAY : TODAY));
    const ov = await installP(w, phone, '', CP.overload, w.count.pOverload);
    need(ov.ok, 'Overload\'s worker did not install');
    await ov.page.waitForFunction(() => { try { return !!JSON.parse(localStorage.getItem('overload.backup')).split.at; } catch (e) { return false; } }, null, { timeout: 8000, polling: 100 });
    await ov.page.close();
    const fu = await installP(w, phone, 'fuel/', CP.fuel, w.count.pFuel);
    need(fu.ok, 'Fuel\'s worker did not install');
    await fu.page.close();
    const r = await start(w, phone, 'fuel/');
    page = r.page;
    need(!r.error && !whole(r.facts, PUB.v, 4) && r.facts.controlled, 'P does not run whole: ' + (r.error || whole(r.facts, PUB.v, 4)));
    await sleep(800);
    before = { storage: await lib.readStorage(page), copies: await copiesOf(page), overload: await cacheHashes(page, CP.overload), caches: Object.keys(await lib.cachesOf(page)).sort() };
    need(before.storage[FUEL_KEY], 'nothing stored under ' + FUEL_KEY);
    const odd = before.overload ? unlike(Object.keys(before.overload), site, w.pubDir, '', PUB.v) : 'there is none';
    need(!odd, 'Overload\'s cache: ' + odd);
    return 'caches ' + before.caches.join(', ') + '; ' + Object.keys(before.storage).length + ' stored keys, ' + before.copies.length + ' automatic copies';
  });
  if (!set) { await phone.close(); return; }
  const stored0 = JSON.parse(before.storage[FUEL_KEY]);

  site.root = w.tree;
  await step('the tree is published; Fuel comes back to the front: "Updating…", one reload, and the page runs ' + R, async () => {
    const n = await loads(page), from = Date.now();
    await backToFront(page);
    const t = await takeover(w, phone, 'fuel/', CR.fuel, from, from + TAKEOVER);
    if (!t.ok) throw new Error(t.text + ' (loads: ' + (await loads(page).catch(() => '?')) + ')');
    need(await reloaded(page, n, true), t.text + ', but the page did not reload, or did not stop reloading, within 45 s (loads: ' + (await loads(page)) + ', runs ' + JSON.stringify(await runsOf(page)) + ')');
    need((await loads(page)) === n + 1, 'the page loaded ' + ((await loads(page)) - n) + ' more times: ' + JSON.stringify(await runsOf(page)));
    need(/Updating…/.test(await toasts(page)), 'no "Updating…": ' + await toasts(page));
    const f = await facts(page, CSS_FUEL), bad = whole(f, R, 4);
    need(!bad, bad);
    need(f.controlled, 'no worker controls the page');
    return f.loadedFiles + ' files with ?v=' + R + ', every marker ' + R + '; ' + t.text;
  });
  await step('Fuel opens on its food log, not at Welcome', async () => {
    const screen = await F.screen(page);
    need(screen === 'food', 'Fuel shows ' + screen + (screen === 'welcome' ? ': it did not find the food log ' + PUB.v + ' left' : ''));
    return 'on ' + screen;
  });
  await step('Settings says Fuel · v' + R, async () => {
    need((await F.screen(page)) !== 'welcome', 'Fuel is at Welcome, which has no Settings');
    await lib.openTab(page, 'settings');
    const line = await F.text(page, '#about-card p');
    need(line === 'Fuel · v' + R, 'the version line reads ' + line);
    return line;
  });
  await step('the food log and every other stored key are byte for byte what ' + PUB.v + ' left', async () => {
    const now = await lib.readStorage(page), diff = changedKeys(before.storage, now);
    need(!diff.length, 'changed: ' + diff.map((k) => k + ' (' + String(before.storage[k]).length + ' -> ' + String(now[k]).length + ' characters)').join(', '));
    return Object.keys(now).length + ' keys; ' + FUEL_KEY + ' ' + now[FUEL_KEY].length.toLocaleString('en-US') + ' characters';
  });
  await step('the automatic copies ' + PUB.v + ' kept are all there, untouched (same time, same text)', async () => {
    const now = await copiesOf(page);
    need(before.copies.length > 0, PUB.v + ' kept no copy (the check proves nothing)');
    same(now.map((c) => [c.id, c.at, c.text]), before.copies.map((c) => [c.id, c.at, c.text]), 'the copies');
    return now.map((c) => c.id).join(', ');
  });
  await step('Today shows today\'s entries, as stored', async () => {
    need((await F.screen(page)) !== 'welcome', 'Fuel is at Welcome');
    await lib.openTab(page, 'food');
    const d = await F.readDay(page);
    const ids = await page.evaluate(() => [...document.querySelectorAll('.f-meal .f-row[data-id]')].map((r) => r.dataset.id));
    need(d.date === TODAY && d.label === 'Today', 'the day on screen is ' + d.date + ' (' + d.label + ')');
    same(ids.slice().sort(), stored0.diary[TODAY].map((e) => e.id).sort(), 'the entries on screen');
    return d.entries + ' entries, ' + d.kcal + ' kcal';
  });
  await step('› goes to Tomorrow; a food logged there is stored under ' + TOMORROW + '; every other day and the rest of the food log as they were', async () => {
    need((await F.screen(page)) !== 'welcome', 'Fuel is at Welcome');
    await F.gotoTomorrow(page);
    const d0 = await F.readDay(page);
    need(d0.date === TOMORROW && d0.label === 'Tomorrow' && d0.entries === 0, 'Tomorrow reads ' + JSON.stringify(d0).slice(0, 160));
    await F.quickAdd(page, 1, 'Planned after the update', 480, 35, 50, 14);
    const st = await storedLog(page);
    const list = st.diary[TOMORROW] || [];
    need(list.length === 1 && list[0].name === 'Planned after the update' && list[0].kcal === 480 && list[0].meal === 1, TOMORROW + ' holds ' + JSON.stringify(list).slice(0, 160));
    const rest = Object.assign({}, st.diary); delete rest[TOMORROW];
    same(rest, stored0.diary, 'the other days');
    // The whole stored state but the new day: settings, targets, saved foods and meals, deletion records, the weigh-in.
    fsame(Object.assign({}, st, { diary: withoutDay(st.diary, TOMORROW) }), stored0, 'the stored food log apart from ' + TOMORROW);
    const d1 = await F.readDay(page);
    need(d1.date === TOMORROW && d1.entries === 1, 'Tomorrow on screen reads ' + JSON.stringify(d1).slice(0, 160));
    return Object.keys(st.diary).length + ' days stored';
  });
  await step('caches: ' + CP.fuel + ' is gone, ' + CR.fuel + ' holds ' + R + '\'s install list; Overload\'s ' + CP.overload + ' entry for entry and byte for byte', async () => {
    const c = await lib.cachesOf(page);
    need(!c[CP.fuel], CP.fuel + ' is still there');
    need(c[CR.fuel], 'there is no ' + CR.fuel);
    const odd = unlike(c[CR.fuel], site, w.tree, 'fuel/', R);
    need(!odd, CR.fuel + ' is not ' + R + '\'s install list: ' + odd);
    need((await lib.cacheText(page, CR.fuel, site.at('fuel/installed'))) === R, 'its entry "installed" does not say ' + R);
    same(await cacheHashes(page, CP.overload), before.overload, 'Overload\'s cache');
    same(Object.keys(c).sort(), before.caches.filter((k) => k !== CP.fuel).concat([CR.fuel]).sort(), 'the caches');
    return Object.keys(c).sort().join(', ') + '; stored since the install: ' + (extras(c[CR.fuel], site, w.tree, 'fuel/').join(' ') || 'nothing');
  });
  const tomorrowList = ((await F.stored(page)) || { diary: {} }).diary[TOMORROW];
  await page.close();
  site.down = true;
  await step('with no signal a cold start runs ' + R + ' whole; the food on tomorrow is still there', async () => {
    const r = await start(w, phone, 'fuel/');
    need(!r.error, r.error);
    const bad = whole(r.facts, R, 4);
    need(!bad, bad);
    need(!!tomorrowList, 'nothing was on tomorrow before');
    const st = await storedLog(r.page);
    same(st.diary[TOMORROW], tomorrowList, 'tomorrow');
    await F.gotoTomorrow(r.page);
    const d = await F.readDay(r.page);
    need(d.date === TOMORROW && d.entries === 1, 'Tomorrow reads ' + JSON.stringify(d).slice(0, 160));
    await r.page.close();
    return brief(r.facts);
  });
  await step('Overload, still on ' + PUB.v + ', starts whole with no signal next to it; its cache is still as it was', async () => {
    const r = await start(w, phone, '');
    if (r.error) { await r.page.close(); throw new Error('Overload did not start: ' + r.error); }
    const h = await cacheHashes(r.page, CP.overload);
    await r.page.close();
    const bad = whole(r.facts, PUB.v, 5);
    need(!bad, bad);
    same(h, before.overload, 'Overload\'s cache');
    return brief(r.facts);
  });
  site.down = false;
  const ins = installCheck(phone, site, [['sw.js', CP.overload], ['fuel/sw.js', CP.fuel], ['fuel/sw.js', CR.fuel]]);
  run.say(ins.ok, L, 'no worker file was installed twice; the 3 installs the step needs finished (' + PUB.v + '\'s two workers, ' + R + '\'s Fuel worker)', ins.text);
  const p = errorsOf(phone);
  run.say(!p.length, L, 'no page errors, no console errors', p.join(' | ').slice(0, 400));
  await phone.close();
}

async function fuelClosed(w) {
  const L = '2 Fuel, closed';
  const step = (title, fn) => check(L, title, fn);
  const phone = await swPhone(w);
  const { site, CP, CR } = w;
  let before = null, page = null;
  const set = await step('set-up: ' + PUB.v + '\'s Fuel with the food log, its worker installed, the app running ' + PUB.v + ' whole; every page closed, and nothing asked of the site for ' + QUIET / 1000 + ' s', async () => {
    const fu = await installP(w, phone, 'fuel/', CP.fuel, w.count.pFuel);
    need(fu.ok, 'Fuel\'s worker did not install');
    const bad = whole(fu.facts, PUB.v, 4);
    need(!bad, PUB.v + ' does not run whole: ' + bad);
    await sleep(800);
    before = { storage: await lib.readStorage(fu.page), copies: await copiesOf(fu.page) };
    await fu.page.close();
    need(await quiet(w.site, QUIET, 15000), 'requests kept reaching the site after every page was closed (' + QUIET / 1000 + ' s without one never came)');
    return Object.keys(before.storage).length + ' stored keys';
  });
  if (!set) { await phone.close(); return; }
  site.root = w.tree;
  await step('opened from the Home Screen: ' + PUB.v + '\'s worker hands out ' + R + '\'s page, which runs whole; ' + R + '\'s worker takes over (the page reloads at most once, into ' + R + ')', async () => {
    const from = Date.now(), r = await start(w, phone, 'fuel/', { only: true });
    page = r.page;
    need(!r.error, r.error);
    const s = await settledOn(w, phone, page, 'fuel/', CR.fuel, from), runs = s.runs;
    need(runs, s.why);
    need(runs.length === 1 || runs.length === 2, 'the page loaded ' + runs.length + ' times: ' + JSON.stringify(runs));
    need(runs.every((x) => x.versions.join() === R && x.rel.join() === R), 'the loads ran ' + JSON.stringify(runs));
    const bad = whole(await facts(page, CSS_FUEL), R, 4);
    need(!bad, bad);
    return runs.length + (runs.length === 1 ? ' load' : ' loads') + ', ' + R + ' each time; ' + s.text;
  });
  await step('caches: ' + CP.fuel + ' is gone, ' + CR.fuel + ' holds ' + R + '\'s install list; the food log, every stored key and the copies as ' + PUB.v + ' left them', async () => {
    const c = await lib.cachesOf(page);
    need(!c[CP.fuel], CP.fuel + ' is still there');
    const odd = c[CR.fuel] ? unlike(c[CR.fuel], site, w.tree, 'fuel/', R) : 'there is no ' + CR.fuel;
    need(!odd, odd);
    const now = await lib.readStorage(page), diff = changedKeys(before.storage, now);
    need(!diff.length, 'changed: ' + diff.join(', '));
    same((await copiesOf(page)).map((x) => [x.id, x.at, x.text]), before.copies.map((x) => [x.id, x.at, x.text]), 'the copies');
    need((await F.screen(page)) === 'food', 'Fuel shows ' + await F.screen(page) + ', not the food log');
    const d = await F.readDay(page);
    need(d.date === TODAY && d.entries === JSON.parse(now[FUEL_KEY]).diary[TODAY].length, 'Today reads ' + JSON.stringify(d).slice(0, 120));
    return Object.keys(c).sort().join(', ');
  });
  await page.close();
  const p = errorsOf(phone);
  run.say(!p.length, L, 'no page errors, no console errors', p.join(' | ').slice(0, 400));
  await phone.close();
}

// ---------------------------------------------------------------------------
// Steps 3 and 4: phones of one account (tests/fake-firebase), each with its own storage. Their files are answered
// inside the browser from the folder each phone is on (phone.tree), at an address nothing listens on: the phone
// keeps its files with no signal, as with its worker. Changes are made on the apps' own screens.
// ---------------------------------------------------------------------------
const ORIGIN = lib.LOCAL + ':' + (PORT + 1);
const EMAIL = 'owner@example.com', PASSWORD = 'correct horse';
const FUEL_META = 'users/U1/meta/fuel', FUEL_DAYS = 'users/U1/fuelDays';
const FUEL_PATH = /^users\/U\d+\/(meta\/fuel|fuelDays\/\d{4}-\d{2}-\d{2})$/;
const dayPath = (d) => FUEL_DAYS + '/' + d;
const dayOfCloud = (cloud, d) => { const x = cloud.get(dayPath(d)); return x ? JSON.parse(x.data) : null; };
// The account's food log as one state: meta/fuel's core with the days of fuelDays.
function coreAndDays(cloud) {
  const diary = {};
  cloud.paths(FUEL_DAYS).forEach((p) => { diary[p.split('/').pop()] = JSON.parse(cloud.get(p).data); });
  return Object.assign({}, JSON.parse(cloud.get(FUEL_META).core), { diary });
}
// The part of a Fuel state that travels: what two phones on one account must agree on.
const travels = (st) => ({ settings: st.settings, food: st.food, deleted: st.deleted, bodyweight: st.bodyweight, diary: st.diary });
// The same without the days: settings, targets, saved foods and meals, deletion records, the weigh-in. Without when
// each saved food was last used (food.foods[id].used) too: copying a meal to tomorrow sets that, and only that.
function besidesDays(st) {
  const t = travels(st), foods = {};
  Object.keys((t.food && t.food.foods) || {}).forEach((id) => { foods[id] = Object.assign({}, t.food.foods[id]); delete foods[id].used; });
  return { settings: t.settings, food: Object.assign({}, t.food, { foods }), deleted: t.deleted, bodyweight: t.bodyweight };
}
const ids = (list) => (list || []).map((e) => e.id);
const allIds = (diary) => Object.keys(diary).reduce((l, d) => l.concat(ids(diary[d]).map((i) => d + '/' + i)), []);
const list = (ws) => ws.map((x) => x.who + ' ' + x.type + ' ' + x.path.replace(/^users\/U\d+\//, '') + (x.state === 'applied' ? '' : ' (' + x.state + ')'));
const writesText = (ws) => { const l = list(ws); return l.length ? l.length + ': ' + l.slice(0, 6).join(', ') + (l.length > 6 ? ', …' : '') : 'none'; };
// Fuel's stored food log, parsed; a clear failure when there is none.
async function storedLog(page, who) {
  const st = await F.stored(page);
  if (!st) throw new Error((who ? who + ' has' : 'there is') + ' nothing stored under ' + FUEL_KEY);
  return st;
}
const withoutDay = (diary, d) => { const o = Object.assign({}, diary); delete o[d]; return o; };
const fsame = (got, want, what) => { const d = F.diff(got, want); if (d) throw new Error(what + ' differs at ' + d); };

async function routedPhone(browser, name, dir, opts) {
  const phone = await lib.newPhone(browser, { now: NOW, timezoneId: TZ });
  Object.assign(phone, { name, tree: dir, pages: [] });
  await phone.context.route(ORIGIN + '/**', (route) => {
    let p = decodeURIComponent(new URL(route.request().url()).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(phone.tree, p);
    let ok = file.startsWith(phone.tree + path.sep);
    try { ok = ok && fs.statSync(file).isFile(); } catch (e) { ok = false; }
    if (!ok) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    return route.fulfill({ status: 200, contentType: lib.TYPES[path.extname(file)] || 'application/octet-stream', headers: { 'cache-control': 'no-store' }, body: fs.readFileSync(file) });
  });
  if (opts && opts.world) { phone.device = await opts.world.cloud.attach(phone.context, name); opts.world.phones.push(phone); }
  if (opts && opts.clipboard) await phone.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  if (opts && opts.seed) await lib.seedStorage(phone.context, opts.seed);
  return phone;
}
// Which release's food.js and fuel.js run in a page (their markers).
const fuelRel = (page) => page.evaluate(() => { const r = window.__rel || {}; return r['fuel/fuel.js'] === r['fuel/food.js'] ? r['fuel/fuel.js'] || null : 'mixed'; });
// Fuel, started, with food.js and the sync module in the page.
async function openFuel(phone) {
  const page = await lib.openApp(phone.context, ORIGIN + F.PAGE);
  await page.waitForFunction(() => !!window.__overloadFood && !!window.__overloadSync, null, { timeout: 15000 });
  phone.pages.push(page); phone.fuel = page;
  return page;
}
async function closeFuel(phone) { await phone.fuel.close(); phone.pages = phone.pages.filter((p) => !p.isClosed()); phone.fuel = null; }
// Lets the phones and the cloud come to rest: push timers fire (a second after a save), writes arrive, the other
// phones' listeners run, until nothing new is logged. False when they never stop.
async function settle(world) {
  const pages = () => world.phones.reduce((all, p) => all.concat(p.pages.filter((pg) => !pg.isClosed())), []);
  let last = -1, quiet = 0;
  for (let i = 0; i < 40; i++) {
    for (const pg of pages()) await pg.clock.runFor(1100).catch(() => {});
    await world.cloud.idle();
    for (const pg of pages()) await pg.evaluate(() => 0).catch(() => {});
    await world.cloud.idle();
    const n = world.cloud.log.length;
    if (n === last) { if (++quiet >= 2) return true; } else { quiet = 0; last = n; }
  }
  return false;
}
async function rest(world) { need(await settle(world), 'the phones never stopped writing to each other'); }
async function useCloudForm(page, button) {
  await page.waitForSelector('#cloud-form');
  await page.fill('#cloud-form [name="email"]', EMAIL);
  await page.fill('#cloud-form [name="password"]', PASSWORD);
  await page.click(button || '#cloud-form button[type="submit"]');
  await page.waitForFunction(() => !!(window.__overloadSync && window.__overloadSync.user), null, { timeout: 8000 });
}
// Taps a day button until the day label reads `label` (food.js ignores taps for a moment after an add).
async function tapDay(page, d, label) {
  for (let i = 0; i < 4; i++) {
    await page.click('[data-action="food-day"][data-d="' + d + '"]');
    try { await page.waitForFunction((l) => { const e = document.querySelector('.f-daylabel'); return !!e && e.textContent.trim() === l; }, label, { timeout: i < 3 ? 700 : 3000 }); return; } catch (e) { if (i === 3) throw e; }
  }
}
const rowIds = (page) => page.evaluate(() => [...document.querySelectorAll('.f-meal .f-row[data-id]')].map((r) => r.dataset.id));
const idOf = (diary, day, name) => ((diary[day] || []).find((e) => e.name === name) || {}).id || null;

// A starts on P with the food log and creates the account; B starts on the tree with nothing and signs in at Welcome.
async function account(browser, label) {
  const world = { browser, cloud: createCloud(), phones: [] };
  const fuelState = F.fuelStateFrom(fx.state);
  const A = await routedPhone(browser, 'A', TREES.pub, { world, seed: { [FUEL_KEY]: fuelState, 'fuel.theme': 'dark' } });
  const B = await routedPhone(browser, 'B', TREES.tree, { world });
  world.A = A; world.B = B;
  const ok = await check(label, 'set-up: A (' + PUB.v + ') creates the account with its food log of ' + Object.keys(fuelState.diary).length + ' days; B (' + R + ') signs in at Welcome and gets it', async () => {
    const a = await openFuel(A);
    need((await fuelRel(a)) === PUB.v, 'A runs ' + await fuelRel(a));
    await lib.openTab(a, 'settings');
    await useCloudForm(a, '#cloud-form [data-action="cloud-signup"]');
    await rest(world);
    need(world.cloud.paths(FUEL_DAYS).length === Object.keys(fuelState.diary).length, 'the account holds ' + world.cloud.paths(FUEL_DAYS).length + ' days');
    await lib.openTab(a, 'food');
    const b = await openFuel(B);
    need((await fuelRel(b)) === R, 'B runs ' + await fuelRel(b));
    need((await F.screen(b)) === 'welcome', 'B is not at Welcome');
    await b.click('[data-action="fuel-signin"]');
    await b.waitForSelector('#sheet:not([hidden]) #cloud-form');
    await useCloudForm(b);
    await rest(world);
    need((await F.screen(b)) === 'food', 'B shows ' + await F.screen(b));
    fsame(travels(await F.live(b)), travels(await F.live(a)), 'B against A');
    return world.cloud.paths(FUEL_DAYS).length + ' days in the account; A and B hold the same';
  });
  return ok ? world : (await closeWorld(world), null);
}
async function closeWorld(world) { for (const p of world.phones) await p.close().catch(() => {}); }

// B logs a food onto tomorrow (its › arrow) and copies today's Breakfast to tomorrow (the meal menu).
async function bWritesTomorrow(world) {
  const b = world.B.fuel, breakfast = ((await F.live(b)).diary[TODAY] || []).filter((e) => e.meal === 0).length;
  await F.gotoTomorrow(b);
  await F.quickAdd(b, 1, 'Planned on B', 420, 30, 40, 12);
  await tapDay(b, 0, 'Today');
  await b.click('[data-action="food-meal-menu"][data-meal="0"]');
  await b.waitForSelector('#sheet:not([hidden]) [data-action="food-copy-tomorrow"]');
  await b.click('#sheet [data-action="food-copy-tomorrow"]');
  const said = await F.toast(b, /Copied/);
  await rest(world);
  return { breakfast, said };
}

async function mixedRun(browser, bFirst) {
  const L = '3 cloud, ' + (bFirst ? 'B writes tomorrow first' : 'A writes today first');
  const step = (t, fn) => check(L, t, fn);
  const world = await account(browser, L);
  if (!world) return;
  const { cloud, A, B } = world;
  const a = () => A.fuel, b = () => B.fuel;
  const a0 = await F.live(a()), firstDiary = a0.diary;
  let bText = null, bList = null, aTodayId = null, mark0 = cloud.mark();

  const aLogsToday = () => step('A logs a food on today; B gets it' + (bFirst ? ' and keeps its tomorrow; the account\'s tomorrow is still B\'s text' : ''), async () => {
    const mark = cloud.mark(), bTomorrow = (await F.live(b())).diary[TOMORROW] || null;
    need((await F.readDay(a())).date === TODAY, 'A does not show today');
    await F.quickAdd(a(), 3, 'Logged on A', 150, 5, 20, 5);
    await rest(world);
    const st = await F.live(a());
    aTodayId = idOf(st.diary, TODAY, 'Logged on A');
    need(aTodayId, 'the food is not on A\'s today');
    const ws = cloud.writes({ who: 'A', from: mark });
    need(ws.some((x) => x.path === dayPath(TODAY) && x.state === 'applied') && ws.every((x) => FUEL_PATH.test(x.path) && x.path !== dayPath(TOMORROW)), 'A wrote ' + writesText(ws));
    need(ids(dayOfCloud(cloud, TODAY)).includes(aTodayId), 'the account\'s today does not hold it');
    need(ids((await F.live(b())).diary[TODAY]).includes(aTodayId), 'B did not get it');
    if (bFirst) {
      fsame((await F.live(b())).diary[TOMORROW], bTomorrow, 'B\'s tomorrow');
      need(cloud.text(dayPath(TOMORROW)) === bText, 'the account\'s ' + TOMORROW + ' changed');
    }
    return 'A wrote ' + writesText(ws);
  });

  const bTomorrowSteps = async () => {
    let mark = cloud.mark(), aWas = null;
    const ok = await step('B logs a food onto tomorrow and copies today\'s Breakfast to it: the account holds fuelDays/' + TOMORROW + ' exactly as B stored it', async () => {
      aWas = await storedLog(a(), 'A');
      const { breakfast, said } = await bWritesTomorrow(world);
      need(said === 'Copied ' + breakfast + ' foods to tomorrow', 'the toast reads "' + said + '"');
      bList = (await storedLog(b(), 'B')).diary[TOMORROW];
      need(bList && bList.length === breakfast + 1 && bList[0].name === 'Planned on B', 'B\'s tomorrow holds ' + JSON.stringify(ids(bList)));
      fsame(dayOfCloud(cloud, TOMORROW), bList, 'the account\'s ' + TOMORROW);
      const last = cloud.writes({ who: 'B', from: mark }).filter((x) => x.path === dayPath(TOMORROW) && x.state === 'applied').pop();
      bText = cloud.text(dayPath(TOMORROW));
      need(last && last.json === bText, 'the account\'s ' + TOMORROW + ' is not the text B last wrote');
      need(cloud.writes({ from: mark }).every((x) => FUEL_PATH.test(x.path)), 'something was written outside meta/fuel and fuelDays');
      return bList.length + ' entries; B wrote ' + writesText(cloud.writes({ who: 'B', from: mark }));
    });
    if (!ok) return false;
    await step('A (' + PUB.v + ') takes tomorrow in as it is and writes nothing for it; the rest of its food log stays as it was (only when a saved food was last used may change); A still shows today', async () => {
      const st = await storedLog(a(), 'A');
      fsame(st.diary[TOMORROW], bList, 'A\'s ' + TOMORROW);
      fsame(withoutDay(st.diary, TOMORROW), withoutDay((await storedLog(b(), 'B')).diary, TOMORROW), 'A\'s other days against B\'s');
      const ws = cloud.writes({ who: 'A', from: mark });
      need(!ws.some((x) => x.path === dayPath(TOMORROW)), 'A wrote ' + writesText(ws));
      need(cloud.text(dayPath(TOMORROW)) === bText, 'the account\'s ' + TOMORROW + ' changed');
      const d = await F.readDay(a());
      need(d.date === TODAY && d.label === 'Today', 'A shows ' + d.date + ' (' + d.label + ')');
      fsame(withoutDay(st.diary, TOMORROW), withoutDay(aWas.diary, TOMORROW), 'A\'s other days against what A held before');
      fsame(besidesDays(st), besidesDays(aWas), 'A\'s food log besides the days, against what A held before');
      return 'A wrote ' + writesText(ws);
    });
    mark = cloud.mark();
    await step('A started again on ' + PUB.v + ' with tomorrow stored: keeps it, opens on today\'s entries, sends nothing for it', async () => {
      await closeFuel(A);
      const page = await openFuel(A);
      await rest(world);
      const st = await storedLog(page, 'A');
      fsame(st.diary[TOMORROW], bList, 'A\'s ' + TOMORROW);
      await lib.openTab(page, 'food');
      const d = await F.readDay(page);
      need(d.date === TODAY, 'A opens on ' + d.date);
      same((await rowIds(page)).sort(), ids(st.diary[TODAY]).sort(), 'today\'s entries on A');
      const ws = cloud.writes({ who: 'A', from: mark });
      need(!ws.some((x) => x.path === dayPath(TOMORROW)), 'A wrote ' + writesText(ws));
      need(cloud.text(dayPath(TOMORROW)) === bText, 'the account\'s ' + TOMORROW + ' changed');
      return d.entries + ' entries on today; A wrote ' + writesText(ws);
    });
    return true;
  };

  if (bFirst) { if (!(await bTomorrowSteps())) return closeWorld(world); await aLogsToday(); }
  else { await aLogsToday(); if (!(await bTomorrowSteps())) return closeWorld(world); }

  let aMorningId = null;
  await step('A is put away in the evening and opened the next morning: Today shows B\'s entries of ' + TOMORROW + ', and A sends nothing', async () => {
    const mark = cloud.mark();
    await F.hide(a());
    await a().clock.setSystemTime(NOW + 14 * 3600e3);   // 7:40 the next morning
    await F.show(a());
    await a().waitForFunction((d) => window.__overloadFood._.fu.drawn === d, TOMORROW, { timeout: 8000 }).catch(() => {});
    const d = await F.readDay(a());
    need(d.date === TOMORROW && d.label === 'Today', 'A shows ' + d.date + ' (' + d.label + ')');
    same((await rowIds(a())).sort(), ids(bList).sort(), 'the entries on A\'s Today');
    await rest(world);
    const ws = cloud.writes({ who: 'A', from: mark });
    need(!ws.length, 'A wrote ' + writesText(ws));
    need(cloud.text(dayPath(TOMORROW)) === bText, 'the account\'s ' + TOMORROW + ' changed');
    return d.entries + ' entries, ' + d.kcal + ' kcal';
  });
  await step('A logs a food on its new today: the account\'s ' + TOMORROW + ' holds B\'s entries and A\'s; B shows them all on Tomorrow', async () => {
    await F.quickAdd(a(), 2, 'Morning on A', 300, 20, 30, 10);
    await rest(world);
    aMorningId = idOf((await F.live(a())).diary, TOMORROW, 'Morning on A');
    need(aMorningId, 'the food is not on A\'s ' + TOMORROW);
    const inCloud = dayOfCloud(cloud, TOMORROW);
    same(ids(inCloud).sort(), ids(bList).concat([aMorningId]).sort(), 'the account\'s ' + TOMORROW);
    bList.forEach((e) => fsame(inCloud.find((x) => x.id === e.id), e, 'B\'s entry ' + e.id + ' in the account'));
    fsame((await F.live(b())).diary[TOMORROW], inCloud, 'B\'s ' + TOMORROW);
    await F.gotoTomorrow(b());
    const d = await F.readDay(b());
    need(d.date === TOMORROW && d.entries === bList.length + 1, 'B\'s Tomorrow reads ' + JSON.stringify(d).slice(0, 160));
    return d.entries + ' entries on B\'s Tomorrow';
  });
  await step('nothing is lost: both phones and the account hold A\'s food log as it was, with every entry either phone logged (only when a saved food was last used may change)', async () => {
    const sa = await storedLog(a(), 'A'), sb = await storedLog(b(), 'B'), sc = coreAndDays(cloud);
    fsame(travels(sb), travels(sa), 'B against A');
    fsame(sc.diary, sa.diary, 'the account\'s days against A\'s');
    fsame(sc.food, sa.food, 'the account\'s foods against A\'s');
    const want = allIds(firstDiary).concat([TODAY + '/' + aTodayId], ids(bList).map((i) => TOMORROW + '/' + i), [TOMORROW + '/' + aMorningId]);
    const have = new Set(allIds(sa.diary)), missing = want.filter((x) => !have.has(x));
    need(!missing.length, 'missing: ' + missing.slice(0, 5).join(', '));
    need(have.size === want.length, have.size + ' entries, expected ' + want.length);
    need(cloud.writes({ from: mark0 }).every((x) => x.state === 'applied' && FUEL_PATH.test(x.path)), 'a write was refused, lost, or outside Fuel\'s places');
    need(!cloud.writes({ from: mark0 }).some((x) => x.type === 'delete'), 'something was deleted: ' + writesText(cloud.writes({ from: mark0 }).filter((x) => x.type === 'delete')));
    // Every entry as it was at the start, beside the new ones; and all the rest of A's food log, on A, B and the account.
    const two = (diary) => withoutDay(withoutDay(diary, TODAY), TOMORROW);
    fsame(two(sa.diary), two(firstDiary), 'the days but today and ' + TOMORROW + ', against A\'s at the start');
    fsame((sa.diary[TODAY] || []).filter((e) => e.id !== aTodayId), firstDiary[TODAY], 'today but A\'s new entry, against A\'s at the start');
    fsame((sa.diary[TOMORROW] || []).filter((e) => e.id !== aMorningId), bList, TOMORROW + ' but A\'s new entry, against B\'s');
    const off = [['A', sa], ['B', sb], ['the account', sc]].map(([who, st]) => { const d = F.diff(besidesDays(st), besidesDays(a0)); return d ? who + ' at ' + d : ''; }).filter(Boolean);
    need(!off.length, 'besides the days, against A\'s food log at the start, these differ: ' + off.join('; '));
    return want.length.toLocaleString('en-US') + ' entries on ' + Object.keys(sa.diary).length + ' days, everywhere';
  });
  for (const p of [A, B]) { const e = F.problems(p); run.say(!e.length, L, 'no page errors, no console errors on ' + p.name, e.join(' | ').slice(0, 400)); }
  await closeWorld(world);
}

// ---------------------------------------------------------------------------
// 4. More: a phone signed in on P takes the tree; the hand-over text across releases
// ---------------------------------------------------------------------------
async function signedInUpdate(browser) {
  const L = '4 signed in on ' + PUB.v + ', takes ' + R;
  const step = (t, fn) => check(L, t, fn);
  const world = await account(browser, L);
  if (!world) return;
  const { cloud, A, B } = world;
  let bList = null;
  await step('B logs onto tomorrow; A (' + PUB.v + ') takes it in', async () => {
    await bWritesTomorrow(world);
    bList = (await storedLog(B.fuel, 'B')).diary[TOMORROW];
    fsame((await storedLog(A.fuel, 'A')).diary[TOMORROW], bList, 'A\'s ' + TOMORROW);
    return bList.length + ' entries on ' + TOMORROW;
  });
  // The phone is opened once more on P first, as a phone is between two releases. P's start drops the mark of a
  // first link still to be made (fuel.backup's linking) once the sync note names that account; that is P's own doing,
  // and from then on the stored keys are what P leaves.
  await step('A started again on ' + PUB.v + ': nothing is sent; only fuel.backup may lose its "linking" mark, now that the sync note names the account', async () => {
    const was = await lib.readStorage(A.fuel), mark = cloud.mark();
    await closeFuel(A);
    const page = await openFuel(A);
    await rest(world);
    const now = await lib.readStorage(page), diff = changedKeys(was, now);
    need(!cloud.writes({ who: 'A', from: mark }).length, 'A wrote ' + writesText(cloud.writes({ who: 'A', from: mark })));
    need(diff.every((k) => k === 'fuel.backup'), 'changed: ' + changedText(was, now));
    if (diff.length) {
      const a = JSON.parse(was['fuel.backup']), b = JSON.parse(now['fuel.backup']), note = JSON.parse(now['fuel.sync.v1'] || 'null');
      need(note && a.linking === note.uid && !('linking' in b), 'fuel.backup changed: ' + changedText(was, now));
      delete a.linking;
      same(b, a, 'the rest of fuel.backup');
    }
    return diff.length ? 'fuel.backup lost "linking": ' + JSON.parse(was['fuel.backup']).linking : 'nothing changed';
  });
  const before = { storage: await lib.readStorage(A.fuel), note: await lib.readStorageText(A.fuel, 'fuel.sync.v1'), docs: JSON.stringify(cloud.snapshot('users/U1')) };
  const mark = cloud.mark();
  let page = null;
  await step('A takes ' + R + ' (a cold start on its files): still signed in, nothing is sent again or deleted, the account byte for byte', async () => {
    await closeFuel(A);
    A.tree = TREES.tree;
    page = await openFuel(A);
    need((await fuelRel(page)) === R, 'A runs ' + await fuelRel(page));
    await rest(world);
    need(await page.evaluate(() => !!(window.__overloadSync.user && window.__overloadSync.user.email)), 'A is not signed in any more');
    const ws = cloud.writes({ who: 'A', from: mark });
    need(!ws.length, 'A wrote ' + writesText(ws));
    need(JSON.stringify(cloud.snapshot('users/U1')) === before.docs, 'the account changed');
    return 'signed in as ' + await page.evaluate(() => window.__overloadSync.user.email) + '; nothing written';
  });
  await step('A\'s stored food log, its sync note and every other stored key are byte for byte what ' + PUB.v + ' left; › shows B\'s tomorrow', async () => {
    need(before.note, PUB.v + ' left no sync note (the check proves nothing)');
    const now = await lib.readStorage(page), diff = changedKeys(before.storage, now);
    need(!diff.length, 'changed: ' + changedText(before.storage, now));
    await F.gotoTomorrow(page);
    same((await rowIds(page)).sort(), ids(bList).sort(), 'A\'s Tomorrow');
    return before.note.length.toLocaleString('en-US') + ' characters of note';
  });
  await step('A, now on ' + R + ', logs onto tomorrow too: B gets it, B\'s entries stay', async () => {
    const m = cloud.mark();
    await F.quickAdd(page, 3, 'Planned on A', 200, 10, 20, 8);
    await rest(world);
    const inCloud = dayOfCloud(cloud, TOMORROW), aId = idOf((await F.live(page)).diary, TOMORROW, 'Planned on A');
    need(aId, 'the food is not on A\'s tomorrow');
    same(ids(inCloud).sort(), ids(bList).concat([aId]).sort(), 'the account\'s ' + TOMORROW);
    fsame((await F.live(B.fuel)).diary[TOMORROW], inCloud, 'B\'s ' + TOMORROW);
    need(cloud.writes({ from: m }).every((x) => x.state === 'applied' && FUEL_PATH.test(x.path) && x.type === 'set'), 'writes: ' + writesText(cloud.writes({ from: m })));
    bList.forEach((e) => fsame(inCloud.find((x) => x.id === e.id), e, 'B\'s entry ' + e.id + ' in the account'));
    return writesText(cloud.writes({ from: m }));
  });
  for (const p of [A, B]) { const e = F.problems(p); run.say(!e.length, L, 'no page errors, no console errors on ' + p.name, e.join(' | ').slice(0, 400)); }
  await closeWorld(world);
}

// Overload hands its old food log to Fuel by a text (Copy my food log, then Paste from Overload). The two apps are
// two Home Screen apps that update on their own: Overload on one release, Fuel on the other, either way round.
async function handoverAcross(browser) {
  const L = '4 hand-over across releases';
  const step = (t, fn) => check(L, t, fn);
  const phones = [];
  const copyFrom = async (dir) => {
    const phone = await routedPhone(browser, 'Overload', dir, { clipboard: true });
    phones.push(phone);
    await lib.seedV28(phone.context, fx);
    const page = await lib.openApp(phone.context, ORIGIN + '/index.html');
    await page.evaluate(() => navigator.clipboard.writeText('nothing yet'));
    await page.click('#handover [data-action="handover-copy"]');
    await T.toast(page, /Food log copied|Could not copy/);
    const text = await page.evaluate(() => navigator.clipboard.readText());
    const rel = await page.evaluate(() => (window.__rel || {})['overload.js']);
    const e = phone.problems(); if (e.length) throw new Error('Overload ' + rel + ': ' + e.join(' | ').slice(0, 300));
    return { text, rel, payload: T.decodeFoodText(text).payload };
  };
  const pasteInto = async (dir, text) => {
    const phone = await routedPhone(browser, 'Fuel', dir, { clipboard: true });
    phones.push(phone);
    const page = await F.open(phone, { url: ORIGIN });
    need((await F.screen(page)) === 'welcome', 'Fuel is not at Welcome');
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await page.click('[data-action="fuel-paste"]');
    await F.toast(page, /Brought in/);
    const st = await storedLog(page, 'Fuel'), rel = await fuelRel(page);
    F.assertClean(phone, 'Fuel ' + rel);
    return { st, rel };
  };
  let fromP = null, fromR = null;
  const ok = await step('Overload ' + PUB.v + ' and Overload ' + R + ' hand over the same food log (only "from" and the time differ)', async () => {
    fromP = await copyFrom(TREES.pub); fromR = await copyFrom(TREES.tree);
    need(fromP.rel === PUB.v && fromR.rel === R, 'the copies ran ' + fromP.rel + ' and ' + fromR.rel);
    const strip = (p) => Object.assign({}, p, { from: null, madeAt: null });
    fsame(strip(fromR.payload), strip(fromP.payload), R + '\'s hand-over against ' + PUB.v + '\'s');
    need(fromP.payload.from === 'Overload ' + PUB.v && fromR.payload.from === 'Overload ' + R, 'from: ' + fromP.payload.from + ', ' + fromR.payload.from);
    return fromR.text.length.toLocaleString('en-US') + ' characters, ' + Object.keys(fromR.payload.diary).length + ' days';
  });
  if (ok) {
    await step('Fuel ' + PUB.v + ' brings in ' + R + '\'s text and Fuel ' + R + ' brings in ' + PUB.v + '\'s: the same food log, the one Overload had', async () => {
      const inP = await pasteInto(TREES.pub, fromR.text), inR = await pasteInto(TREES.tree, fromP.text);
      need(inP.rel === PUB.v && inR.rel === R, 'the Fuel phones ran ' + inP.rel + ' and ' + inR.rel);
      fsame(travels(inR.st), travels(inP.st), 'Fuel ' + R + ' against Fuel ' + PUB.v);
      fsame(inP.st.diary, fx.state.diary, 'the days against Overload\'s');
      fsame(inP.st.food.foods, fx.state.food.foods, 'the saved foods against Overload\'s');
      need(inP.st.moved && inP.st.moved.from === 'Overload ' + R && inR.st.moved && inR.st.moved.from === 'Overload ' + PUB.v, 'moved: ' + JSON.stringify([inP.st.moved, inR.st.moved]));
      return Object.keys(inP.st.diary).length + ' days on both';
    });
  }
  for (const p of phones) await p.close();
}

// ---------------------------------------------------------------------------
let TREES = null;
(async () => {
  if (!PUB) {
    console.log('# no published release below ' + R + ' (lib.COMMITS: ' + Object.keys(lib.COMMITS).join(', ') + '; origin/main as git has it here)');
    run.say(false, 'set-up', 'a published release below ' + R, 'there is none: nothing to update from');
    run.done();
    return;
  }
  console.log('# ' + PUB.v + ' (git ' + PUB.commit + ') -> ' + R + ' (' + lib.REPO + ')');
  const pubDir = lib.gitTree(PUB.commit), pubRel = lib.treeRelease(pubDir);
  if (pubRel !== PUB.v) { run.say(false, 'set-up', 'git ' + PUB.commit + ' is release ' + PUB.v, 'it says ' + pubRel); run.done(); return; }
  if (!fs.existsSync(path.join(pubDir, 'fuel', 'sw.js'))) { run.say(false, 'set-up', PUB.v + ' has Fuel', 'it has no fuel/sw.js: these steps are for a phone that has both apps'); run.done(); return; }
  TREES = { pub: lib.markRelease(pubDir, PUB.v), tree: lib.markRelease(lib.copyTree(lib.REPO), R) };
  const stopped = (label) => (e) => run.say(false, label, 'the run stopped', String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '));
  const site = await lib.startSite(PORT);
  const browser = await lib.launch({ sealed: true });
  try {
    if (want('overload') || want('fuel')) {
      const w = sealedWorld(site, browser, TREES);
      console.log('# caches ' + [w.CP.overload, w.CP.fuel].join(', ') + ' -> ' + [w.CR.overload, w.CR.fuel].join(', ') + '; ports ' + PORT + ' and ' + (PORT + 1));
      if (want('overload')) {
        await overloadOpen(w).catch(stopped('1 Overload, open'));
        await overloadClosed(w).catch(stopped('1 Overload, closed'));
        await overloadMidWorkout(w).catch(stopped('1 Overload, mid-workout'));
      }
      if (want('fuel')) { await fuelOpen(w).catch(stopped('2 Fuel')); await fuelClosed(w).catch(stopped('2 Fuel, closed')); }
    }
    if (want('cloud')) { await mixedRun(browser, true).catch(stopped('3 cloud, B writes tomorrow first')); await mixedRun(browser, false).catch(stopped('3 cloud, A writes today first')); }
    if (want('more')) { await signedInUpdate(browser).catch(stopped('4 signed in')); await handoverAcross(browser).catch(stopped('4 hand-over across releases')); }
  } finally {
    await browser.close();
    await site.stop();
  }
  run.done();
})().catch((e) => { console.error(e); process.exit(1); });

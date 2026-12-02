#!/usr/bin/env node
/* Fuel (the tree's release, 3.0 on): the start-up rescue in fuel/index.html.
 *
 *   node tests/fuel-rescue.js [--port=8427]
 *
 * The tree's release (REL below: VERSION in fuel/fuel.js, which must match overload.js) and cache names (fuel/sw.js,
 * sw.js) are read from the tree; every other number is placed from them. At 3.1, NEXT is 3.2 and NEXT2 3.3.
 * The rescue runs when the page arrived but fuel.js did not. The test serves the repo's own page as "the next
 * release" (every ?v=REL turned into a later number), lets fuel.js of that release fail, and puts stored
 * copies into Cache Storage by hand, as Fuel's service worker would have left them:
 *   - an older release with the same first number (the tree's own REL for a NEXT page, in the tree's cache) is
 *     started from the stored copies: every script (the shared icon set too) and both stylesheets, nothing asked
 *     of the network under the old names;
 *   - of two older releases the newer one is used;
 *   - never used: a release with another first number, a newer release, and copies kept in a cache that is
 *     not Fuel's (overload-…). The page then says "Fuel did not finish starting", and that what was logged
 *     is still on the phone when there is data (and only then).
 * Nothing is written to the repo: the changed page is answered from memory. Prints one PASS/FAIL line per
 * check and exits 1 if anything failed.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const F = require('./fuel-common');

const args = F.args();
const PORT = Number(args.port) || 8427;
const run = F.runner('fuel-rescue');
const { need, same } = run;
const fx = lib.loadFixture('v28-state');
const read = (f) => fs.readFileSync(path.join(lib.REPO, f), 'utf8');
const HTML = read('fuel/index.html');

// The tree's release and cache names, read from the tree (never assumed). The rescue tells offline copies apart
// by their prefix (fuel-…) and the release in their "installed" entry; the cache numbers are placed below and
// above the tree's as a phone would have them.
const REL = lib.treeRelease(lib.REPO, 'fuel');
if (!/^\d+\.\d+$/.test(REL) || REL !== lib.treeRelease(lib.REPO)) throw new Error('the tree\'s release: fuel/fuel.js says ' + REL + ', overload.js ' + lib.treeRelease(lib.REPO));
const CACHES = lib.treeCaches(lib.REPO), FUEL_NO = lib.cacheNumber(CACHES.fuel), TRAIN_CACHE = CACHES.overload;
if (!/^fuel-v\d+$/.test(CACHES.fuel || '') || !/^overload-v\d+$/.test(TRAIN_CACHE || '')) throw new Error('the cache names of the tree: ' + JSON.stringify(CACHES));
const fuelCache = (n) => 'fuel-v' + (FUEL_NO + n);   // fuelCache(0) is the tree's own (CACHE in fuel/sw.js)
const NEXT = lib.releaseAfter(REL), NEXT2 = lib.releaseAfter(REL, 2);   // later releases, same first number
const OTHER_MAJOR = (Number(REL.split('.')[0]) - 1) + '.9';   // a release with another first number: 2.9 for a 3.x tree
const esc = (v) => v.replace(/\./g, '\\.');

function pageOf(v) {
  const at = [...HTML.matchAll(/\?v=([^"'&#\s]*)/g)].map((m) => m[1]);
  if (!at.length || at.some((x) => x !== REL)) throw new Error('fuel/index.html is not all at ?v=' + REL + ' (the tree\'s release): ' + [...new Set(at)].join(', '));
  return HTML.split('?v=' + REL).join('?v=' + v);
}
pageOf(REL);   // at once, not first inside a route handler: the page must be all at the tree's release
// What Fuel's worker would have stored for a release: its scripts and stylesheets, each marked so the test
// can tell a stored copy from one the server gave.
function stored(cache, v) {
  const js = 'text/javascript', css = 'text/css', at = (u) => ({ cache, url: u + '?v=' + v });
  return [
    Object.assign(at('/fuel/backup.js'), { type: js, body: read('fuel/backup.js') }),
    Object.assign(at('/fuel/fuel.js'), { type: js, body: read('fuel/fuel.js') + '\nwindow.__rescued = ' + JSON.stringify(v + ' from ' + cache) + ';\n' }),
    Object.assign(at('/fuel/food.js'), { type: js, body: read('fuel/food.js') }),
    Object.assign(at('/fuel/sync.js'), { type: js, body: 'window.__rescuedSync = ' + JSON.stringify(v) + ';\n' }),
    Object.assign(at('/shared/icons.js'), { type: js, body: read('shared/icons.js') + '\nwindow.__rescuedIcons = ' + JSON.stringify(v) + ';\n' }),
    Object.assign(at('/shared/ui.css'), { type: css, body: read('shared/ui.css') + '\nbody { --stored-styles: ' + JSON.stringify(v) + '; }\n' }),
    Object.assign(at('/fuel/fuel.css'), { type: css, body: read('fuel/fuel.css') + '\nbody { --stored-fuel-css: ' + JSON.stringify(v) + '; }\n' }),
    // The entry fuel/sw.js writes last when an install finished, naming the release: the rescue uses no other cache.
    { cache, url: '/fuel/installed', type: 'text/plain', body: v }
  ];
}

// A phone that gets the page of release `v`, cannot get that release's fuel.js, and has `entries` in Cache Storage.
async function scene(browser, server, v, entries, seedData) {
  const phone = await lib.newPhone(browser, { now: fx.meta.now, timezoneId: fx.meta.tz });
  phone.asked = [];
  phone.context.on('request', (r) => phone.asked.push(r.url().replace(server.url, '')));
  await phone.context.route('**/fuel/blank.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' }));
  await phone.context.route('**/fuel/index.html', (r) => r.fulfill({ contentType: 'text/html', body: pageOf(v) }));
  await phone.context.route('**/fuel/fuel.js?v=' + v, (r) => r.abort());
  if (seedData) await lib.seedStorage(phone.context, { 'fuel.state.v1': F.fuelStateFrom(fx.state) });
  const blank = await phone.context.newPage();
  await blank.goto(server.url + '/fuel/blank.html');
  await blank.evaluate(async (list) => { for (const e of list) { const c = await caches.open(e.cache); await c.put(e.url, new Response(e.body, { headers: { 'Content-Type': e.type } })); } }, entries);
  await blank.close();
  phone.asked.length = 0;
  const page = await phone.context.newPage();
  await page.goto(server.url + '/fuel/index.html', { waitUntil: 'load' });
  return { phone, page };
}
// The errors this scene must have and no others: this release's fuel.js did not load, so its food.js found no
// host (and sync.js, where it exists, may complain the same way).
function onlyExpected(phone, v) {
  return F.problems(phone).filter((t) => !(new RegExp('fuel\\.js\\?v=' + v.replace('.', '\\.')).test(t) || /Cannot read properties of undefined|undefined is not an object|__overload/.test(t)));
}
const note = (page) => F.text(page, '#boot-note');

(async () => {
  const server = await lib.startServer(lib.REPO, PORT);
  const browser = await lib.launch();
  try {
    await run.step('an older release, same first number', 'is started from the stored copies, with the data', async () => {
      const decoys = stored('fuel-v0', OTHER_MAJOR).concat(stored(TRAIN_CACHE, REL).map((e) => Object.assign({}, e, { body: e.body.replace('from ' + TRAIN_CACHE, 'from the wrong cache') })));
      const { phone, page } = await scene(browser, server, NEXT, stored(fuelCache(0), REL).concat(decoys), true);
      try {
        await page.waitForFunction(() => !!window.__overload && !!window.__overloadFood, null, { timeout: 15000 });
        const got = await page.evaluate(() => ({ from: window.__rescued, sync: window.__rescuedSync, icons: window.__rescuedIcons, backup: !!window.__overloadBackup,
          css: [getComputedStyle(document.body).getPropertyValue('--stored-styles').trim(), getComputedStyle(document.body).getPropertyValue('--stored-fuel-css').trim()],
          blobs: [...document.querySelectorAll('script[src^="blob:"]')].length, note: !!document.querySelector('#boot-note') }));
        need(got.from === REL + ' from ' + fuelCache(0), 'fuel.js ran from ' + got.from + ', expected ' + REL + ' from ' + fuelCache(0));
        same([got.sync, got.icons, got.backup, got.css, got.blobs, got.note], [REL, REL, true, ['"' + REL + '"', '"' + REL + '"'], 5, false], 'what the rescue started');
        const day = await F.readDay(page);
        need((await F.screen(page)) === 'food' && day.kcalLine === fx.facts.foodDays[0].kcalLine && day.entries === fx.facts.foodDays[0].entries, 'the diary shows ' + JSON.stringify(day).slice(0, 120));
        const old = phone.asked.filter((u) => new RegExp('[?&]v=(' + esc(REL) + '|' + esc(OTHER_MAJOR) + ')(?![\\d.])').test(u));
        need(!old.length, 'the network was asked for old files: ' + old.join(', '));
        // and the rescued app works: the food list (asked for from the page's address) and a quick add
        await F.quickAdd(page, 3, 'Apple', 95, 0, 25, 0);
        need((await F.stored(page)).diary[fx.meta.today].length === fx.facts.foodDays[0].entries + 1, 'the rescued app did not save');
        need(phone.asked.includes('/data/foods.json?db=5'), 'the rescued food.js did not ask for the food list one folder up');
        const bad = onlyExpected(phone, NEXT);
        need(!bad.length, 'other errors: ' + bad.join(' | '));
        return 'the ' + NEXT + ' page ran ' + got.from + '; ' + day.kcalLine;
      } finally { await phone.close(); }
    });

    await run.step('two older releases', 'the newer one is used', async () => {
      const { phone, page } = await scene(browser, server, NEXT2, stored(fuelCache(0), REL).concat(stored(fuelCache(1), NEXT)), false);
      try {
        await page.waitForFunction(() => !!window.__overload && !!window.__overloadFood, null, { timeout: 15000 });
        const from = await page.evaluate(() => window.__rescued);
        need(from === NEXT + ' from ' + fuelCache(1), 'fuel.js ran from ' + from + ', expected ' + NEXT + ' from ' + fuelCache(1));
        need((await F.screen(page)) === 'welcome' && /Welcome to Fuel/.test(await F.text(page, '#app')), 'no Welcome after the rescue');
        return from;
      } finally { await phone.close(); }
    });

    for (const [what, v, entries, data, said] of [
      ['a release with another first number', REL, stored('fuel-v0', OTHER_MAJOR), true, true],
      ['a newer release', NEXT, stored(fuelCache(2), NEXT2), false, false],
      ['copies in the training app\'s cache', NEXT, stored(TRAIN_CACHE, REL), true, true],
      ['nothing stored', NEXT, [], false, false]
    ]) {
      await run.step(what, 'is not used: the page says it did not start' + (said ? ', and that the data is still there' : ''), async () => {
        const { phone, page } = await scene(browser, server, v, entries, data);
        try {
          await page.waitForSelector('#boot-note', { timeout: 10000 });
          await lib.sleep(600);
          const t = await note(page);
          need(/^Fuel did not finish starting\./.test(t) && /Close the app and open it again where there is signal or Wi-Fi\./.test(t), 'the note reads ' + t);
          need(/Everything you logged is still on this phone/.test(t) === said, 'the note reads ' + t);
          need(await page.evaluate(() => !window.__overload && !window.__rescued && !document.querySelector('script[src^="blob:"]')), 'something was started');
          if (data) need((await lib.readStorageText(page, 'fuel.state.v1')) === JSON.stringify(F.fuelStateFrom(fx.state)), 'the stored data changed');
          const bad = onlyExpected(phone, v);
          need(!bad.length, 'other errors: ' + bad.join(' | '));
          return t.slice(0, 80);
        } finally { await phone.close(); }
      });
    }
  } catch (e) {
    run.say(false, 'fuel-rescue', 'the run stopped', String((e && e.stack) || e).split('\n').slice(0, 3).join(' '));
  } finally {
    await browser.close();
    await server.stop();
  }
  run.done();
})();

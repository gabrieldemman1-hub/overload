#!/usr/bin/env node
/* Fuel, the diet app's shell: a first start, a day of ordinary use, a reload. The tree's release is read from the
 * tree (VERSION in overload.js; fuel/fuel.js must say the same), never assumed: Settings shows it, and it is the
 * release the page loads its files under (every ?v= of fuel/index.html).
 *
 *   node tests/fuel-shell.js [--port=8421]
 *
 * A phone with nothing stored (no Overload data either), the clock at the fixtures' "now":
 *   - the first start shows Welcome and stores nothing; Start fresh gives an empty diary;
 *   - a food added by search (the built-in list is fetched from ../data/foods.json), one by Quick add, an
 *     amount edited, a food dragged to another meal, an entry deleted, a meal saved, the barcode reader's
 *     files found one folder up;
 *   - targets, body weight and units, the theme, the Trends screen;
 *   - after a reload everything is still there;
 *   - window.__overload offers exactly what the spec lists (and startedWithData, for cloud sync) and food.js started on it;
 *   - the saved state has the shape of SPEC section 2 and no exercises field;
 *   - nothing was written under any overload.* name; no page error and no console error.
 * A second phone, with a food log, logs onto tomorrow (3.1: Today goes one day ahead, no further):
 *   - on today the Next day arrow is enabled, on tomorrow it is disabled and the label reads "Tomorrow"; nothing
 *     goes further; the label and the Previous day arrow go back to Today;
 *   - tomorrow's empty day offers "Copy today" and copies today onto it; its totals, gauge and macros are its own;
 *   - a favorite, Quick add, a saved meal and a barcode go to tomorrow from the Add sheet, whose titles say
 *     " · Tomorrow" and whose line says "Added to tomorrow:"; a food dragged to another meal, and one removed, too;
 *   - the meal menu on tomorrow offers "Copy today’s Breakfast" and "Copy to today"; on today "Copy to tomorrow",
 *     with the toast "Copied 2 foods to tomorrow";
 *   - tomorrow's foods are kept like any day's (a reload shows them), nothing goes under overload.*, no error.
 * Prints one PASS/FAIL line per check and exits 1 if anything failed.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');
const F = require('./fuel-common');

const args = F.args();
const PORT = Number(args.port) || 8421;
const run = F.runner('fuel-shell');
const { need, same } = run;
const fx = lib.loadFixture('v28-state');   // only for its clock: "today" is 2026-11-21 in America/Los_Angeles
const TODAY = fx.meta.today;
// The release both apps are at, as the tree says it (bump.sh keeps overload.js and fuel/fuel.js on one number).
const RELEASE = lib.treeRelease(lib.REPO);

// ---------------------------------------------------------------------------
// Tomorrow: a phone with a food log (today, yesterday, a favorite, a food with a barcode, a saved meal)
// ---------------------------------------------------------------------------
const plusDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const TOMORROW = plusDays(TODAY, 1), YESTERDAY = plusDays(TODAY, -1);
const BARCODE = '4006381333931';
function tomorrowState() {
  const e = (id, meal, name, kcal, p, c, f) => ({ id, food: null, meal, qty: null, unit: null, amt: '', name, brand: '', kcal, p, c, f, at: fx.meta.now - 3600000 + meal * 10 + id.length });
  return { v: 1, app: 'fuel', settings: { units: 'lb', theme: 'dark' },
    food: { targets: { kcal: 2200, protein: 160, carbs: 250, fat: 70 },
      foods: {
        u1001: { id: 'u1001', src: 'usda', name: 'Oats, rolled, dry', brand: '', n: { kcal: 379, p: 13.2, c: 67.7, f: 6.5 }, serving: null, servings: [['1 cup', 81]], fav: true, used: fx.meta.now - 86400000, last: { qty: 0.5, unit: 's0' } },
        ['b' + BARCODE]: { id: 'b' + BARCODE, src: 'custom', name: 'Protein bar', brand: 'Test', barcode: BARCODE, n: null, serving: { label: '1 bar', g: null, n: { kcal: 200, p: 20, c: 22, f: 7 } }, servings: [], used: fx.meta.now - 2 * 86400000 }
      },
      meals: { m1: { id: 'm1', name: 'Eggs and toast', items: [
        { food: null, qty: null, unit: null, amt: '', name: 'Eggs', brand: '', kcal: 180, p: 12, c: 1, f: 13 },
        { food: null, qty: null, unit: null, amt: '', name: 'Toast', brand: '', kcal: 120, p: 4, c: 22, f: 2 }] } } },
    diary: {
      [TODAY]: [e('t1', 0, 'Yogurt', 150, 15, 10, 5), e('t22', 0, 'Banana', 105, 1, 27, 0), e('t333', 1, 'Chicken wrap', 520, 35, 48, 18)],
      [YESTERDAY]: [e('y1', 2, 'Rice bowl', 640, 30, 90, 15)]
    },
    deleted: { food: {}, foods: {}, meals: {} }, bodyweight: [], moved: null };
}
const total = (list) => (list || []).reduce((t, e) => ({ kcal: t.kcal + e.kcal, p: t.p + e.p, c: t.c + e.c, f: t.f + e.f }), { kcal: 0, p: 0, c: 0, f: 0 });
const fmtK = (n) => Math.round(n).toLocaleString('en-US');
const fmtG = (n) => (n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));

async function tomorrowRun(browser, server) {
  const phone = await lib.newPhone(browser, { now: fx.meta.now, timezoneId: fx.meta.tz });
  await lib.seedStorage(phone.context, { 'fuel.state.v1': tomorrowState(), 'fuel.theme': 'dark', 'fuel.backup': { since: fx.meta.now - 3 * 864e5, lastExport: fx.meta.now - 864e5 } });
  const step = (title, fn) => run.step('tomorrow', title, fn);
  const page = await F.open(phone, server);
  const diary = async () => (await F.stored(page)).diary;
  const today0 = JSON.stringify(tomorrowState().diary[TODAY]);
  const todayKept = async () => need(JSON.stringify((await diary())[TODAY]) === today0, 'today\'s foods changed: ' + JSON.stringify((await diary())[TODAY]).slice(0, 200));
  const nextOff = () => page.evaluate(() => document.querySelector('[data-action="food-day"][data-d="1"]').disabled);
  const title = () => F.text(page, '#sheet .sheet-title h2');
  // Today's summary against a day's entries: the read-out, the gauge, the three macros.
  async function totalsOf(list) {
    const t = total(list), day = await F.readDay(page), gauge = await F.text(page, '.gauge-num');
    need(day.kcal === fmtK(t.kcal) && gauge === fmtK(Math.abs(2200 - t.kcal)), 'the summary reads ' + day.kcal + ' kcal, gauge ' + gauge + ', for ' + fmtK(t.kcal) + ' kcal logged');
    same([day.protein, day.carbs, day.fat], [fmtG(t.p) + ' / 160 g', fmtG(t.c) + ' / 250 g', fmtG(t.f) + ' / 70 g'], 'the macros');
    return fmtK(t.kcal) + ' kcal, gauge ' + gauge + ' left';
  }
  try {
    await step('on today the Next day arrow is enabled; tomorrow reads "Tomorrow", its arrow is disabled, nothing goes further; the label and ‹ go back to Today', async () => {
      let day = await F.readDay(page);
      need(day.date === TODAY && day.label === 'Today', 'the app opened on ' + JSON.stringify([day.date, day.label]));
      need(!(await nextOff()), 'the Next day arrow is disabled on today');
      await page.click('[data-action="food-day"][data-d="1"]');
      day = await F.readDay(page);
      need(day.date === TOMORROW && day.label === 'Tomorrow' && day.entries === 0 && day.kcal === '0', 'after Next: ' + JSON.stringify(day).slice(0, 200));
      need(await nextOff(), 'the Next day arrow is enabled on tomorrow');
      await page.evaluate(() => window.__overloadFood.click('food-day', { d: '1' }));   // what a tap on it would ask, were it enabled
      need((await F.readDay(page)).date === TOMORROW, 'the diary went past tomorrow');
      await page.click('[data-action="food-day"][data-d="0"]');
      need((await F.readDay(page)).label === 'Today', 'the label did not go back to Today');
      await page.click('[data-action="food-day"][data-d="1"]');
      await page.click('[data-action="food-day"][data-d="-1"]');
      day = await F.readDay(page);
      need(day.date === TODAY && day.label === 'Today' && !(await nextOff()), '‹ from tomorrow: ' + JSON.stringify([day.date, day.label]));
      await page.click('[data-action="food-day"][data-d="-1"]');
      need((await F.readDay(page)).label === 'Yesterday', 'the day before today is not "Yesterday"');
      return 'Today › Tomorrow (› off) · ‹ Today · ‹ Yesterday';
    });

    await step('tomorrow\'s empty day offers "Copy today · 3 foods · 775 kcal" and copies today onto it; its totals, gauge and macros are its own', async () => {
      await F.gotoTomorrow(page);
      need(await totalsOf([]), 'no summary');
      const btn = await F.text(page, '.f-copyday');
      need(btn === 'Copy today · 3 foods · 775 kcal', 'the button reads "' + btn + '"');
      await page.click('.f-copyday');
      const msg = await F.toast(page, /Copied/);
      need(msg === 'Copied 3 foods', 'the toast reads "' + msg + '"');
      const d = await diary(), list = d[TOMORROW] || [];
      same(list.map((x) => [x.name, x.meal, x.kcal]), d[TODAY].map((x) => [x.name, x.meal, x.kcal]), 'tomorrow\'s foods against today\'s');
      need(list.every((x) => !d[TODAY].some((y) => y.id === x.id)), 'a copy kept the id of today\'s entry');
      await todayKept();
      const day = await F.readDay(page);
      need(day.label === 'Tomorrow' && day.entries === 3, 'the screen reads ' + JSON.stringify([day.label, day.entries]));
      return msg + '; ' + await totalsOf(list);
    });

    await step('Add food on tomorrow: a favorite, Quick add, a saved meal and a barcode go to tomorrow; the titles say " · Tomorrow", the line "Added to tomorrow:"', async () => {
      await F.gotoTomorrow(page);
      await page.click('[data-action="food-add"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      const titles = [await title()];
      // a favorite: its amount sheet
      await page.click('#food-results [data-action="food-pick"][data-id="u1001"]');
      await page.waitForSelector('#food-preview .stat');
      titles.push(await title());
      await page.click('[data-action="food-save"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await F.afterAdd();
      const first = await F.text(page, '#food-added .grow');
      // Quick add
      await page.click('.f-addbtns [data-action="food-quick"]');
      await page.waitForSelector('#food-quick-form');
      titles.push(await title());
      await page.fill('#food-quick-form [name="name"]', 'Shake');
      await page.fill('#food-quick-form [name="kcal"]', '250');
      await page.fill('#food-quick-form [name="p"]', '30');
      await page.click('#food-quick-form button[type="submit"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await F.afterAdd();
      // a saved meal, into Dinner
      await page.click('#food-results [data-action="food-sm-open"][data-id="m1"]');
      await page.waitForSelector('[data-action="food-sm-log"]');
      await page.click('[data-action="food-sm-meal"][data-i="2"]');
      await page.click('[data-action="food-sm-log"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await F.afterAdd();
      // a barcode, typed in, into Snacks
      await page.evaluate((code) => { window.prompt = () => code; }, BARCODE);
      await page.click('.f-addbtns [data-action="food-scan"]');
      await page.waitForSelector('[data-action="food-type-code"]');
      await page.click('[data-action="food-type-code"]');
      await page.waitForSelector('#food-preview .stat');
      titles.push(await title());
      need((await F.text(page, '.f-food-name')) === 'Protein bar', 'the barcode found ' + (await F.text(page, '.f-food-name')));
      await page.click('[data-action="food-meal"][data-i="3"]');
      await page.click('[data-action="food-save"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await F.afterAdd();
      const added = await F.text(page, '#food-added .grow');
      same(titles, ['Add to Breakfast · Tomorrow', 'Add food · Tomorrow', 'Quick add · Tomorrow', 'Add food · Tomorrow'], 'the sheet titles');
      need(first === 'Added to tomorrow: Oats, rolled, dry', 'after the first food the line reads "' + first + '"');
      need(added === 'Added to tomorrow: Protein bar (Snacks) · Eggs and toast (Dinner) · Shake · Oats, rolled, dry', 'the line reads "' + added + '"');
      await page.click('#food-added [data-action="sheet-close"]');
      await F.afterAdd();
      const list = (await diary())[TOMORROW];
      same(list.slice(3).map((x) => [x.name, x.meal, x.kcal]), [['Oats, rolled, dry', 0, 153], ['Shake', 0, 250], ['Eggs', 2, 180], ['Toast', 2, 120], ['Protein bar', 3, 200]], 'what went onto tomorrow');
      await todayKept();
      const day = await F.readDay(page);
      need(day.label === 'Tomorrow' && day.entries === 8, 'the screen reads ' + JSON.stringify([day.label, day.entries]));
      return titles.join(' / ') + '; ' + await totalsOf(list);
    });

    await step('on tomorrow a food dragged to another meal, and one removed, change tomorrow only', async () => {
      await F.gotoTomorrow(page);
      await lib.sleep(500);
      const shake = (await diary())[TOMORROW].find((x) => x.name === 'Shake');
      await page.evaluate((id) => document.querySelector('.f-meal .f-row[data-id="' + id + '"]').scrollIntoView({ block: 'center' }), shake.id);
      const from = await page.locator('.f-meal .f-row[data-id="' + shake.id + '"]').boundingBox();
      const to = await page.locator('.f-meal[data-meal="1"] [data-action="food-add"]').boundingBox();
      const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 }, b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
      await page.mouse.move(a.x, a.y); await page.mouse.down();
      await page.mouse.move(a.x, a.y + (b.y > a.y ? 14 : -14), { steps: 3 });
      await page.mouse.move(b.x, b.y, { steps: 12 });
      await page.mouse.up();
      const moved = await F.toast(page, /Moved/);
      need(moved === 'Moved to Lunch' && (await diary())[TOMORROW].find((x) => x.id === shake.id).meal === 1, 'after the drag: "' + moved + '", meal ' + (await diary())[TOMORROW].find((x) => x.id === shake.id).meal);
      await lib.sleep(500);
      await page.click('.f-meal .f-row[data-id="' + shake.id + '"]');
      await page.waitForSelector('#food-quick-form [data-action="food-delete"]');
      await page.click('#food-quick-form [data-action="food-delete"]');
      await F.toast(page, /Removed/);
      const st = await F.stored(page);
      need(!st.diary[TOMORROW].some((x) => x.id === shake.id) && st.diary[TOMORROW].length === 7 && st.deleted.food[shake.id] > 0, 'Shake is still on tomorrow, or has no deletion record');
      await todayKept();
      need((await F.readDay(page)).label === 'Tomorrow', 'the screen left tomorrow');
      return 'Breakfast → Lunch, then removed; ' + await totalsOf(st.diary[TOMORROW]);
    });

    await step('the meal menus: on tomorrow "Copy today’s Breakfast" and "Copy to today"; on today "Copy to tomorrow", toast "Copied 2 foods to tomorrow"', async () => {
      const rows = () => page.evaluate(() => [...document.querySelectorAll('#sheet .f-menu .f-row')].map((r) => [r.querySelector('.title').textContent, (r.querySelector('.sub') || { textContent: '' }).textContent]));
      await F.gotoTomorrow(page);
      await page.click('[data-action="food-meal-menu"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) .f-menu');
      const onTomorrow = await rows();
      same(onTomorrow.map((r) => r[0]), ['Copy today’s Breakfast', 'Save as a meal', 'Copy to today', 'Clear Breakfast'], 'the menu on tomorrow');
      need(onTomorrow[0][1] === '2 foods · 255 kcal', 'the copy row says "' + onTomorrow[0][1] + '"');
      const before = (await diary())[TOMORROW].length;
      await page.click('#sheet [data-action="food-copy-meal"]');
      const one = await F.toast(page, /Copied/);
      need(one === 'Copied 2 foods' && (await diary())[TOMORROW].length === before + 2, 'Copy today’s Breakfast: "' + one + '", ' + (await diary())[TOMORROW].length + ' foods on tomorrow');
      await todayKept();
      await lib.sleep(400);
      await page.click('[data-action="food-day"][data-d="0"]');
      await page.click('[data-action="food-meal-menu"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) .f-menu');
      const onToday = await rows();
      same(onToday, [['Save as a meal', 'Log these 2 again in one tap'], ['Copy to tomorrow', '2 foods · 255 kcal'], ['Clear Breakfast', '']], 'the menu on today');
      await page.click('#sheet [data-action="food-copy-tomorrow"]');
      const two = await F.toast(page, /Copied/);
      const list = (await diary())[TOMORROW];
      need(two === 'Copied 2 foods to tomorrow', 'the toast reads "' + two + '"');
      same(list.slice(-2).map((x) => [x.name, x.meal]), [['Yogurt', 0], ['Banana', 0]], 'the last two foods on tomorrow');
      need(list.length === before + 4, list.length + ' foods on tomorrow');
      await todayKept();
      need((await F.readDay(page)).label === 'Today', 'Copy to tomorrow left today');
      await page.click('[data-action="food-meal-menu"][data-meal="2"]');
      await page.waitForSelector('#sheet:not([hidden]) .f-menu');
      need((await rows())[0][0] === 'Copy yesterday’s Dinner', 'today\'s Dinner menu reads ' + JSON.stringify(await rows()));
      await F.closeSheet(page);
      return '"' + one + '", "' + two + '"';
    });

    await step('tomorrow\'s foods are kept like any day\'s: after a reload the app opens on Today, and Tomorrow shows them; nothing under overload.*, no error', async () => {
      const want = (await diary())[TOMORROW];
      await F.reload(page);
      need((await F.readDay(page)).label === 'Today', 'a reload did not open on Today');
      await F.gotoTomorrow(page);
      const day = await F.readDay(page);
      need(day.entries === want.length, 'Tomorrow shows ' + day.entries + ' of ' + want.length + ' foods');
      const keys = Object.keys(await lib.readStorage(page)).filter((k) => /^overload/.test(k));
      need(!keys.length, 'written under ' + keys.join(', '));
      F.assertClean(phone, 'tomorrow');
      return day.entries + ' foods, ' + await totalsOf(want) + '; ' + page.dialogs.length + ' questions asked';
    });
  } catch (e) {
    run.say(false, 'tomorrow', 'the run stopped', String((e && e.message) || e).split('\n')[0]);
  }
  await phone.close();
}

(async () => {
  const server = await lib.startServer(lib.REPO, PORT);
  const browser = await lib.launch();
  const phone = await lib.newPhone(browser, { now: fx.meta.now, timezoneId: fx.meta.tz });
  const requests = [];
  phone.context.on('response', (r) => requests.push(r.status() + ' ' + new URL(r.url()).pathname + new URL(r.url()).search));
  let page = null;
  const step = (title, fn) => run.step('fresh phone', title, fn);
  const entries = async () => ((await F.stored(page)).diary[TODAY] || []);
  try {
    // ---- first start ----
    const started = await step('first start shows Welcome and stores nothing', async () => {
      page = await F.open(phone, server);
      need((await F.screen(page)) === 'welcome', 'the screen is "' + (await F.screen(page)) + '", expected welcome');
      const body = await F.text(page, '#app');
      for (const t of ['Welcome to Fuel', 'Paste from Overload', 'Choose a file', 'Sign in to cloud sync', 'Start fresh']) need(body.includes(t), 'Welcome does not offer "' + t + '"');
      need(!body.includes('on this device'), 'offers Overload data on this device, but there is none');
      need(!(await page.isVisible('.tabbar')), 'the tab bar shows on Welcome');
      const keys = Object.keys(await lib.readStorage(page));
      need(keys.length === 0, 'something was stored before he chose: ' + keys.join(', '));
      need((await page.evaluate(() => indexedDB.databases().then((l) => l.map((d) => d.name)))).length === 0, 'a database was made before he chose');
      return 'Welcome, 4 choices, nothing stored';
    });
    if (!started) throw new Error('the app did not start');

    await step('window.__overload is what the spec lists, and food.js runs on it', async () => {
      const api = await page.evaluate(() => ({ top: Object.keys(Object.getOwnPropertyDescriptors(window.__overload)).sort(), lib: Object.keys(window.__overload.lib).sort(),
        food: Object.keys(window.__overloadFood).sort(), types: ['save', 'render', 'setState', 'safetyCopy', 'setSyncStatus', 'syncChanged'].map((k) => typeof window.__overload[k]), began: window.__overload.startedWithData }));
      // startedWithData (3.0, for cloud sync's guard): whether the page started on saved data.
      same(api.top, ['lib', 'render', 'safetyCopy', 'save', 'saveFailed', 'screen', 'setState', 'setSyncStatus', 'startedWithData', 'state', 'syncChanged', 'unreadable'], 'window.__overload');
      same(api.lib, ['$', 'addDays', 'closeSheet', 'esc', 'fmtDate', 'markDeleted', 'num', 'openSheet', 'sheetHeader', 'toast', 'todayKey', 'uid'], 'window.__overload.lib');
      need(api.types.every((t) => t === 'function'), 'not all functions: ' + api.types.join(', '));
      need(api.began === false, 'startedWithData is ' + api.began + ' on a phone with nothing stored');
      same(api.food, ['_', 'change', 'click', 'input', 'render', 'settingsCard', 'submit'], 'window.__overloadFood');
      return '12 members, 12 helpers';
    });

    await step('Start fresh gives an empty diary', async () => {
      await page.click('[data-action="fuel-fresh"]');
      await page.waitForSelector('.f-meal');
      need((await F.screen(page)) === 'food', 'the screen is "' + (await F.screen(page)) + '"');
      need(await page.isVisible('.tabbar'), 'no tab bar');
      same(await lib.tabNames(page), ['food', 'trends', 'settings'], 'the tabs');
      const day = await F.readDay(page);
      need(day.date === TODAY && day.label === 'Today' && day.entries === 0 && day.kcal === '0', 'the day reads ' + JSON.stringify(day));
      const st = await F.stored(page);
      need(st && st.v === 1 && st.app === 'fuel' && Object.keys(st.diary).length === 0, 'the saved state is not an empty Fuel state');
      return 'Today, 0 kcal, 4 empty meals';
    });

    await step('Trends and Settings draw on an empty diary with no targets', async () => {
      await lib.openTab(page, 'trends');
      need(await F.count(page, '.trend-chart .trend-day') === 14 && await F.count(page, '.trend-chart .bar.none') === 14, 'not 14 empty days');
      need(await F.count(page, '.trend-chart .target') === 0 && await F.count(page, '.legend .swatch.over') === 0, 'a target line or "over target" shows without a target');
      const t = await F.text(page, '#app');
      need(/No full day logged in the last 14 days yet/.test(t) && !/NaN|undefined|null/.test(t), 'Trends reads ' + t.slice(0, 300));
      const rows = await page.evaluate(() => [...document.querySelectorAll('.trend-table tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()).join(' | ')));
      same(rows, ['Calories | – | –', 'Protein | – | –', 'Carbs | – | –', 'Fat | – | –', 'Days logged | 0 of 6 | 0 of 7'], 'the averages');
      await lib.openTab(page, 'settings');
      need(/Leave a box empty for no target/.test(await F.text(page, '#app')) && (await page.inputValue('[data-field="fuel-bw"]')) === '', 'Settings does not draw as expected');
      await lib.openTab(page, 'food');
      return rows[4];
    });

    // ---- a day of use ----
    let searched = null;
    await step('add a food by search (the built-in list comes from ../data/foods.json)', async () => {
      await page.click('[data-action="food-add"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await page.fill('[data-field="food-search"]', 'chicken breast');
      await page.waitForSelector('#food-results [data-action="food-pick"][data-src="usda"]', { timeout: 15000 });
      need(requests.includes('200 /data/foods.json?db=5'), 'the food list was not fetched from /data/foods.json?db=5: ' + requests.filter((r) => /foods/.test(r)).join(', '));
      const hits = await F.count(page, '#food-results [data-action="food-pick"]');
      await page.click('#food-results [data-action="food-pick"][data-src="usda"] >> nth=0');
      await page.waitForSelector('#food-preview .stat');
      searched = await F.text(page, '.f-food-name');
      await page.click('[data-action="food-save"]');
      await page.waitForSelector('#food-added .f-added:not(.none)');
      await F.afterAdd();
      await F.closeSheet(page);
      const list = await entries();
      need(list.length === 1 && list[0].name === searched && list[0].meal === 0 && list[0].kcal > 0, 'the diary holds ' + JSON.stringify(list).slice(0, 200));
      need((await F.readDay(page)).meals[0].foods === 1, 'Breakfast does not show the food');
      need(Object.keys((await F.stored(page)).food.foods).length === 1, 'the food itself was not kept for Recent');
      return hits + ' hits, added "' + searched + '", ' + list[0].kcal + ' kcal';
    });

    await step('add by Quick add', async () => {
      await F.quickAdd(page, 3, 'Trail mix', 300, 8, 30, 16);
      const list = await entries(), q = list.find((e) => e.name === 'Trail mix');
      need(list.length === 2 && q && q.kcal === 300 && q.p === 8 && q.c === 30 && q.f === 16 && q.meal === 3 && q.food === null, 'the diary holds ' + JSON.stringify(list).slice(0, 300));
      need(typeof q.id === 'string' && q.id && typeof q.at === 'number', 'the entry has no id or time');
      return 'Snacks: Trail mix, 300 kcal';
    });

    await step('edit an amount', async () => {
      const before = (await entries())[0];
      await page.click('.f-meal .f-row[data-id="' + before.id + '"]');
      await page.waitForSelector('#sheet:not([hidden]) [data-field="food-qty"]');
      const qty = Number(await page.inputValue('[data-field="food-qty"]'));
      await page.fill('[data-field="food-qty"]', String(qty * 2));
      await page.click('[data-action="food-save"]');
      await F.toast(page, /Saved/);
      const after = (await entries()).find((e) => e.id === before.id);
      need(after && after.qty === qty * 2 && Math.abs(after.kcal - before.kcal * 2) <= 1, 'the entry is ' + JSON.stringify(after) + ' after doubling ' + JSON.stringify(before));
      need((await entries()).length === 2, 'editing added or removed an entry');
      return before.kcal + ' kcal → ' + after.kcal + ' kcal';
    });

    await step('drag a food to another meal', async () => {
      await lib.sleep(500);
      const q = (await entries()).find((e) => e.name === 'Trail mix');
      // Away from the screen's edges first: a food held near the top or the bottom makes the page scroll by
      // itself, and the place measured here would have moved by the time the mouse gets there.
      await page.evaluate((id) => document.querySelector('.f-meal .f-row[data-id="' + id + '"]').scrollIntoView({ block: 'center' }), q.id);
      const from = await page.locator('.f-meal .f-row[data-id="' + q.id + '"]').boundingBox();
      const to = await page.locator('.f-meal[data-meal="1"] [data-action="food-add"]').boundingBox();
      const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 }, b = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
      await page.mouse.move(a.x, a.y); await page.mouse.down();
      await page.mouse.move(a.x, a.y + (b.y > a.y ? 14 : -14), { steps: 3 });
      await page.mouse.move(b.x, b.y, { steps: 12 });
      await page.mouse.up(); await lib.sleep(500);
      const moved = (await entries()).find((e) => e.id === q.id), day = await F.readDay(page);
      need(moved && moved.meal === 1, 'the entry is in meal ' + (moved && moved.meal) + ' after the drag');
      need(day.meals[1].foods === 1 && day.meals[3].foods === 0 && (await F.sheetOpen(page)) === false, 'the screen shows ' + JSON.stringify(day.meals));
      return 'Snacks → Lunch';
    });

    await step('delete an entry (a deletion record is kept)', async () => {
      await lib.sleep(500);
      const q = (await entries()).find((e) => e.name === 'Trail mix');
      await page.click('.f-meal .f-row[data-id="' + q.id + '"]');
      await page.waitForSelector('#food-quick-form [data-action="food-delete"]');
      await page.click('#food-quick-form [data-action="food-delete"]');
      await F.toast(page, /Removed/);
      const st = await F.stored(page);
      need(st.diary[TODAY].length === 1 && !st.diary[TODAY].some((e) => e.id === q.id), 'the entry is still there');
      need(st.deleted.food[q.id] > 0, 'no deletion record for the entry');
      return 'Trail mix removed';
    });

    await step('save a meal', async () => {
      await lib.sleep(500);
      await page.click('[data-action="food-meal-menu"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) [data-action="food-save-meal"]');
      await page.click('[data-action="food-save-meal"]');   // the name question is answered with its suggestion, "Breakfast"
      await F.toast(page, /Saved "Breakfast"/);
      const meals = Object.values((await F.stored(page)).food.meals);
      need(meals.length === 1 && meals[0].name === 'Breakfast' && meals[0].items.length === 1 && meals[0].items[0].name === searched, 'saved meals: ' + JSON.stringify(meals).slice(0, 200));
      need(page.dialogs.some((d) => /^prompt: Name this meal/.test(d)), 'the name was not asked');
      return '"Breakfast", 1 food';
    });

    await step('the barcode reader is found one folder up', async () => {
      await page.click('[data-action="food-add"][data-meal="1"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      const [res] = await Promise.all([page.waitForResponse((r) => /\/vendor\/zxing\/reader\/index\.js/.test(r.url()), { timeout: 10000 }), page.click('.f-addbtns [data-action="food-scan"]')]);
      need(res.status() === 200 && new URL(res.url()).pathname === '/vendor/zxing/reader/index.js', 'the reader was asked for at ' + res.url() + ' (' + res.status() + ')');
      await page.waitForFunction(() => { const s = document.querySelector('#scan-status'); return s && !/Starting camera/.test(s.textContent); }, null, { timeout: 10000 });
      const status = await F.text(page, '#scan-status');
      await lib.sleep(300);
      await F.closeSheet(page);
      return 'no camera here: "' + status + '"';
    });

    await step('set targets', async () => {
      await lib.openTab(page, 'settings');
      need(await F.count(page, '[data-field="food-target"]') === 4, 'no targets card in Settings');
      for (const [k, v] of [['kcal', 2200], ['protein', 160], ['carbs', 250], ['fat', 62]]) await F.typeInto(page, '[data-field="food-target"][data-k="' + k + '"]', v);
      same((await F.stored(page)).food.targets, { kcal: 2200, protein: 160, carbs: 250, fat: 62 }, 'the saved targets');
      const note = await F.text(page, '.f-target-note');
      need(/add up to 2,198 kcal, in line with your 2,200 kcal target/.test(note), 'the note under the targets reads "' + note + '"');
      await lib.openTab(page, 'food');
      const day = await F.readDay(page);
      need(/ \/ 2,200 kcal$/.test(day.kcalLine) && / \/ 160 g$/.test(day.protein), 'Today does not show the targets: ' + day.kcalLine + ', ' + day.protein);
      return day.kcalLine;
    });

    await step('body weight and units, for the protein guide', async () => {
      await lib.openTab(page, 'settings');
      await F.typeInto(page, '[data-field="fuel-bw"]', '180');
      same((await F.stored(page)).bodyweight, [{ date: TODAY, weight: 180 }], 'the saved body weight');
      let note = await F.text(page, '.f-target-note');
      need(/Protein: 125 to 180 g a day suits your 180 lb/.test(note), 'the guide reads "' + note + '"');
      need(await F.count(page, '[data-field="food-target"]') === 4 && (await page.inputValue('[data-field="food-target"][data-k="kcal"]')) === '2200', 'the target boxes were redrawn or lost');
      await page.click('[data-action="fuel-units"][data-v="kg"]');
      const st = await F.stored(page);
      need(st.settings.units === 'kg' && st.bodyweight[0].weight === 81.6, 'after kg: ' + JSON.stringify([st.settings, st.bodyweight]));
      note = await F.text(page, '.f-target-note');
      need(/suits your 81\.6 kg \(1\.5 to 2\.2 g per kg\)/.test(note), 'the guide reads "' + note + '"');
      return '180 lb → 81.6 kg';
    });

    await step('switch theme', async () => {
      await page.click('[data-action="set-theme"][data-v="light"]');
      need((await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light', 'data-theme is not light');
      need((await lib.readStorage(page, 'fuel.theme')) === 'light' && (await F.stored(page)).settings.theme === 'light', 'the theme was not saved');
      need((await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(246, 246, 243)', 'the page is not drawn light');   // --bg of the light theme (shared/ui.css)
      return 'light';
    });

    await step('Settings shows backup, cloud sync and About', async () => {
      const body = await F.text(page, '#app');
      for (const t of ['Export JSON', 'Import JSON', 'Storage used', 'Automatic copies', 'Cloud sync', 'Bring food from Overload', 'Reset all data', 'Fuel · v' + RELEASE, 'Food data: USDA FoodData Central, Open Food Facts']) need(body.includes(t), 'Settings does not show "' + t + '"');
      // The version line names the tree's release exactly (Fuel · v3.1, not v3.10).
      const about = await page.evaluate(() => { const p = document.querySelector('#about-card p'); return p ? p.textContent.replace(/\s+/g, ' ').trim() : null; });
      need(about === 'Fuel · v' + RELEASE, 'the About line reads "' + about + '", expected "Fuel · v' + RELEASE + '" (the tree\'s release, VERSION in overload.js)');
      need(!/workout|exercise/i.test(body), 'Settings talks about training: ' + (body.match(/.{30}(workout|exercise).{30}/i) || [''])[0]);
      return 'all there; ' + about;
    });
    // RELEASE above is VERSION in overload.js: with both apps' VERSION left a release behind while every ?v= moved on,
    // the step above still passes. The About line must also name the release the page is loaded as.
    await step('the About line names the release the page loads: every ?v= of fuel/index.html', async () => {
      const seen = await page.evaluate(() => ({
        about: ((document.querySelector('#about-card p') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
        at: [...document.querySelectorAll('script[src], link[href]')].map((e) => (/\?v=([^&#]*)/.exec(e.getAttribute('src') || e.getAttribute('href')) || [])[1]).filter(Boolean) }));
      const file = [...new Set([...fs.readFileSync(path.join(lib.REPO, 'fuel', 'index.html'), 'utf8').matchAll(/\?v=([^"'&#\s]*)/g)].map((m) => m[1]))];
      const v = (/^Fuel · v(\S+)$/.exec(seen.about) || [])[1];
      need(v, 'the About line reads "' + seen.about + '"');
      need(seen.at.length >= 5, 'the page loaded ' + seen.at.length + ' files with ?v=');
      same([...new Set(seen.at)], [v], 'the ?v= of the files the page loaded (About says v' + v + ')');
      same(file, [v], 'the ?v= in fuel/index.html (About says v' + v + ')');
      return seen.about + '; ' + seen.at.length + ' files at ?v=' + v;
    });

    await step('Trends: 14 days, today so far, averages', async () => {
      await lib.openTab(page, 'trends');
      need(await F.count(page, '.trend-chart .trend-day') === 14, 'not 14 days in the chart');
      need(await F.count(page, '.trend-chart .bar.now') === 1 && await F.count(page, '.trend-chart .bar.none') === 13, 'bars: ' + await page.evaluate(() => [...document.querySelectorAll('.trend-chart .bar')].map((b) => b.getAttribute('class')).join(',')));
      need(await F.count(page, '.trend-chart .target') === 1, 'no target line');
      const fills = await page.evaluate(() => [...document.querySelectorAll('.trend-chart .bar')].map((b) => b.getAttribute('fill')));
      need(fills.every((f) => f === 'currentColor'), 'a bar has a colour of its own: ' + fills.join(','));
      const rows = await page.evaluate(() => [...document.querySelectorAll('.trend-table tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim())));
      same(rows.map((r) => r[0]), ['Calories / 2,200', 'Protein / 160 g', 'Carbs / 250 g', 'Fat / 62 g', 'Days logged'], 'the rows of the averages');
      need(rows[0][1] === '–' && rows[4][1] === '1 of 6' && rows[4][2] === '0 of 7', 'this week reads ' + JSON.stringify(rows));   // Saturday: today is logged, but not a full day yet
      await page.click('.trend-chart .trend-day[data-d="' + TODAY + '"]');
      need((await F.screen(page)) === 'food' && (await F.readDay(page)).date === TODAY, 'tapping today did not open it');
      return rows[4].join(' | ');
    });

    // ---- reload ----
    const before = await F.storedText(page);
    await step('after a reload everything is there', async () => {
      await F.reload(page);
      need((await F.screen(page)) === 'food', 'the screen is "' + (await F.screen(page)) + '" after a reload');
      need((await F.storedText(page)) === before, 'the saved text changed over a reload');
      const day = await F.readDay(page), st = await F.live(page);
      need(day.entries === 1 && day.meals[0].foods === 1 && / \/ 2,200 kcal$/.test(day.kcalLine), 'Today reads ' + JSON.stringify(day));
      need(Object.keys(st.food.meals).length === 1 && st.settings.theme === 'light' && st.settings.units === 'kg' && st.bodyweight[0].weight === 81.6, 'the state after a reload: ' + JSON.stringify([st.settings, st.bodyweight]));
      need((await page.evaluate(() => document.documentElement.getAttribute('data-theme'))) === 'light', 'the theme was not applied at start');
      need((await page.evaluate(() => window.__overload.startedWithData)) === true, 'startedWithData is not true after a reload on saved data');
      const sheet = await F.openAddSheet(page, 0);
      need(sheet.groups['Saved meals'] === 1 && sheet.groups.Recent === 1, 'the Add sheet lists ' + JSON.stringify(sheet.groups));
      await F.closeSheet(page);
      return day.kcalLine + ', 1 saved meal, light, kg';
    });

    await step('the saved state has the shape of the spec', async () => {
      const st = await F.stored(page);
      same(Object.keys(st), ['v', 'app', 'settings', 'food', 'diary', 'deleted', 'bodyweight', 'moved'], 'the top-level fields');
      need(st.v === 1 && st.app === 'fuel' && st.moved === null, 'v, app, moved: ' + JSON.stringify([st.v, st.app, st.moved]));
      same(st.settings, { units: 'kg', theme: 'light' }, 'settings');
      same(Object.keys(st.food), ['targets', 'foods', 'meals'], 'food');
      same(Object.keys(st.deleted), ['food', 'foods', 'meals'], 'deleted');
      need(Object.keys(st.deleted.food).length === 1, 'deleted.food holds ' + Object.keys(st.deleted.food).length + ' records');
      need(!('exercises' in st) && !/"exercises"/.test(before), 'there is an exercises field');
      const e = st.diary[TODAY][0];
      same(Object.keys(e).sort(), ['amt', 'at', 'brand', 'c', 'f', 'food', 'id', 'kcal', 'meal', 'name', 'p', 'qty', 'unit'], 'an entry');
      return before.length + ' characters';
    });

    await step('nothing was written under an overload.* name', async () => {
      const where = await page.evaluate(async () => ({
        local: Object.keys(localStorage), session: Object.keys(sessionStorage),
        dbs: (await indexedDB.databases()).map((d) => d.name), caches: await caches.keys() }));
      const bad = [].concat(where.local, where.session, where.dbs, where.caches).filter((k) => /^overload/.test(k));
      need(!bad.length, 'found ' + bad.join(', '));
      same(where.local.filter((k) => k !== lib.SEED_MARK).sort(), ['fuel.backup', 'fuel.state.v1', 'fuel.theme'], 'the keys in localStorage');
      same(where.dbs, ['fuel-copies'], 'the databases');
      return 'localStorage: ' + where.local.sort().join(', ') + '; IndexedDB: ' + where.dbs.join(', ');
    });

    await step('every file the page asked for was there', async () => {
      const bad = phone.badResponses.filter((r) => !/\/fuel\/(sync|sw)\.js/.test(r));
      need(!bad.length, bad.join(', '));
      // The only other host the page may ask is the one cloud sync's module takes its Firebase files from
      // (blocked in tests, so that module does not start). Nothing in this run may reach a food database.
      const other = phone.blocked.filter((u) => !/^https:\/\/www\.gstatic\.com\/firebasejs\//.test(u));
      need(!other.length, 'asked another host: ' + other.join(', '));
      const missing = phone.badResponses.map((r) => r.replace(/^.*\/fuel\//, 'fuel/').replace(/\?.*$/, ''));
      return missing.length ? 'not written yet (another step of this change): ' + [...new Set(missing)].join(', ') : 'all of them';
    });

    await step('no page error and no console error', async () => { F.assertClean(phone); return page.dialogs.length + ' questions asked: ' + page.dialogs.map((d) => d.split('\n')[0]).join(' / '); });
  } catch (e) {
    run.say(false, 'fresh phone', 'the run stopped', String((e && e.message) || e).split('\n')[0]);
  }
  try {
    await tomorrowRun(browser, server);
  } finally {
    await browser.close();
    await server.stop();
  }
  run.done();
})();

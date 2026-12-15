#!/usr/bin/env node
/* Fuel: Trends follows the date (dev/notes/review-findings.md, F3); and, since 3.1, Today with tomorrow on screen.
 *
 *   node tests/fuel-trends.js [--port=8428]
 *
 * Trends is drawn for one date. An iPhone resumes a Home Screen app rather than reloading it, so the Trends
 * screen left open on Sunday evening is what he finds on Monday morning. The page's clock is the test's, set to
 * Sunday 23:50 in Los Angeles, with the food log of the last 25 days:
 *   - left open past midnight: within a minute the chart ends on Monday, and the averages are the new week's
 *     (checked against a count made here);
 *   - put away for the night and brought back to the front: drawn for the new date at once;
 *   - an open sheet holds the redraw until it has closed, and so does a box with the keyboard;
 *   - on the same date it is never drawn again by itself, and the other screens are not touched.
 * Tomorrow (3.1: Today goes one day ahead), on the same clock:
 *   - tomorrow on screen with a food on it: the same screen until midnight; within a minute after it that day reads
 *     "Today" and the Next day arrow goes on; put away for the night and brought back, Today at once;
 *   - the 30-minute rule of a past day: tomorrow stays after 20 minutes away and gives way to Today after 31;
 *   - an Add sheet open for tomorrow over midnight keeps its day, " · Tomorrow" leaves its title; put away and found
 *     on a later day it never moves its foods (one for today still follows the new day); a meal menu open for
 *     tomorrow over midnight copies "to today" onto the day it named, never onto tomorrow itself;
 *   - Trends: a food on tomorrow is no bar and counts nowhere, and no tap opens a future day; on its own day it is
 *     the "today so far" bar, out of the averages; the day after, it counts.
 * Prints one PASS/FAIL line per check and exits 1 if anything failed.
 */
'use strict';
const lib = require('./lib');
const F = require('./fuel-common');

const args = F.args();
const PORT = Number(args.port) || 8428;
const run = F.runner('fuel-trends');
const { need, same } = run;
const TZ = 'America/Los_Angeles';
const SUNDAY_LATE = Date.parse('2026-11-09T07:50:00Z');   // Sunday 2026-11-08, 23:50 in Los Angeles
const MONDAY_MORNING = Date.parse('2026-11-09T15:30:00Z');   // Monday 2026-11-09, 07:30
const SUNDAY_EVENING = Date.parse('2026-11-09T04:00:00Z');   // Sunday 2026-11-08, 20:00
const TUESDAY_MORNING = Date.parse('2026-11-10T15:30:00Z');  // Tuesday 2026-11-10, 07:30
const MIN = 60000;

// Dates as plain Y-M-D (no time zone), the same arithmetic as the reviewer's independent count.
const fromUTC = (t) => new Date(t).toISOString().slice(0, 10);
const plus = (s, n) => { const [y, m, d] = s.split('-').map(Number); return fromUTC(Date.UTC(y, m - 1, d + n)); };
const dow = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const monday = (s) => plus(s, -((dow(s) + 6) % 7));

// 25 days back from `today`, every fourth day not logged, calories that vary.
function buildState(today) {
  const diary = {};
  for (let i = 0; i <= 25; i++) {
    if (i % 4 === 3) continue;
    const d = plus(today, -i), kcal = 1500 + i * 37;
    diary[d] = [
      { id: 'a' + i, food: null, meal: 0, qty: null, unit: null, amt: '', name: 'A', brand: '', kcal: kcal - 400, p: 30 + i, c: 100, f: 20, at: 1 + i },
      { id: 'b' + i, food: null, meal: 2, qty: null, unit: null, amt: '', name: 'B', brand: '', kcal: 400, p: 25, c: 33, f: 11, at: 2 + i }
    ];
  }
  return { v: 1, app: 'fuel', settings: { units: 'lb', theme: 'dark' }, food: { targets: { kcal: 2000, protein: 150, carbs: 220, fat: 70 }, foods: {}, meals: {} }, diary, deleted: { food: {}, foods: {}, meals: {} }, bodyweight: [], moved: null };
}
// What Trends must show on `today`: the 14 days, and the table (this week counts full days only; days logged counts today).
function expected(st, today) {
  const tot = (d) => (st.diary[d] ? st.diary[d].reduce((t, e) => ({ kcal: t.kcal + e.kcal, p: t.p + e.p, c: t.c + e.c, f: t.f + e.f }), { kcal: 0, p: 0, c: 0, f: 0 }) : null);
  const avg = (days) => { const g = days.map(tot).filter(Boolean); if (!g.length) return null; const s = g.reduce((t, x) => ({ kcal: t.kcal + x.kcal, p: t.p + x.p, c: t.c + x.c, f: t.f + x.f }), { kcal: 0, p: 0, c: 0, f: 0 }); return { kcal: s.kcal / g.length, p: s.p / g.length, c: s.c / g.length, f: s.f / g.length }; };
  const fmt = (x) => (x == null ? '–' : Math.round(x).toLocaleString('en-US'));
  const m = monday(today), thisWeek = [0, 1, 2, 3, 4, 5, 6].map((i) => plus(m, i)).filter((d) => d <= today), lastWeek = [0, 1, 2, 3, 4, 5, 6].map((i) => plus(m, i - 7));
  const a = avg(thisWeek.filter((d) => d < today)), b = avg(lastWeek);
  const days = []; for (let i = 13; i >= 0; i--) days.push(plus(today, -i));
  return { days, rows: [['Calories / 2,000', fmt(a && a.kcal), fmt(b && b.kcal)], ['Protein / 150 g', fmt(a && a.p), fmt(b && b.p)], ['Carbs / 220 g', fmt(a && a.c), fmt(b && b.c)], ['Fat / 70 g', fmt(a && a.f), fmt(b && b.f)],
    ['Days logged', thisWeek.filter((d) => st.diary[d]).length + ' of ' + thisWeek.length, lastWeek.filter((d) => st.diary[d]).length + ' of 7']] };
}
const SUN = lib.dayKey(SUNDAY_LATE, TZ), MON = plus(SUN, 1), TUE = plus(SUN, 2);
const STATE = buildState(SUN);
// The same log with the food the Trends checks put on Monday (Quick add: 900 kcal, P 40, C 100, F 30).
const PLANNED = { kcal: 900, p: 40, c: 100, f: 30 };
const WITH_MON = Object.assign({}, STATE, { diary: Object.assign({}, STATE.diary, { [MON]: [Object.assign({ id: 'planned', meal: 0 }, PLANNED)] }) });

// What the Trends screen shows, and a mark on the drawn chart: a new draw replaces the chart, and the mark with it.
const read = (page) => page.evaluate(() => ({
  days: [...document.querySelectorAll('.trend-day')].map((g) => g.dataset.d),
  rows: [...document.querySelectorAll('.trend-table tbody tr')].map((r) => [...r.cells].map((x) => x.textContent.trim())),
  same: !!(document.querySelector('.trend-chart') || {}).__mark
}));
const mark = (page) => page.evaluate(() => { document.querySelector('.trend-chart').__mark = true; });
async function trendsAt(browser, server, now) {
  const phone = await lib.newPhone(browser, { now, timezoneId: TZ });
  await lib.seedStorage(phone.context, { 'fuel.state.v1': STATE, 'fuel.theme': 'dark' });
  const page = await F.open(phone, server);
  await lib.openTab(page, 'trends');
  await mark(page);
  return { phone, page };
}

// ---------------------------------------------------------------------------
// Today with tomorrow on screen
// ---------------------------------------------------------------------------
async function todayAt(browser, server, now) {
  const phone = await lib.newPhone(browser, { now, timezoneId: TZ });
  await lib.seedStorage(phone.context, { 'fuel.state.v1': STATE, 'fuel.theme': 'dark' });
  const page = await F.open(phone, server);
  return { phone, page };
}
const dayOn = async (page) => { const d = await F.readDay(page); return { date: d.date, label: d.label, entries: d.entries, next: await page.evaluate(() => !document.querySelector('[data-action="food-day"][data-d="1"]').disabled) }; };
const sheetTitle = (page) => F.text(page, '#sheet .sheet-title h2');
const addedLine = (page) => F.text(page, '#food-added .grow');
// Quick add from the open Add sheet (it stays open on its list).
async function quickInSheet(page, name, kcal) {
  await page.click('.f-addbtns [data-action="food-quick"]');
  await page.waitForSelector('#food-quick-form');
  await page.fill('#food-quick-form [name="name"]', name);
  await page.fill('#food-quick-form [name="kcal"]', String(kcal));
  await page.click('#food-quick-form button[type="submit"]');
  await page.waitForSelector('#sheet:not([hidden]) #food-results');
  await F.afterAdd();
}
const names = async (page, day) => ((await F.stored(page)).diary[day] || []).map((e) => e.name);

async function tomorrowRuns(browser, server) {
  const sun0 = JSON.stringify(STATE.diary[SUN]);
  const sunKept = async (page) => need(JSON.stringify((await F.stored(page)).diary[SUN]) === sun0, 'Sunday\'s foods changed');
  // ---------------------------------------------------------------- tomorrow on screen
  {
    const step = (t, fn) => run.step('tomorrow on screen', t, fn);
    let { phone, page } = await todayAt(browser, server, SUNDAY_LATE);
    await step('Sunday 23:50, Monday on screen with a food on it: the same screen until midnight; within a minute after it Monday reads "Today", and › goes on to Tuesday', async () => {
      await F.gotoTomorrow(page);
      await F.quickAdd(page, 0, 'Planned oats', 400, 14, 60, 8);
      let d = await dayOn(page);
      need(d.date === MON && d.label === 'Tomorrow' && d.entries === 1 && !d.next, 'Sunday 23:50: ' + JSON.stringify(d));
      await page.evaluate(() => { document.querySelector('.f-daynav').__mark = true; });
      await page.clock.runFor(5 * MIN);   // 23:55
      d = await dayOn(page);
      need(d.label === 'Tomorrow' && await page.evaluate(() => !!document.querySelector('.f-daynav').__mark), 'drawn again before midnight: ' + JSON.stringify(d));
      await page.clock.runFor(6 * MIN);   // 00:01
      d = await dayOn(page);
      need(d.date === MON && d.label === 'Today' && d.entries === 1 && d.next, 'Monday 00:01: ' + JSON.stringify(d));
      await page.click('[data-action="food-day"][data-d="1"]');
      const t = await dayOn(page);
      need(t.date === TUE && t.label === 'Tomorrow' && !t.next, '› from Monday: ' + JSON.stringify(t));
      await page.click('[data-action="food-day"][data-d="0"]');
      await page.click('[data-action="food-day"][data-d="-1"]');
      const y = await dayOn(page);
      need(y.date === SUN && y.label === 'Yesterday', '‹ from Monday: ' + JSON.stringify(y));
      await sunKept(page);
      return 'Monday: Tomorrow at 23:55, Today at 00:01 (1 food); › Tuesday; ‹ Yesterday';
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_LATE));
    await step('Monday on screen, put away on Sunday night and brought back on Monday morning: Today at once, with its food', async () => {
      await F.gotoTomorrow(page);
      await F.quickAdd(page, 1, 'Planned soup', 300);
      await F.hide(page);
      await page.clock.setSystemTime(MONDAY_MORNING);
      await F.show(page);
      const d = await dayOn(page);
      need(d.date === MON && d.label === 'Today' && d.entries === 1 && d.next, 'Monday 07:30: ' + JSON.stringify(d));
      return JSON.stringify(d);
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_EVENING));
    await step('the 30-minute rule of a past day: tomorrow stays after 20 minutes away, and gives way to Today after 31 (same date)', async () => {
      await F.gotoTomorrow(page);
      await F.hide(page);
      await page.clock.setSystemTime(SUNDAY_EVENING + 20 * MIN);
      await F.show(page);
      const a = await dayOn(page);
      need(a.date === MON && a.label === 'Tomorrow', 'after 20 minutes away: ' + JSON.stringify(a));
      await F.hide(page);
      await page.clock.setSystemTime(SUNDAY_EVENING + 52 * MIN);
      await F.show(page);
      const b = await dayOn(page);
      need(b.date === SUN && b.label === 'Today', 'after 31 minutes away: ' + JSON.stringify(b));
      F.assertClean(phone, 'tomorrow on screen');
      return '20 min: Tomorrow; 31 min: Today';
    });
    await phone.close();
  }

  // ---------------------------------------------------------------- sheets open for tomorrow
  {
    const step = (t, fn) => run.step('a sheet open for tomorrow', t, fn);
    let { phone, page } = await todayAt(browser, server, SUNDAY_LATE);
    await step('an Add sheet for Monday open over midnight keeps its day: " · Tomorrow" leaves its title, what is added goes to Monday; closed, the screen says Today', async () => {
      await F.gotoTomorrow(page);
      await page.click('[data-action="food-add"][data-meal="1"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      const t0 = await sheetTitle(page);
      await quickInSheet(page, 'Soup', 300);
      const a0 = await addedLine(page);
      await page.clock.runFor(12 * MIN);   // 00:02
      const t1 = await sheetTitle(page), a1 = await addedLine(page);
      await quickInSheet(page, 'Bread', 150);
      same([t0, a0, t1, a1], ['Add to Lunch · Tomorrow', 'Added to tomorrow: Soup', 'Add to Lunch', 'Added: Soup'], 'the title and the "Added" line before and after midnight');
      same(await names(page, MON), ['Soup', 'Bread'], 'Monday\'s foods');
      need(!(await F.stored(page)).diary[TUE], 'something went onto Tuesday');
      await sunKept(page);
      await page.click('#food-added [data-action="sheet-close"]');
      const d = await dayOn(page);
      need(d.date === MON && d.label === 'Today' && d.entries === 2, 'after Done: ' + JSON.stringify(d));
      return t0 + ' → ' + t1 + '; Monday: Soup, Bread';
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_LATE));
    await step('an Add sheet for Monday, put away on Sunday night and found on Monday morning, keeps its day and its foods (one for today follows the new day)', async () => {
      await F.gotoTomorrow(page);
      await page.click('[data-action="food-add"][data-meal="2"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await quickInSheet(page, 'Stew', 500);
      await F.hide(page);
      await page.clock.setSystemTime(MONDAY_MORNING);
      await F.show(page);
      const t = await sheetTitle(page), a = await addedLine(page);
      await quickInSheet(page, 'Salad', 200);
      same([t, a], ['Add to Dinner', 'Added: Stew'], 'the title and the "Added" line on Monday morning');
      same(await names(page, MON), ['Stew', 'Salad'], 'Monday\'s foods');
      await page.click('#food-added [data-action="sheet-close"]');
      const d = await dayOn(page);
      need(d.date === MON && d.label === 'Today' && d.entries === 2, 'after Done: ' + JSON.stringify(d));
      await phone.close();
      // The rule for a sheet that was for today, unchanged: put away on Sunday night, it adds to Monday in the morning.
      ({ phone, page } = await todayAt(browser, server, SUNDAY_LATE));
      await page.click('[data-action="food-add"][data-meal="2"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await quickInSheet(page, 'Late snack', 120);
      await F.hide(page);
      await page.clock.setSystemTime(MONDAY_MORNING);
      await F.show(page);
      const t2 = await sheetTitle(page);
      await quickInSheet(page, 'Morning snack', 90);
      need(t2 === 'Add to Dinner' && JSON.stringify(await names(page, MON)) === '["Morning snack"]' && (await names(page, SUN)).includes('Late snack'), 'the sheet for Sunday: ' + t2 + '; Monday ' + JSON.stringify(await names(page, MON)));
      return 'for Monday: ' + t + ', Stew and Salad on Monday; for Sunday: moved to Monday';
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_LATE));
    await step('an Add sheet for Monday left open past midnight, put away on Monday and found on Tuesday morning: it was for today when put away, so it follows the new day (3.0\'s rule); Stew stays on Monday', async () => {
      await F.gotoTomorrow(page);
      await page.click('[data-action="food-add"][data-meal="2"]');
      await page.waitForSelector('#sheet:not([hidden]) #food-results');
      await quickInSheet(page, 'Stew', 500);
      await page.clock.runFor(12 * MIN);   // Monday 00:02, the sheet still open
      const t0 = await sheetTitle(page);
      await F.hide(page);
      await page.clock.setSystemTime(TUESDAY_MORNING);
      await F.show(page);
      const t = await sheetTitle(page);
      await quickInSheet(page, 'Salad', 200);
      same([t0, t], ['Add to Dinner', 'Add to Dinner'], 'the title at 00:02 and on Tuesday');
      same(await names(page, MON), ['Stew'], 'Monday\'s foods');
      same(await names(page, TUE), ['Salad'], 'Tuesday\'s foods');
      await page.click('#food-added [data-action="sheet-close"]');
      const d = await dayOn(page);
      need(d.date === TUE && d.label === 'Today' && d.entries === 1, 'after Done: ' + JSON.stringify(d));
      return t + '; Monday: Stew; Tuesday: Salad';
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_LATE));
    await step('a meal menu open for Monday (tomorrow) over midnight is drawn again for the new date: "Breakfast · Tomorrow" becomes "Breakfast", "Copy to tomorrow" copies to Tuesday', async () => {
      await F.gotoTomorrow(page);
      await F.quickAdd(page, 0, 'Planned oats', 400);
      await page.click('[data-action="food-meal-menu"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) [data-action="food-copy-today"]');
      const t0 = await sheetTitle(page);
      await page.clock.runFor(12 * MIN);   // 00:02
      await page.waitForSelector('#sheet:not([hidden]) [data-action="food-copy-tomorrow"]');
      const t = await sheetTitle(page);
      need(await F.count(page, '#sheet [data-action="food-copy-today"]') === 0, '"Copy to today" is still offered on Monday, now today');
      await page.click('#sheet [data-action="food-copy-tomorrow"]');
      const msg = await F.toast(page, /Copied/);
      const st = await F.stored(page);
      same([t0, t, msg], ['Breakfast · Tomorrow', 'Breakfast', 'Copied 1 food to tomorrow'], 'the titles and the toast');
      same(st.diary[MON].map((e) => e.name), ['Planned oats'], 'Monday\'s foods');
      same((st.diary[TUE] || []).map((e) => e.name), ['Planned oats'], 'Tuesday\'s foods');
      await sunKept(page);
      F.assertClean(phone, 'a meal menu open over midnight');
      return t0 + ' -> ' + t + '; ' + msg;
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_LATE));
    await step('a meal menu for today (Sunday) open at 23:50, put away, found on Monday morning: "Breakfast · Yesterday" and "Copy to today", which copies to Monday', async () => {
      await page.click('[data-action="food-meal-menu"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) [data-action="food-copy-tomorrow"]');
      await F.hide(page);
      await page.clock.setSystemTime(MONDAY_MORNING);
      await F.show(page);
      await page.waitForSelector('#sheet:not([hidden]) [data-action="food-copy-today"]');
      const t = await sheetTitle(page);
      need(await F.count(page, '#sheet [data-action="food-copy-tomorrow"]') === 0, '"Copy to tomorrow" is still offered');
      const breakfast = STATE.diary[SUN].filter((e) => e.meal === 0).length;
      await page.click('#sheet [data-action="food-copy-today"]');
      const msg = await F.toast(page, /Copied/);
      const st = await F.stored(page);
      same([t, msg], ['Breakfast · Yesterday', 'Copied ' + breakfast + (breakfast === 1 ? ' food' : ' foods') + ' to today'], 'the title and the toast');
      need((st.diary[MON] || []).length === breakfast, 'Monday has ' + (st.diary[MON] || []).length + ' foods, not ' + breakfast);
      need(!st.diary[TUE], 'something went onto Tuesday');
      await sunKept(page);
      F.assertClean(phone, 'a meal menu found the next morning');
      return t + '; ' + msg;
    });
    await phone.close();
    ({ phone, page } = await todayAt(browser, server, SUNDAY_EVENING));
    await step('the phone\'s clock set back 5 minutes right after a food is added: the next taps still work (the tap guards hold at most their own length)', async () => {
      await F.quickAdd(page, 1, 'Soup', 300);
      await page.clock.setSystemTime(SUNDAY_EVENING - 5 * MIN);
      await page.click('[data-action="food-day"][data-d="-1"]');
      const d = await dayOn(page);
      need(d.label === 'Yesterday', '‹ after the clock went back: ' + JSON.stringify(d));
      await page.click('[data-action="food-meal-menu"][data-meal="0"]');
      await page.waitForSelector('#sheet:not([hidden]) .sheet-title', { timeout: 3000 });
      F.assertClean(phone, 'clock set back');
      return '‹ and a meal menu answer at once';
    });
    await phone.close();
  }

  // ---------------------------------------------------------------- Trends with tomorrow logged
  {
    const step = (t, fn) => run.step('Trends and tomorrow', t, fn);
    const { phone, page } = await todayAt(browser, server, SUNDAY_LATE);
    const want = { sun: expected(STATE, SUN), mon: expected(WITH_MON, MON), tue: expected(WITH_MON, TUE) };
    const hero = async () => (await F.text(page, '.trend-hero .label')) + ': ' + (await F.text(page, '.trend-hero .f-big')) + ' kcal';
    const fullDays = want.sun.days.filter((d) => d < SUN && STATE.diary[d]);
    const heroSun = 'Average a day, ' + fullDays.length + ' full days: ' + Math.round(fullDays.reduce((n, d) => n + STATE.diary[d].reduce((k, e) => k + e.kcal, 0), 0) / fullDays.length).toLocaleString('en-US') + ' kcal';
    await step('Sunday 23:50, a food logged on Monday (tomorrow): no bar for it, it counts nowhere, and no tap opens a future day', async () => {
      await F.gotoTomorrow(page);
      await F.quickAdd(page, 0, 'Planned', PLANNED.kcal, PLANNED.p, PLANNED.c, PLANNED.f);
      need(((await F.stored(page)).diary[MON] || []).length === 1, 'the food is not on Monday');
      await lib.openTab(page, 'trends');
      const got = await read(page);
      same(got.days, want.sun.days, 'the days of the chart');
      same(got.rows, want.sun.rows, 'the table');
      need((await hero()) === heroSun, 'the average reads "' + (await hero()) + '", not "' + heroSun + '"');
      need(await F.count(page, '.trend-day[data-d="' + MON + '"]') === 0, 'Monday is in the chart');
      await page.evaluate((d) => { const b = document.createElement('button'); b.dataset.action = 'fuel-day'; b.dataset.d = d; document.querySelector('#app').appendChild(b); b.click(); }, MON);
      need((await F.screen(page)) === 'trends', 'a tap on Monday opened ' + (await F.screen(page)));
      await page.click('.trend-chart .trend-day[data-d="' + SUN + '"]');
      const d = await dayOn(page);
      need((await F.screen(page)) === 'food' && d.date === SUN && d.label === 'Today', 'tapping Sunday opened ' + JSON.stringify(d));
      return 'last bar ' + got.days[13] + '; ' + got.rows[4].join(' | ') + '; ' + heroSun;
    });
    await step('on Monday it is "today so far": a bar, out of the averages; on Tuesday it counts', async () => {
      await lib.openTab(page, 'trends');
      await page.clock.runFor(12 * MIN);   // Monday 00:02
      let got = await read(page);
      same(got.days, want.mon.days, 'Monday: the days of the chart');
      same(got.rows, want.mon.rows, 'Monday: the table');
      const monday = got.rows[4].join(' | ');
      const cls = await page.evaluate((d) => document.querySelector('.trend-day[data-d="' + d + '"] .bar').getAttribute('class'), MON);
      need(cls === 'bar now', 'Monday\'s bar is "' + cls + '"');
      await F.hide(page);
      await page.clock.setSystemTime(TUESDAY_MORNING);
      await F.show(page);
      got = await read(page);
      same(got.days, want.tue.days, 'Tuesday: the days of the chart');
      same(got.rows, want.tue.rows, 'Tuesday: the table');
      need(got.rows[0][1] === '900', 'this week on Tuesday reads ' + got.rows[0][1]);
      F.assertClean(phone, 'Trends and tomorrow');
      return 'Monday: ' + monday + ', this week ' + want.mon.rows[0][1] + ' (bar now); Tuesday: ' + got.rows[4].join(' | ') + ', this week ' + got.rows[0][1];
    });
    await phone.close();
  }
}

(async () => {
  const server = await lib.startServer(lib.REPO, PORT);
  const browser = await lib.launch();
  try {
    const want = { sun: expected(STATE, SUN), mon: expected(STATE, MON) };
    need(SUN === '2026-11-08' && dow(SUN) === 0, 'the test clock is not on a Sunday: ' + SUN);

    // ---------------------------------------------------------------- left open over midnight
    {
      const step = (t, fn) => run.step('left open past midnight', t, fn);
      const { phone, page } = await trendsAt(browser, server, SUNDAY_LATE);
      await step('Sunday 23:50: Trends ends on Sunday, the week is the one that ends today', async () => {
        const got = await read(page);
        same(got.days, want.sun.days, 'the days of the chart');
        same(got.rows, want.sun.rows, 'the table');
        return 'last bar ' + got.days[13] + '; ' + got.rows[4].join(' | ');
      });
      await step('on the same date it is not drawn again by itself', async () => {
        await page.clock.runFor(5 * MIN);   // 23:55
        need((await read(page)).same, 'the chart was drawn again although the date did not change');
        return 'five minutes, one draw';
      });
      await step('within a minute after midnight it is drawn for Monday', async () => {
        await page.clock.runFor(6 * MIN);   // 00:01
        const got = await read(page);
        same(got.days, want.mon.days, 'the days of the chart');
        same(got.rows, want.mon.rows, 'the table');
        need((await F.screen(page)) === 'trends', 'the screen is ' + (await F.screen(page)));
        return 'last bar ' + got.days[13] + '; this week ' + got.rows[0][1] + ', last week ' + got.rows[0][2] + '; ' + got.rows[4].join(' | ');
      });
      await step('no error', async () => { F.assertClean(phone, 'left open'); });
      await phone.close();
    }

    // ---------------------------------------------------------------- back in the morning
    {
      const step = (t, fn) => run.step('back in the morning', t, fn);
      const { phone, page } = await trendsAt(browser, server, SUNDAY_LATE);
      await step('put away on Sunday night, brought back to the front on Monday: drawn for Monday at once', async () => {
        await F.hide(page);
        await page.clock.setSystemTime(MONDAY_MORNING);   // the night passes; no timer has run since
        await F.show(page);
        const got = await read(page);
        same(got.days, want.mon.days, 'the days of the chart');
        same(got.rows, want.mon.rows, 'the table');
        return 'last bar ' + got.days[13] + ', drawn on the return';
      });
      await step('no error', async () => { F.assertClean(phone, 'back in the morning'); });
      await phone.close();
    }

    // ---------------------------------------------------------------- what holds the redraw
    {
      const step = (t, fn) => run.step('held while busy', t, fn);
      const { phone, page } = await trendsAt(browser, server, SUNDAY_LATE);
      await step('a sheet open over midnight: not drawn under it; drawn once it has closed', async () => {
        await page.evaluate(() => { const L = window.__overload.lib; L.openSheet(L.sheetHeader('A sheet') + '<p>Open over midnight</p>'); });
        await page.clock.runFor(12 * MIN);   // 00:02
        need((await read(page)).same && await F.sheetOpen(page), 'Trends was drawn again under the open sheet');
        await F.closeSheet(page);
        await page.clock.runFor(MIN + 1000);
        const got = await read(page);
        same(got.days, want.mon.days, 'the days of the chart after the sheet closed');
        return 'held under the sheet, then last bar ' + got.days[13];
      });
      await phone.close();
      const two = await trendsAt(browser, server, SUNDAY_LATE);
      await step('a box with the keyboard: not drawn while it has it', async () => {
        const pg = two.page;
        await pg.evaluate(() => { const i = document.createElement('input'); i.id = 'test-box'; document.body.appendChild(i); i.focus(); });
        await pg.clock.runFor(12 * MIN);
        need((await read(pg)).same && (await pg.evaluate(() => document.activeElement.id)) === 'test-box', 'Trends was drawn again while a box had the keyboard');
        await pg.evaluate(() => document.activeElement.blur());
        await pg.clock.runFor(MIN + 1000);
        same((await read(pg)).days, want.mon.days, 'the days of the chart after the box let go');
        F.assertClean(two.phone, 'held while busy');
        return 'held while typing, then drawn';
      });
      await two.phone.close();
    }

    // ---------------------------------------------------------------- the other screens
    {
      const step = (t, fn) => run.step('other screens', t, fn);
      const phone = await lib.newPhone(browser, { now: SUNDAY_LATE, timezoneId: TZ });
      await lib.seedStorage(phone.context, { 'fuel.state.v1': STATE, 'fuel.theme': 'dark' });
      const page = await F.open(phone, server);
      await step('Settings left open over midnight is not drawn again (a box there could be in use)', async () => {
        await lib.openTab(page, 'trends');
        await lib.openTab(page, 'settings');
        await page.evaluate(() => { document.querySelector('#app .screen-title').__mark = true; });
        await page.clock.runFor(12 * MIN);
        await F.hide(page); await F.show(page);
        need(await page.evaluate(() => !!document.querySelector('#app .screen-title').__mark) && (await F.screen(page)) === 'settings', 'Settings was drawn again');
        F.assertClean(phone, 'other screens');
        return 'Settings untouched';
      });
      await phone.close();
    }

    await tomorrowRuns(browser, server);
  } catch (e) {
    run.say(false, 'fuel-trends', 'the run stopped', String((e && e.stack) || e).split('\n').slice(0, 3).join(' '));
  } finally {
    await browser.close();
    await server.stop();
  }
  run.done();
})();

#!/usr/bin/env node
/* bump.sh, the release script for both apps: which numbers it takes, what it changes, what it refuses.
 *
 *   node tests/train-bump.js [--tree=<folder>] [--port=<ignored>]
 *
 * Runs bump.sh under every shell that is here of sh, dash and bash --posix, on throw-away copies of the tree
 * (the repo itself is never bumped). Every number below is read from the tree or derived from it: R is the tree's
 * release (VERSION in its main script; fuel/fuel.js says the same), R+1, R+2 and R+3 the releases after it (at
 * release 3.1: 3.2, 3.3, 3.4), and the caches are the tree's (sw.js, fuel/sw.js) moved on by one per release. The
 * examples in brackets are those of a tree at 3.1. What must hold (review finding T2):
 *   - a release number is MAJOR.MINOR: two whole numbers with a dot, no leading zero, no third part. A lower first
 *     number (2.9), a lower second number (3.0), R again, R+1 written wrongly (32, 3.02, 3.2.0, 03.2, 3., .2, v3.2,
 *     3,2, "3.2 "), five digits and the empty word are refused;
 *   - it must be higher than the current release, compared as two whole numbers (the rule of the start-up
 *     rescue): from 3.9, 3.10 is taken and 3.9 is refused (3.99 and 3.100 once the tree is at 3.9 or later);
 *   - a new first number only with --major (and --major only with one);
 *   - a refused number changes no file, byte for byte;
 *   - a taken number (R+1) sets every ?v= in both pages and both workers, VERSION in overload.js and fuel/fuel.js,
 *     the release in sync.js, and moves overload-vN and fuel-vN on by one; --check passes afterwards;
 *   - --check fails when app.js, styles.css or food.js is at the root (names v2.8's page asks for), when
 *     sync.js's release differs from VERSION, or when the words a worker's install reads the release by
 *     (const VERSION = ' in both main scripts, release: ' in sync.js) are there more than once;
 *   - every other file with ?v= in an install list (scripts and stylesheets of both apps and shared/) carries the
 *     first line  /* release <number> ... * /  : a taken number sets it, and --check fails when it names another
 *     release, is there twice or is missing (final review, upgrade#1: the workers refuse such a file);
 *   - --check fails when sw.js or fuel/sw.js differs from the published one (origin/main) but keeps its cache
 *     name, and passes once sh bump.sh moved it on; a worker new since then, and a tree without git, are not
 *     compared (final review, upgrade#3). Those checks run in throw-away git repositories made here.
 *   - round 4, rel#1: under the published release (origin/main's VERSION is the tree's), --check fails naming each
 *     page and each file with ?v= that differs from its published copy (both apps; also after two branches that
 *     each ran sh bump.sh R+1 merge cleanly), and passes once sh bump.sh moved the release on;
 *   - round 4, rel#3: in a git repository, --check and sh bump.sh fail naming a file of an install list, a page
 *     or a worker that git does not track, and pass once it is added; files with changes not committed yet are
 *     named in a warning, which does not fail;
 *   - round 4, rel#2: sh bump.sh sets  release: '…'  in backup.js and connector.js too, and --check fails when it
 *     names another release or is there more than once (overload.js uses neither module of another release).
 *   - round 5, pub#1: after a roll-back (v2.8's files published again), --check compares with the newest published
 *     commit of the tree's release: the same R passes, a changed fuel/fuel.js or fuel/sw.js (under the tree's
 *     fuel cache) fails;
 *   - round 5, pub#2: with a remote origin, bump.sh fetches origin/main first (a pull request merged on the server
 *     counts), says which published commit and release it compared with, and with BUMP_NO_FETCH=1 or a fetch
 *     that fails compares with the copy here and says so. These run in throw-away repositories with a bare origin
 *     in a temporary folder; nothing reaches GitHub.
 *   - round 6, fp#1: a roll-back that moved main back to v2.8's commit with a force-push (from this clone, or from
 *     a second one and then fetched) leaves R only in this clone's record of origin/main (its reflog): --check
 *     still compares with it, so a changed fuel/fuel.js under R fails and the same R passes;
 *   - round 6, cache#1 and hint#1: after R+1 is rolled back to R (git revert, published), a change under R is
 *     told to take R+2 and why, sh bump.sh R+2 takes caches above R+1's, and a worker set back by hand to R+1's
 *     cache name fails, naming that published commit and its release;
 *   - round 6: in a fresh clone (no record of origin/main) and a shallow one, both read what is there and pass.
 *   - round 6, after review: once git has dropped the record entry of R itself, the force-push's entry (whose old
 *     value is R) still counts; a shallow clone that does not reach a rolled-back R+1 fetches main's whole
 *     history (or, with BUMP_NO_FETCH=1, warns that it is shallow).
 * (These checks were written while the tree was 3.0; none of them is about 3.0 as published: each publishes the tree
 * itself in a throw-away repository, whatever its release.)
 *   --tree=DIR   the tree to copy. Default: the repo this file is in.
 * No server, no browser: --port is accepted and ignored, like the other tests' runner passes it.
 * Prints one PASS or FAIL line per check; exit code 1 when a check failed.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const lib = require('./lib');
const T = require('./train-common');

const args = T.args();
const TREE = args.tree ? path.resolve(String(args.tree)) : lib.REPO;
const run = T.runner('train-bump');
const { need, same } = run;

const temp = [];
process.on('exit', () => temp.forEach((d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* leave it */ } }));
const SKIP = new Set(['.git', '.github', 'tests', 'dev', 'node_modules', 'connector', 'tools', 'lab']);
let base = null;
// A fresh copy of the tree: what bump.sh reads, changes and checks.
function copy() {
  if (!base) {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'overload-bump-base-')); temp.push(base);
    fs.cpSync(TREE, base, { recursive: true, filter: (src) => { const rel = path.relative(TREE, src); return !rel || !SKIP.has(rel.split(path.sep)[0]); } });
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'overload-bump-')); temp.push(dir);
  fs.cpSync(base, dir, { recursive: true });
  return dir;
}
// Every file of a copy with a hash of its bytes, for "nothing changed".
function fingerprint(dir) {
  const out = {};
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex'); } };
  walk(dir);
  return out;
}
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');
// The training app's main script: the script of the page that holds  const VERSION = '…'  (overload.js since 3.0).
const MAIN = [...read(TREE, 'index.html').matchAll(/src="\.\/([^"?]+)\?v=/g)].map((x) => x[1]).find((f) => /const VERSION = '/.test(read(TREE, f))) || 'overload.js';
const SHELLS = [['sh'], ['dash'], ['bash', '--posix']].filter((s) => spawnSync('sh', ['-c', 'command -v ' + s[0]]).status === 0);
// The files that carry the first line  /* release <number> ... * /: every address with ?v= in the two install lists
// (as a path from the root), but the main scripts and sync.js, which carry their own marks.
const assetsIn = (rel) => ((/const ASSETS = \[([\s\S]*?)\n\];/.exec(read(TREE, rel)) || [])[1] || '').split('\n').map((l) => /^\s*'([^']+)'/.exec(l)).filter(Boolean).map((m) => m[1]);
const MARKED = [...new Set(assetsIn('sw.js').filter((a) => a.includes('?v=')).map((a) => path.posix.normalize(a.split('?')[0]))
  .concat(assetsIn('fuel/sw.js').filter((a) => a.includes('?v=')).map((a) => path.posix.normalize('fuel/' + a.split('?')[0]))))]
  .filter((f) => !['overload.js', 'sync.js', 'fuel/fuel.js'].includes(f)).sort();
// The numbers the checks use, from the tree's release R (the set-up check makes sure every file says R).
const R = lib.treeRelease(TREE);
const [MAJ, MIN] = R.split('.').map(Number);
const R1 = lib.releaseAfter(R, 1), R2 = lib.releaseAfter(R, 2), R3 = lib.releaseAfter(R, 3);   // the next three releases
const MIN1 = MIN + 1;                                    // R1's second number
const NEW_MAJOR = (MAJ + 1) + '.0';                      // a new first number: only with --major
const LOWER_MAJOR = (MAJ - 1) + '.9';                    // a lower first number
const LOWER = MIN > 0 ? MAJ + '.' + (MIN - 1) : null;    // a lower second number, where there is one
// Two numbers that sort the other way as text: the first is all nines (9, 99, ...) and above R, the second one more.
let nines = 9; while (nines <= MIN) nines = nines * 10 + 9;
const NINES = MAJ + '.' + nines, TENS = MAJ + '.' + (nines + 1);
// A release number in a pattern: dots taken literally, and no digit after it (3.1 is not the start of 3.10).
const rx = (v) => String(v).replace(/\./g, '\\.') + '(?![0-9])';
// The food list's number (?db=) in fuel/sw.js, and the one a rebuild of the list would take.
const DB = (/foods\.json\?db=(\d+)/.exec(read(TREE, 'fuel/sw.js')) || [])[1] || '';
const DB_NEXT = String(Number(DB) + 1);
const rebuildFoodList = (dir, f) => fs.writeFileSync(path.join(dir, f), read(dir, f).split('foods.json?db=' + DB).join('foods.json?db=' + DB_NEXT));
// A throw-away git repository of a copy, with refs/remotes/origin/main at its first commit: "the published release".
function gitCopy(publish) {
  const dir = copy();
  const git = (...a) => { const r = spawnSync('git', ['-c', 'user.email=test@example.invalid', '-c', 'user.name=test', '-c', 'commit.gpgsign=false'].concat(a), { cwd: dir, encoding: 'utf8' }); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout; };
  git('init', '-q');
  if (publish) publish(dir);
  git('add', '-A'); git('commit', '-q', '-m', 'published');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { dir, git };
}
const HAVE_GIT = spawnSync('git', ['--version']).status === 0;
// env: extra variables for bump.sh; { BUMP_NO_FETCH: null } takes the variable away (bump.sh then fetches origin).
function bump(shell, dir, words, env) {
  const e = Object.assign({}, process.env, env || {});
  for (const k of Object.keys(e)) if (e[k] == null) delete e[k];
  const r = spawnSync(shell[0], shell.slice(1).concat(['bump.sh'], words), { cwd: dir, encoding: 'utf8', env: e });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
// git in any folder (a second clone, a bare origin), with a name for its commits.
function gitIn(dir, ...a) {
  const r = spawnSync('git', ['-c', 'user.email=test@example.invalid', '-c', 'user.name=test', '-c', 'commit.gpgsign=false'].concat(a), { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr);
  return r.stdout.trim();
}
// Round 5, pub#1: the files of folder `src` published as the next commit of origin/main, as a roll-back does (v2.8's
// files pushed to main again). The working tree, HEAD and the index of `dir` are left as they are.
function publishFiles(dir, src, message) {
  const index = path.join(dir, '.git', 'other-index');
  const env = Object.assign({}, process.env, { GIT_INDEX_FILE: index });
  const g = (...a) => { const r = spawnSync('git', ['-c', 'user.email=test@example.invalid', '-c', 'user.name=test', '-c', 'commit.gpgsign=false'].concat(a), { cwd: dir, encoding: 'utf8', env }); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };
  g('--work-tree=' + src, 'add', '-A');
  const commit = g('commit-tree', g('write-tree'), '-p', 'refs/remotes/origin/main', '-m', message);
  g('update-ref', 'refs/remotes/origin/main', commit);
  fs.rmSync(index, { force: true });
  return commit;
}
let v28 = null;
const v28Tree = () => { if (!v28) { v28 = T.extractV28(); temp.push(v28); } return v28; };
const tempDir = (prefix) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); temp.push(d); return d; };
// Round 6, fp#1: a repository whose history is v2.8's files, then the tree (release R) on top, with a bare origin in a
// temporary folder whose main is that R, pushed from here (so this clone's record of origin/main holds it).
function v28ThenTree() {
  const dir = copy();
  const git = (...a) => gitIn(dir, ...a);
  git('init', '-q');
  git('--work-tree=' + v28Tree(), 'add', '-A'); git('commit', '-q', '-m', 'v2.8');
  const v28c = git('rev-parse', 'HEAD');
  git('add', '-A'); git('commit', '-q', '-m', R);
  const rTree = git('rev-parse', 'HEAD');
  const origin = tempDir('overload-bump-origin-');
  gitIn(origin, 'init', '-q', '--bare');
  git('remote', 'add', 'origin', origin); git('push', '-q', 'origin', 'HEAD:main'); git('fetch', '-q', 'origin');
  return { dir, git, origin, v28c, rTree };
}
// Round 6, cache#1 and hint#1: the tree (R) published, then R+1 (sh bump.sh R+1 and a change to train.css) published,
// then R+1 rolled back by git revert, published: the tree and origin/main are R's files again, R+1 is in the history.
function rolledBackNext(shell) {
  const { dir, git } = gitCopy();
  need(bump(shell, dir, [R1]).code === 0, 'set-up: sh bump.sh ' + R1 + ' was refused');
  fs.appendFileSync(path.join(dir, 'train.css'), '\n/* ' + R1 + ' */\n');
  git('commit', '-q', '-am', R1); git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const rNext = git('rev-parse', 'HEAD').trim();
  git('revert', '--no-edit', 'HEAD'); git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { dir, git, rNext };
}
// What a copy says about its release, everywhere bump.sh writes it.
function releaseOf(dir) {
  const stamps = (rel) => [...new Set((read(dir, rel).match(/\?v=[0-9A-Za-z._-]+/g) || []).map((s) => s.replace(/\.$/, '').slice(3)))];
  return {
    pages: ['index.html', 'sw.js', 'fuel/index.html', 'fuel/sw.js'].map((f) => f + ':' + stamps(f).join('|')),
    version: (/const VERSION = '([^']*)'/.exec(read(dir, MAIN)) || [])[1],
    fuel: (/const VERSION = '([^']*)'/.exec(read(dir, 'fuel/fuel.js')) || [])[1],
    sync: (/^\s*release: '([^']*)'/m.exec(read(dir, 'sync.js')) || [])[1],
    helpers: ['backup.js', 'connector.js'].map((f) => f + ':' + ((/^\s*release: '([^']*)'/m.exec(read(dir, f)) || [])[1] || '')),
    caches: [(/const CACHE = '([^']+)'/.exec(read(dir, 'sw.js')) || [])[1], (/const CACHE = '([^']+)'/.exec(read(dir, 'fuel/sw.js')) || [])[1]],
    marks: MARKED.map((f) => f + ':' + ((/^\/\* release (\S+) /m.exec(read(dir, f)) || [])[1] || '') + 'x' + (read(dir, f).split('/* release ').length - 1))
  };
}
const at = (v, caches) => ({ pages: ['index.html', 'sw.js', 'fuel/index.html', 'fuel/sw.js'].map((f) => f + ':' + v), version: v, fuel: v, sync: v, helpers: ['backup.js:' + v, 'connector.js:' + v], caches, marks: MARKED.map((f) => f + ':' + v + 'x1') });

(async () => {
  console.log('# tree: ' + TREE + (TREE === lib.REPO ? ' (the working tree)' : ' (a copy)') + '; main script ' + MAIN + '; shells: ' + SHELLS.map((s) => s.join(' ')).join(', '));
  const start = releaseOf(TREE);
  const n = Number(start.caches[0].replace('overload-v', '')), m = Number(start.caches[1].replace('fuel-v', ''));
  const cachesAfter = (k) => ['overload-v' + (n + k), 'fuel-v' + (m + k)];
  await run.step('set-up', 'the tree is one release everywhere: ' + R + ' (the checks below take ' + [R1, R2, R3].join(', ') + ' as the next ones)', async () => {
    need(/^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/.test(R), 'the tree\'s release is not a release number: ' + JSON.stringify(R));
    need(start.version === R, MAIN + ' says VERSION ' + start.version + ', the tree\'s release (lib.treeRelease) is ' + R);
    same(start, at(R, start.caches), 'the release in the tree');
    need(/^overload-v\d+$/.test(start.caches[0]) && /^fuel-v\d+$/.test(start.caches[1]), 'the caches are not overload-vN and fuel-vN: ' + start.caches.join(', '));
    need(/^\d+$/.test(DB), 'fuel/sw.js asks for no foods.json?db=<number>');
    need(SHELLS.length >= 2, 'shells found: ' + SHELLS.map((s) => s[0]).join(', '));
    return start.caches.join(', ') + '; food list ?db=' + DB;
  });

  for (const shell of SHELLS) {
    const sh = shell.join(' ');
    const step = (title, fn) => run.step(sh, title, fn);

    await step('--check passes on the tree and changes nothing', async () => {
      const dir = copy(), before = fingerprint(dir), r = bump(shell, dir, ['--check']);
      need(r.code === 0, 'exit ' + r.code + ': ' + r.out.trim().split('\n').pop());
      same(fingerprint(dir), before, 'the files');
      return r.out.trim().split('\n').pop();
    });

    // A lower first number, a lower second number (where there is one), the tree's own release again; then R+1 written
    // wrongly, so that a script reading numbers loosely would take it (it is higher than R).
    const refused = [[LOWER_MAJOR]].concat(LOWER ? [[LOWER]] : [], [[R], [MAJ + '' + MIN1], [MAJ + '.0' + MIN1], [R1 + '.0'], ['0' + R1], [MAJ + '.'], ['.' + MIN1], ['v' + R1], [MAJ + ',' + MIN1], [R1 + ' '], [''], [MAJ + '.12345'],
      [NEW_MAJOR], ['--major', R1], ['--major', LOWER_MAJOR], [R1, R2], ['--check', R1]]);
    await step('refused, with exit code 1 and no file changed: ' + refused.map((w) => JSON.stringify(w.join(' '))).join(', '), async () => {
      const dir = copy(), before = fingerprint(dir), wrong = [];
      for (const words of refused) {
        const r = bump(shell, dir, words);
        if (r.code !== 1 || !/bump\.sh: /.test(r.out)) wrong.push(JSON.stringify(words.join(' ')) + ' exit ' + r.code + ' (' + r.out.trim().split('\n').pop().slice(0, 80) + ')');
      }
      need(!wrong.length, 'taken or not refused cleanly: ' + wrong.join('; '));
      same(fingerprint(dir), before, 'the files after the refused numbers');
      return refused.length + ' refused';
    });

    await step('the messages say why: not a release number, not higher, a new first number needs --major', async () => {
      const dir = copy();
      const say = (w) => bump(shell, dir, w).out;
      need(/not a release number/.test(say([MAJ + '.0' + MIN1])) && /not a release number/.test(say([MAJ + '' + MIN1])), say([MAJ + '.0' + MIN1]));
      need(new RegExp('not higher than the current release ' + rx(R)).test(say([R])) && /not higher/.test(say([LOWER_MAJOR])), say([LOWER_MAJOR]));
      if (LOWER) need(new RegExp('not higher than the current release ' + rx(R)).test(say([LOWER])), say([LOWER]));
      need(new RegExp('--major ' + rx(NEW_MAJOR)).test(say([NEW_MAJOR])), say([NEW_MAJOR]));
      need(/--major is for a new first number/.test(say(['--major', R1])), say(['--major', R1]));
      return say([NEW_MAJOR]).trim().slice(9, 120) + '…';
    });

    await step('the next release (' + R1 + ') is taken: every ?v=, both VERSIONs, sync.js\'s release, both caches one on; --check passes', async () => {
      const dir = copy(), r = bump(shell, dir, [R1]);
      need(r.code === 0, 'exit ' + r.code + ': ' + r.out.trim());
      same(releaseOf(dir), at(R1, cachesAfter(1)), 'the release after the bump');
      const c = bump(shell, dir, ['--check']);
      need(c.code === 0, '--check afterwards: ' + c.out.trim());
      const again = bump(shell, dir, [R1]);
      need(again.code === 1 && /not higher/.test(again.out), 'the same number again: exit ' + again.code);
      return r.out.trim().split('\n')[0];
    });

    await step('numbers compare as two whole numbers: from ' + NINES + ', ' + TENS + ' is taken and then ' + NINES + ' is refused', async () => {
      const dir = copy();
      need(bump(shell, dir, [NINES]).code === 0, NINES + ' was refused');
      const r = bump(shell, dir, [TENS]);
      need(r.code === 0, TENS + ' after ' + NINES + ': exit ' + r.code + ': ' + r.out.trim());
      same(releaseOf(dir), at(TENS, cachesAfter(2)), 'the release after ' + TENS);
      const back = bump(shell, dir, [NINES]);
      need(back.code === 1, NINES + ' after ' + TENS + ': exit ' + back.code);
      return R + ' -> ' + NINES + ' -> ' + TENS + '; ' + NINES + ' refused afterwards';
    });

    await step('--major ' + NEW_MAJOR + ' is taken (before or after the number)', async () => {
      const a = copy(), b = copy();
      const r1 = bump(shell, a, ['--major', NEW_MAJOR]), r2 = bump(shell, b, [NEW_MAJOR, '--major']);
      need(r1.code === 0 && r2.code === 0, 'exit ' + r1.code + ' and ' + r2.code + ': ' + (r1.out + r2.out).trim().slice(0, 200));
      same(releaseOf(a), at(NEW_MAJOR, cachesAfter(1)), 'the release after --major ' + NEW_MAJOR);
      same(releaseOf(b), releaseOf(a), 'the other order');
      return r1.out.trim().split('\n')[0];
    });

    await step('--check fails when a name v2.8\'s page asks for is at the root (app.js, styles.css, food.js)', async () => {
      const out = [];
      for (const f of ['app.js', 'styles.css', 'food.js']) {
        const dir = copy();
        fs.writeFileSync(path.join(dir, f), '/* anything */\n');
        const r = bump(shell, dir, ['--check']);
        need(r.code === 1 && new RegExp(f.replace('.', '\\.') + ' is at the root').test(r.out), f + ': exit ' + r.code + ' ' + r.out.trim().split('\n').pop());
        const b = bump(shell, dir, [R1]);
        need(b.code === 1, f + ': a bump went through with exit 0');
        out.push(f);
      }
      return out.join(', ') + ' each refused';
    });

    await step('--check fails when the words the workers read the release by are not there exactly once', async () => {
      const out = [];
      for (const [f, extra] of [[MAIN, "\n// const VERSION = '" + R + "' (an example in a comment)\n"], ['sync.js', "\n// release: '" + R + "'\n"], ['fuel/fuel.js', "\n// const VERSION = '" + R + "'\n"], ['backup.js', "\n// release: '" + R + "'\n"], ['connector.js', "\n// release: '" + R + "'\n"]]) {
        const dir = copy();
        fs.appendFileSync(path.join(dir, f), extra);
        const r = bump(shell, dir, ['--check']);
        need(r.code === 1 && /exactly once|exactly one line/.test(r.out), f + ': exit ' + r.code + ' ' + r.out.trim().split('\n').pop());
        out.push(f);
      }
      return out.join(', ') + ' each refused';
    });

    await step('--check fails when the first line /* release ... */ of a versioned file names another release, is there twice or is missing', async () => {
      const out = [];
      for (const [f, change, why, bumpTakes] of [
        ['fuel/food.js', (t) => t.replace('/* release ' + R + ' ', '/* release ' + LOWER_MAJOR + ' '), new RegExp("fuel/food\\.js says release '" + rx(LOWER_MAJOR) + "'"), true],   // a new number sets it again
        ['programs.js', (t) => t + '\n/* release ' + R + ' (an example in a comment) */\n', /programs\.js has "\/\* release " 2 times/, false],
        ['shared/ui.css', (t) => t.replace(/^\/\* release [^\n]*\n/, ''), /shared\/ui\.css has "\/\* release " 0 times/, false]
      ]) {
        const dir = copy();
        const was = read(dir, f);
        fs.writeFileSync(path.join(dir, f), change(was));
        need(read(dir, f) !== was, 'set-up: ' + f + ' did not change (its first line is not  /* release ' + R + ' ... */)');
        const r = bump(shell, dir, ['--check']);
        need(r.code === 1 && why.test(r.out), f + ': exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-3).join(' / '));
        const b = bump(shell, dir, [R1]);
        need((b.code === 0) === bumpTakes, f + ': sh bump.sh ' + R1 + ' ended with exit ' + b.code + ' ' + b.out.trim().split('\n').pop());
        if (bumpTakes) same(releaseOf(dir), at(R1, cachesAfter(1)), 'the release after the bump');
        out.push(f);
      }
      return out.join(', ') + ' each refused by --check';
    });

    await step('--check fails when a worker differs from the published one (origin/main) under the same cache name; sh bump.sh with the next release mends it', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = gitCopy();
      let r = bump(shell, dir, ['--check']);
      need(r.code === 0 && !/not compared/.test(r.out), 'the published tree itself: exit ' + r.code + ' ' + r.out.trim().split('\n').pop());
      // The food list rebuilt the old way (README before the final review): ?db= moved by hand, no new release.
      for (const f of ['fuel/food.js', 'fuel/sw.js']) rebuildFoodList(dir, f);
      need(read(dir, 'fuel/sw.js').includes('foods.json?db=' + DB_NEXT), 'set-up: fuel/sw.js does not ask for ?db=' + DB_NEXT);
      const FUEL = new RegExp('fuel/sw\\.js differs from the published one \\(origin/main\\), but its cache is still ' + rx(start.caches[1]));
      r = bump(shell, dir, ['--check']);
      need(r.code === 1 && FUEL.test(r.out), 'fuel/sw.js changed, not committed: exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-2).join(' / '));
      git('commit', '-q', '-am', 'the food list, ?db=' + DB_NEXT);
      r = bump(shell, dir, ['--check']);
      need(r.code === 1 && FUEL.test(r.out), 'fuel/sw.js changed and committed, not published: exit ' + r.code);
      r = bump(shell, dir, [R1]);
      need(r.code === 0, 'sh bump.sh ' + R1 + ': exit ' + r.code + ' ' + r.out.trim().split('\n').pop());
      // sw.js changed alone
      const other = gitCopy();
      fs.writeFileSync(path.join(other.dir, 'sw.js'), read(other.dir, 'sw.js').replace('const NET_WAIT = 3000;', 'const NET_WAIT = 2500;'));
      need(read(other.dir, 'sw.js') !== read(TREE, 'sw.js'), 'set-up: sw.js has no  const NET_WAIT = 3000;  to change');
      r = bump(shell, other.dir, ['--check']);
      need(r.code === 1 && new RegExp('sw\\.js differs from the published one \\(origin/main\\), but its cache is still ' + rx(start.caches[0])).test(r.out), 'sw.js changed: exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-2).join(' / '));
      return 'fuel/sw.js (?db=' + DB_NEXT + ') and sw.js (NET_WAIT) refused; after sh bump.sh ' + R1 + ' the check passes';
    });

    await step('--check does not compare a worker that is new since the published release, nor a tree without git', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      let saved = null;
      const { dir, git } = gitCopy((d) => { saved = read(d, 'fuel/sw.js'); fs.rmSync(path.join(d, 'fuel/sw.js')); });
      fs.writeFileSync(path.join(dir, 'fuel/sw.js'), saved); rebuildFoodList(dir, 'fuel/sw.js');
      rebuildFoodList(dir, 'fuel/food.js');
      git('add', '-A'); git('commit', '-q', '-m', 'the diet app\'s worker, not published yet');   // in git (rel#3), new since origin/main
      let r = bump(shell, dir, ['--check']);
      need(r.code === 0, 'fuel/sw.js new since the published release: exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-2).join(' / '));
      const plain = copy();
      r = bump(shell, plain, ['--check']);
      need(r.code === 0 && /not compared with the published workers/.test(r.out), 'no git: exit ' + r.code + ' ' + r.out.trim());
      return 'both pass; without git it says it did not compare';
    });

    await step('--check fails when sync.js says another release than VERSION', async () => {
      const dir = copy();
      fs.writeFileSync(path.join(dir, 'sync.js'), read(dir, 'sync.js').replace(/^(\s*release: ')[^']*'/m, "$12.8'"));
      const r = bump(shell, dir, ['--check']);
      need(r.code === 1 && /sync\.js says release '2\.8'/.test(r.out), 'exit ' + r.code + ': ' + r.out.trim().split('\n').pop());
      return r.out.trim().split('\n')[0].slice(0, 100);
    });

    // Round 4, rel#2: overload.js uses no backup.js or connector.js of another release, so each names its own.
    await step('--check fails when backup.js or connector.js says another release than VERSION, or none (rel#2)', async () => {
      const out = [];
      for (const [f, change, why] of [
        ['backup.js', (t) => t.replace(/^(\s*release: ')[^']*'/m, "$12.8'"), /backup\.js says release '2\.8'/],
        ['connector.js', (t) => t.replace(/^\s*release: '[^']*',[^\n]*\n/m, ''), /connector\.js says release ''/]
      ]) {
        const dir = copy();
        fs.writeFileSync(path.join(dir, f), change(read(dir, f)));
        const r = bump(shell, dir, ['--check']);
        need(r.code === 1 && why.test(r.out), f + ': exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-2).join(' / '));
        out.push(f);
      }
      return out.join(', ') + ' each refused';
    });

    // Round 4, rel#1: a change published under the release phones already have.
    await step('--check fails naming each page and ?v= file changed under the published release (Overload, then Fuel), and passes after sh bump.sh ' + R1 + ' (rel#1)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = gitCopy();
      fs.writeFileSync(path.join(dir, 'index.html'), read(dir, 'index.html').replace('<main id="app" class="screen"></main>', '<main id="app" class="screen"></main><p hidden>new</p>'));
      fs.appendFileSync(path.join(dir, MAIN), '\nwindow.__changed = true;\n');
      fs.appendFileSync(path.join(dir, 'train.css'), '\n:root { --changed: 1; }\n');
      const named = (out, files) => files.filter((f) => !new RegExp(f.replace(/[./]/g, '\\$&') + ' changed but the release is still ' + rx(R) + ': phones (keep the old copy|run it with their old copies of the other files)\\. Run sh bump\\.sh ' + rx(R1)).test(out));
      let r = bump(shell, dir, ['--check']);
      need(r.code === 1 && !named(r.out, ['index.html', MAIN, 'train.css']).length, 'not committed: exit ' + r.code + '; not named: ' + named(r.out, ['index.html', MAIN, 'train.css']).join(', ') + ' / ' + r.out.trim().split('\n').slice(-3).join(' / '));
      git('commit', '-q', '-am', 'a change without a new release');
      r = bump(shell, dir, ['--check']);
      need(r.code === 1 && !named(r.out, ['index.html', MAIN, 'train.css']).length, 'committed: exit ' + r.code);
      need(!/programs\.js changed|sync\.js changed|backup\.js changed/.test(r.out), 'a file that did not change was named: ' + r.out.trim());
      r = bump(shell, dir, [R1]);
      need(r.code === 0, 'sh bump.sh ' + R1 + ': exit ' + r.code + ' ' + r.out.trim().split('\n').pop());
      const fuel = gitCopy();
      fs.writeFileSync(path.join(fuel.dir, 'fuel/index.html'), read(fuel.dir, 'fuel/index.html').replace('<main id="app" class="screen"></main>', '<main id="app" class="screen"></main><p hidden>new</p>'));
      fs.appendFileSync(path.join(fuel.dir, 'fuel/fuel.js'), '\nwindow.__changed = true;\n');
      fs.appendFileSync(path.join(fuel.dir, 'shared/ui.css'), '\n:root { --changed: 1; }\n');
      r = bump(shell, fuel.dir, ['--check']);
      need(r.code === 1 && !named(r.out, ['fuel/index.html', 'fuel/fuel.js', 'shared/ui.css']).length, 'Fuel: exit ' + r.code + '; not named: ' + named(r.out, ['fuel/index.html', 'fuel/fuel.js', 'shared/ui.css']).join(', '));
      return 'index.html, ' + MAIN + ', train.css named; then fuel/index.html, fuel/fuel.js, shared/ui.css; sh bump.sh ' + R1 + ' passes';
    });

    await step('--check fails after two branches that each ran sh bump.sh ' + R1 + ' merge cleanly, naming the file the second one changed (rel#1)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = gitCopy();
      const main = git('symbolic-ref', '--short', 'HEAD').trim();
      const rTree = git('rev-parse', 'HEAD').trim();
      git('branch', '-q', 'feat-b');
      need(bump(shell, dir, [R1]).code === 0, 'branch A: sh bump.sh ' + R1 + ' was refused');
      fs.appendFileSync(path.join(dir, 'programs.js'), '\n/* A */\n');
      git('commit', '-q', '-am', 'A');
      // Branch B takes R+1 too while the tree's R is still the published release (round 6: a branch that takes it only
      // after A was published gets caches above A's, and its merge conflicts in sw.js), and changes train.css.
      git('checkout', '-q', 'feat-b');
      need(bump(shell, dir, [R1]).code === 0, 'branch B: sh bump.sh ' + R1 + ' was refused');
      fs.appendFileSync(path.join(dir, 'train.css'), '\n/* B */\n');
      git('commit', '-q', '-am', 'B');
      git('checkout', '-q', main); git('update-ref', 'refs/remotes/origin/main', 'HEAD');   // A is published
      git('checkout', '-q', '-b', 'feat-c', rTree);
      const atC = bump(shell, dir, [R1]);   // R+1 is published already: even here it says to take the next one
      need(atC.code === 1 && new RegExp('programs\\.js changed but the release is still ' + rx(R1)).test(atC.out), 'sh bump.sh ' + R1 + ' on branch C, after A published ' + R1 + ': exit ' + atC.code);
      git('checkout', '-q', '-f', main); git('merge', '-q', '--no-edit', 'feat-b');
      need(spawnSync('sh', ['-c', 'git show origin/main:sw.js | cmp -s - sw.js'], { cwd: dir }).status === 0, 'sw.js after the merge is not the published one: the test lost its point');
      const r = bump(shell, dir, ['--check']);
      need(r.code === 1 && new RegExp('train\\.css changed but the release is still ' + rx(R1) + ': phones keep the old copy\\. Run sh bump\\.sh ' + rx(R2)).test(r.out) && !/programs\.js changed/.test(r.out), 'after the merge: exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-3).join(' / '));
      return 'train.css named; sw.js byte-identical to the published one';
    });

    // Round 4, rel#3: what git does not have, GitHub Pages does not publish.
    await step('--check and sh bump.sh fail naming a new script, a page or a worker that is not in git; a file not committed yet is only a warning (rel#3)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = gitCopy();
      fs.writeFileSync(path.join(dir, 'stats.js'), '/* release ' + R + ' (bump.sh sets this line; …) */\nwindow.__stats = 1;\n');
      fs.writeFileSync(path.join(dir, 'sw.js'), read(dir, 'sw.js').replace("  './connector.js?v=" + R + "',\n", "  './connector.js?v=" + R + "',\n  './stats.js?v=" + R + "',\n"));
      fs.writeFileSync(path.join(dir, 'index.html'), read(dir, 'index.html').replace('  <script src="./connector.js?v=' + R + '"></script>\n', '  <script src="./connector.js?v=' + R + '"></script>\n  <script src="./stats.js?v=' + R + '"></script>\n'));
      const listed = new RegExp('stats\\.js\\?v=' + rx(R));
      need(listed.test(read(dir, 'sw.js')) && listed.test(read(dir, 'index.html')), 'set-up: stats.js is not in the install list and the page');
      const NOT = /stats\.js is not in git: the published site would not have it\. git add it/;
      let r = bump(shell, dir, [R1]);
      need(r.code === 1 && NOT.test(r.out), 'sh bump.sh ' + R1 + ': exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-3).join(' / '));
      git('commit', '-q', '-am', R1);   // 'git commit -a' leaves the new file out
      r = bump(shell, dir, ['--check']);
      need(r.code === 1 && NOT.test(r.out), '--check after git commit -am: exit ' + r.code);
      git('add', 'stats.js'); git('commit', '-q', '-m', 'stats.js');
      r = bump(shell, dir, ['--check']);
      need(r.code === 0 && !/warning/.test(r.out), '--check after git add: exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-2).join(' / '));
      // A page and a worker that git does not track (removed from the index, still on disk).
      const other = gitCopy();
      other.git('rm', '-q', '--cached', 'fuel/index.html', 'fuel/sw.js'); other.git('commit', '-q', '-m', 'untracked');
      r = bump(shell, other.dir, ['--check']);
      need(r.code === 1 && /fuel\/index\.html is not in git/.test(r.out) && /fuel\/sw\.js is not in git/.test(r.out), 'page and worker not tracked: exit ' + r.code + ' ' + r.out.trim().split('\n').slice(-3).join(' / '));
      // Changes not committed yet, on a release that is not the published one: named, and only a warning.
      const third = gitCopy();
      need(bump(shell, third.dir, [R1]).code === 0, 'sh bump.sh ' + R1 + ' was refused');
      third.git('commit', '-q', '-am', R1);
      fs.appendFileSync(path.join(third.dir, 'train.css'), '\n/* not committed */\n');
      r = bump(shell, third.dir, ['--check']);
      need(r.code === 0 && /warning: not committed yet: train\.css\. Commit them before you push\./.test(r.out), 'uncommitted train.css: exit ' + r.code + ' ' + r.out.trim());
      return 'stats.js refused by sh bump.sh ' + R1 + ' and --check until git add; fuel/index.html and fuel/sw.js refused; train.css not committed: a warning';
    });

    // Round 5, pub#1: the tree's release R published, then v2.8's files published again (the roll-back), then R published
    // again. Phones that had R keep its fuel cache (and a phone not opened meanwhile its overload cache) with R's files.
    const tail = (r) => r.out.trim().split('\n').slice(-3).join(' / ');
    const FC = start.caches[1];   // the tree's fuel cache, fuel-vN
    await step('after a roll-back to v2.8, --check compares with ' + R + ' as it was published: the same ' + R + ' passes; fuel/fuel.js, or fuel/sw.js under ' + FC + ', changed under ' + R + ' fails (pub#1)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = gitCopy();
      const rTree = git('rev-parse', 'HEAD').trim();
      publishFiles(dir, v28Tree(), 'roll back to v2.8');
      need(spawnSync('git', ['cat-file', '-e', 'origin/main:fuel/sw.js'], { cwd: dir }).status !== 0 && /const VERSION = '2\.8'/.test(gitIn(dir, 'show', 'origin/main:app.js')), 'set-up: origin/main is not v2.8\'s files');
      const wrong = [];
      let r = bump(shell, dir, ['--check']);
      const before = new RegExp('release ' + rx(R) + ' was published before, last at ([0-9a-f]+): phones may still have it').exec(r.out);
      if (!(r.code === 0 && before && rTree.startsWith(before[1]) && /published: origin\/main at [0-9a-f]+, release 2\.8/.test(r.out))) wrong.push('the same ' + R + ' published again: exit ' + r.code + ' ' + tail(r));
      fs.appendFileSync(path.join(dir, 'fuel/fuel.js'), '\nwindow.__fixed = true;\n');
      git('commit', '-q', '-am', 'a fix, still ' + R);
      r = bump(shell, dir, ['--check']);
      if (!(r.code === 1 && new RegExp('fuel/fuel\\.js changed but the release is still ' + rx(R) + ': phones keep the old copy\\. Run sh bump\\.sh ' + rx(R1)).test(r.out))) wrong.push('fuel/fuel.js changed under ' + R + ': exit ' + r.code + ' ' + tail(r));
      // The worker under the same cache name: v2.8's files have no fuel/sw.js, but phones kept R's.
      const w = gitCopy();
      publishFiles(w.dir, v28Tree(), 'roll back to v2.8');
      for (const f of ['fuel/food.js', 'fuel/sw.js']) rebuildFoodList(w.dir, f);
      r = bump(shell, w.dir, ['--check']);
      if (!(r.code === 1 && new RegExp('fuel/sw\\.js differs from the published one \\(origin/main at [0-9a-f]+, the last of release ' + rx(R) + '\\), but its cache is still ' + rx(FC)).test(r.out))) wrong.push('fuel/sw.js changed under ' + FC + ': exit ' + r.code + ' ' + tail(r));
      r = bump(shell, dir, [R1]);
      if (r.code !== 0) wrong.push('sh bump.sh ' + R1 + ' after the fix: exit ' + r.code + ' ' + tail(r));
      need(!wrong.length, wrong.join('; '));
      return 'the same ' + R + ': passes; fuel/fuel.js and fuel/sw.js (?db=' + DB_NEXT + ', ' + FC + ') refused; sh bump.sh ' + R1 + ' passes';
    });

    // Round 5, pub#2: a pull request merged on GitHub is published, also when this clone has not fetched since.
    await step('--check fetches origin/main first: branch B\'s ' + R1 + ' fails once A\'s ' + R1 + ' is merged on the server; BUMP_NO_FETCH=1 and a fetch that fails say what they compared with (pub#2)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = gitCopy();
      const origin = fs.mkdtempSync(path.join(os.tmpdir(), 'overload-bump-origin-')); temp.push(origin);
      const web = fs.mkdtempSync(path.join(os.tmpdir(), 'overload-bump-web-')); temp.push(web);
      gitIn(origin, 'init', '-q', '--bare');
      git('remote', 'add', 'origin', origin); git('push', '-q', 'origin', 'HEAD:main'); git('fetch', '-q', 'origin');
      const rTree = git('rev-parse', 'HEAD').trim();
      gitIn(web, 'clone', '-q', '-b', 'main', origin, '.');
      // Branch A: R+1 and a change to programs.js, merged on "GitHub" (the second clone). This clone does not fetch.
      git('checkout', '-q', '-b', 'feat-a');
      need(bump(shell, dir, [R1]).code === 0, 'branch A: sh bump.sh ' + R1 + ' was refused');
      fs.appendFileSync(path.join(dir, 'programs.js'), '\n/* A */\n');
      git('commit', '-q', '-am', 'A'); git('push', '-q', 'origin', 'feat-a');
      gitIn(web, 'fetch', '-q', 'origin'); gitIn(web, 'merge', '-q', '--no-ff', '--no-edit', 'origin/feat-a'); gitIn(web, 'push', '-q', 'origin', 'main');
      const merged = gitIn(web, 'rev-parse', 'HEAD');
      need(git('rev-parse', 'origin/main').trim() === rTree, 'set-up: this clone has the merge already');
      // Branch B, from R: R+1 too (taken while origin/main here still says R), and a change to train.css.
      git('checkout', '-q', '-b', 'feat-b', rTree);
      need(bump(shell, dir, [R1], { BUMP_NO_FETCH: '1' }).code === 0, 'branch B: sh bump.sh ' + R1 + ' was refused');
      fs.appendFileSync(path.join(dir, 'train.css'), '\n/* B */\n');
      git('commit', '-q', '-am', 'B');
      const at = (out) => { const m = /published: origin\/main at ([0-9a-f]+), release (\S+)/.exec(out); return m ? { at: m[1], release: m[2] } : null; };
      const wrong = [];
      let r = bump(shell, dir, ['--check'], { BUMP_NO_FETCH: '1' });
      let p = at(r.out);
      if (!(r.code === 0 && /origin\/main not fetched \(BUMP_NO_FETCH is set\): this is the copy here, from \d{4}-\d\d-\d\d \(its last commit\)/.test(r.out) && p && rTree.startsWith(p.at) && p.release === R)) wrong.push('BUMP_NO_FETCH=1: exit ' + r.code + ' ' + tail(r));
      r = bump(shell, dir, ['--check'], { BUMP_NO_FETCH: null });
      p = at(r.out);
      if (!(r.code === 1 && p && merged.startsWith(p.at) && p.release === R1 && new RegExp('programs\\.js changed but the release is still ' + rx(R1)).test(r.out) && new RegExp('train\\.css changed but the release is still ' + rx(R1) + ': phones keep the old copy\\. Run sh bump\\.sh ' + rx(R2)).test(r.out))) wrong.push('fetched: exit ' + r.code + ' ' + tail(r));
      if (git('rev-parse', 'origin/main').trim() !== merged) wrong.push('origin/main here is not the merge after the check');
      // An origin that cannot be reached: a warning with the date of the copy here, and the checks go on with it.
      git('remote', 'set-url', 'origin', path.join(origin, 'not-there'));
      r = bump(shell, dir, ['--check'], { BUMP_NO_FETCH: null });
      if (!(r.code === 1 && /warning: could not fetch origin\/main: compared with the copy here, from \d{4}-\d\d-\d\d \(its last commit\)/.test(r.out) && new RegExp('train\\.css changed but the release is still ' + rx(R1)).test(r.out))) wrong.push('origin not there: exit ' + r.code + ' ' + tail(r));
      need(!wrong.length, wrong.join('; '));
      return 'not fetched: passes and says so; fetched: programs.js and train.css named; fetch failed: a warning, compared with the copy here';
    });

    // Round 6: the last lines bump.sh printed, without the lines about the copy and files not committed.
    const brief = (r) => r.out.trim().split('\n').filter((l) => !/^(warning: not committed|origin\/main not fetched)/.test(l)).slice(-3).join(' / ');
    // R published before, as bump.sh says it; and a fix to fuel/fuel.js under R, told to take R+1.
    const SEEN = new RegExp('release ' + rx(R) + ' was published before, last at ([0-9a-f]+): phones may still have it');
    const FIX = new RegExp('fuel/fuel\\.js changed but the release is still ' + rx(R) + ': phones keep the old copy\\. Run sh bump\\.sh ' + rx(R1));
    // Round 6, fp#1: the roll-back made by moving main back to v2.8's commit (git push -f), not by a new commit. No
    // commit of origin/main's history carries R any more; this clone's record of origin/main (its reflog) does.
    await step('after a roll-back that moved main back to v2.8 with a force-push, from here or from a second clone and then fetched, --check still compares with ' + R + ' as it was published: the same ' + R + ' passes, a changed fuel/fuel.js fails (fp#1)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const AT28 = /published: origin\/main at [0-9a-f]+, release 2\.8/;
      const wrong = [];
      // From this clone.
      const a = v28ThenTree();
      a.git('push', '-q', '-f', 'origin', a.v28c + ':main');
      need(a.git('rev-parse', 'refs/remotes/origin/main') === a.v28c, 'set-up: origin/main here is not v2.8 after the force-push');
      need(a.git('rev-list', a.v28c).split('\n').every((c) => spawnSync('git', ['cat-file', '-e', c + ':overload.js'], { cwd: a.dir }).status !== 0), 'set-up: a commit of origin/main\'s history carries overload.js');
      let r = bump(shell, a.dir, ['--check'], { BUMP_NO_FETCH: '1' });
      let m = SEEN.exec(r.out);
      if (!(r.code === 0 && m && a.rTree.startsWith(m[1]) && AT28.test(r.out))) wrong.push('from here, the same ' + R + ': exit ' + r.code + ' ' + brief(r));
      fs.appendFileSync(path.join(a.dir, 'fuel/fuel.js'), '\nwindow.__fixed = true;\n');
      a.git('commit', '-q', '-am', 'a fix, still ' + R);
      r = bump(shell, a.dir, ['--check'], { BUMP_NO_FETCH: '1' });
      m = SEEN.exec(r.out);
      if (!(r.code === 1 && m && a.rTree.startsWith(m[1]) && FIX.test(r.out))) wrong.push('from here, fuel/fuel.js changed under ' + R + ': exit ' + r.code + ' ' + brief(r));
      r = bump(shell, a.dir, [R1], { BUMP_NO_FETCH: '1' });
      if (r.code !== 0) wrong.push('from here, sh bump.sh ' + R1 + ' after the fix: exit ' + r.code + ' ' + brief(r));
      // From a second clone (GitHub's web page, another computer); the check here fetches it.
      const b = v28ThenTree();
      const web = tempDir('overload-bump-web-');
      gitIn(web, 'clone', '-q', '-b', 'main', b.origin, '.');
      gitIn(web, 'push', '-q', '-f', 'origin', b.v28c + ':main');
      need(b.git('rev-parse', 'refs/remotes/origin/main') === b.rTree, 'set-up: this clone has seen the force-push already');
      fs.appendFileSync(path.join(b.dir, 'fuel/fuel.js'), '\nwindow.__fixed = true;\n');
      b.git('commit', '-q', '-am', 'a fix, still ' + R);
      r = bump(shell, b.dir, ['--check'], { BUMP_NO_FETCH: null });
      m = SEEN.exec(r.out);
      if (!(r.code === 1 && m && b.rTree.startsWith(m[1]) && FIX.test(r.out) && AT28.test(r.out))) wrong.push('from a second clone, fetched: exit ' + r.code + ' ' + brief(r));
      if (b.git('rev-parse', 'refs/remotes/origin/main') !== b.v28c) wrong.push('origin/main here is not v2.8 after the check: it did not fetch');
      need(!wrong.length, wrong.join('; '));
      return 'from here: the same ' + R + ' passes, fuel/fuel.js refused, sh bump.sh ' + R1 + ' passes; from a second clone: fetched, fuel/fuel.js refused';
    });

    // Round 6, cache#1: a release made from rolled-back files never takes a cache name a published worker had.
    await step('after ' + R1 + ' is rolled back to ' + R + ' (git revert, published), sh bump.sh ' + R2 + ' takes caches above ' + R1 + '\'s and --check passes; a worker set back by hand to ' + R1 + '\'s cache name fails, naming that commit and release (cache#1)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git, rNext } = rolledBackNext(shell);
      same(releaseOf(dir).caches, start.caches, 'set-up: the caches after the revert');
      const wrong = [];
      fs.appendFileSync(path.join(dir, 'train.css'), '\n/* the fix */\n');
      fs.appendFileSync(path.join(dir, 'fuel/fuel.js'), '\nwindow.__fixed = true;\n');
      let r = bump(shell, dir, [R2]);
      const took = releaseOf(dir).caches;
      if (!(r.code === 0 && took.join() === cachesAfter(2).join() && /caches: overload-v\d+, fuel-v\d+ \(higher than any published before\)/.test(r.out))) wrong.push('sh bump.sh ' + R2 + ': exit ' + r.code + ', caches ' + took.join(', ') + ' (' + R1 + ' had ' + cachesAfter(1).join(', ') + ')' + (r.code ? ' ' + brief(r) : ''));
      git('commit', '-q', '-am', R2);
      r = bump(shell, dir, ['--check']);
      if (r.code !== 0) wrong.push('--check on ' + R2 + ': exit ' + r.code + ' ' + brief(r));
      // The same R+2 with R+1's cache names put back by hand: phones that kept R+1 would install it into R+1's cache.
      const [oNext, fNext] = cachesAfter(1);
      fs.writeFileSync(path.join(dir, 'sw.js'), read(dir, 'sw.js').replace(/const CACHE = 'overload-v\d+'/, "const CACHE = '" + oNext + "'"));
      fs.writeFileSync(path.join(dir, 'fuel/sw.js'), read(dir, 'fuel/sw.js').replace(/const CACHE = 'fuel-v\d+'/, "const CACHE = '" + fNext + "'"));
      git('commit', '-q', '--allow-empty', '-am', R2 + ' under ' + R1 + '\'s cache names');
      r = bump(shell, dir, ['--check']);
      const named = (f, c) => { const x = new RegExp('FAILED: ' + f.replace(/[./]/g, '\\$&') + ' differs from the published one \\(origin/main at ([0-9a-f]+), release ' + rx(R1) + '\\), but its cache is still ' + rx(c) + ': phones would install it into the cache the running worker serves from\\. Run sh bump\\.sh ' + rx(R3)).exec(r.out); return !!x && rNext.startsWith(x[1]); };
      if (!(r.code === 1 && named('sw.js', oNext) && named('fuel/sw.js', fNext))) wrong.push(R2 + ' under ' + oNext + ' and ' + fNext + ' by hand: exit ' + r.code + ' ' + brief(r));
      need(!wrong.length, wrong.join('; '));
      return 'sh bump.sh ' + R2 + ': ' + took.join(', ') + '; set back to ' + oNext + ' and ' + fNext + ': both refused';
    });

    // Round 6, hint#1: the number to take is above every published one, rolled back or not.
    await step('after ' + R1 + ' is rolled back to ' + R + ', a change under ' + R + ' is told to take ' + R2 + ' (not ' + R1 + ') and why; sh bump.sh ' + R2 + ' then passes (hint#1)', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const { dir, git } = rolledBackNext(shell);
      const wrong = [];
      fs.appendFileSync(path.join(dir, 'train.css'), '\n/* the fix */\n');
      git('commit', '-q', '-am', 'the fix, still ' + R);
      let r = bump(shell, dir, ['--check']);
      if (!(r.code === 1 && new RegExp('train\\.css changed but the release is still ' + rx(R) + ': phones keep the old copy\\. Run sh bump\\.sh ' + rx(R2)).test(r.out)
        && new RegExp('release ' + rx(R1) + ' was published before \\(rolled back\\): a fix needs ' + rx(R2)).test(r.out) && !new RegExp('sh bump\\.sh ' + rx(R1)).test(r.out))) wrong.push('--check: exit ' + r.code + ' ' + brief(r));
      r = bump(shell, dir, [R2]);
      if (r.code !== 0) wrong.push('sh bump.sh ' + R2 + ' as told: exit ' + r.code + ' ' + brief(r));
      need(!wrong.length, wrong.join('; '));
      return 'Run sh bump.sh ' + R2 + ', and "release ' + R1 + ' was published before (rolled back): a fix needs ' + R2 + '"; then it passes';
    });

    // Round 6: what bump.sh reads of git works in a fresh clone (no record of origin/main yet) and a shallow one.
    await step('in a fresh clone with no record of origin/main and in a shallow clone, --check and sh bump.sh ' + R1 + ' read what is there and pass', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const a = v28ThenTree();
      const fresh = tempDir('overload-bump-fresh-');
      gitIn(fresh, 'clone', '-q', '-b', 'main', a.origin, '.');
      gitIn(fresh, 'reflog', 'expire', '--expire=now', '--expire-unreachable=now', '--all');
      need(gitIn(fresh, 'log', '-g', '--format=%H', 'refs/remotes/origin/main') === '', 'set-up: the fresh clone has a record of origin/main');
      const shallow = tempDir('overload-bump-shallow-');
      gitIn(shallow, 'clone', '-q', '--depth', '1', '-b', 'main', 'file://' + a.origin, '.');
      need(gitIn(shallow, 'rev-parse', '--is-shallow-repository') === 'true', 'set-up: the clone is not shallow');
      const wrong = [];
      for (const [name, d] of [['fresh', fresh], ['shallow', shallow]]) {
        let r = bump(shell, d, ['--check'], { BUMP_NO_FETCH: '1' });
        if (!(r.code === 0 && new RegExp('published: origin/main at [0-9a-f]+, release ' + rx(R)).test(r.out) && !/fatal|error:|usage:/i.test(r.out))) wrong.push(name + ' --check: exit ' + r.code + ' ' + brief(r));
        r = bump(shell, d, [R1], { BUMP_NO_FETCH: '1' });
        if (!(r.code === 0 && releaseOf(d).caches.join() === cachesAfter(1).join() && !/fatal|error:|usage:/i.test(r.out))) wrong.push(name + ' sh bump.sh ' + R1 + ': exit ' + r.code + ', caches ' + releaseOf(d).caches.join(', ') + ' ' + brief(r));
      }
      need(!wrong.length, wrong.join('; '));
      return 'fresh and shallow: --check and sh bump.sh ' + R1 + ' pass';
    });

    // Round 6, after review: git gc drops a record entry about 30 days after its commit left origin/main. The
    // force-push's own entry still names R as what main was before it, and bump.sh reads that too.
    await step('after a force-push roll-back, once git has dropped the record entry of ' + R + ' itself, the force-push entry\'s old value still counts: a changed fuel/fuel.js under ' + R + ' fails', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const a = v28ThenTree();
      a.git('push', '-q', '-f', 'origin', a.v28c + ':main');
      // R's own entry made six weeks ago, the force-push's today; then what git gc does after 30 days.
      const log = path.join(a.dir, '.git', 'logs', 'refs', 'remotes', 'origin', 'main');
      const lines = fs.readFileSync(log, 'utf8').split('\n');
      const old = Math.floor(Date.now() / 1000) - 42 * 86400;
      for (let i = 0; i < lines.length; i++) if (lines[i].split(' ')[1] === a.rTree) lines[i] = lines[i].replace(/> \d+ ([+-]\d{4})\t/, '> ' + old + ' $1\t');
      fs.writeFileSync(log, lines.join('\n'));
      a.git('reflog', 'expire', '--expire=never', '--expire-unreachable=30.days.ago', 'refs/remotes/origin/main');
      need(a.git('log', '-g', '--format=%H', 'refs/remotes/origin/main').split('\n').filter(Boolean).length === 1, 'set-up: the record does not hold only the force-push');
      need(!a.git('log', '-g', '--format=%H', 'refs/remotes/origin/main').split('\n').includes(a.rTree), 'set-up: the record still lists ' + R + ' as a value origin/main had');
      fs.appendFileSync(path.join(a.dir, 'fuel/fuel.js'), '\nwindow.__fixed = true;\n');
      a.git('commit', '-q', '-am', 'a fix, still ' + R);
      const r = bump(shell, a.dir, ['--check'], { BUMP_NO_FETCH: '1' });
      const m = SEEN.exec(r.out);
      need(r.code === 1 && m && a.rTree.startsWith(m[1]) && FIX.test(r.out), 'exit ' + r.code + ' ' + brief(r));
      return 'refused, naming ' + R + ' as published at ' + m[1];
    });

    // Round 6, after review: a shallow clone (a cloud session clones 50 commits) that does not reach a release
    // published and rolled back before its oldest commit: --check fetches main's whole history first; with
    // BUMP_NO_FETCH it says the clone is shallow.
    await step('in a shallow clone that does not reach ' + R1 + ' (published, then rolled back by a revert), --check fetches the whole history and names ' + R2 + '; with BUMP_NO_FETCH=1 it warns that the clone is shallow', async () => {
      if (!HAVE_GIT) return 'skipped: no git here';
      const a = v28ThenTree();
      need(bump(shell, a.dir, [R1], { BUMP_NO_FETCH: '1' }).code === 0, 'set-up: sh bump.sh ' + R1 + ' was refused');
      fs.appendFileSync(path.join(a.dir, 'train.css'), '\n/* ' + R1 + ' */\n');
      a.git('commit', '-q', '-am', R1); a.git('push', '-q', 'origin', 'HEAD:main');
      a.git('revert', '--no-edit', 'HEAD'); a.git('push', '-q', 'origin', 'HEAD:main');
      for (let i = 1; i <= 3; i++) { fs.appendFileSync(path.join(a.dir, 'notes.txt'), 'note ' + i + '\n'); a.git('add', 'notes.txt'); a.git('commit', '-q', '-m', 'docs ' + i); }
      a.git('push', '-q', 'origin', 'HEAD:main');
      const d = tempDir('overload-bump-shallow-next-');
      gitIn(d, 'clone', '-q', '--depth', '2', '-b', 'main', 'file://' + a.origin, '.');
      need(gitIn(d, 'rev-parse', '--is-shallow-repository') === 'true', 'set-up: the clone is not shallow');
      fs.appendFileSync(path.join(d, 'train.css'), '\n/* the fix */\n');
      gitIn(d, 'commit', '-q', '-am', 'the fix, still ' + R);
      const wrong = [];
      let r = bump(shell, d, ['--check'], { BUMP_NO_FETCH: '1' });
      if (!(r.code === 1 && /warning: this clone has origin\/main's history only back to \d{4}-\d\d-\d\d \(a shallow clone\), so a release published and rolled back before that is not seen\. Run git fetch --unshallow origin main/.test(r.out))) wrong.push('BUMP_NO_FETCH=1: exit ' + r.code + ' ' + brief(r));
      r = bump(shell, d, ['--check'], { BUMP_NO_FETCH: null });
      if (!(r.code === 1 && new RegExp('Run sh bump\\.sh ' + rx(R2)).test(r.out) && new RegExp('release ' + rx(R1) + ' was published before \\(rolled back\\): a fix needs ' + rx(R2)).test(r.out) && !/shallow clone/.test(r.out))) wrong.push('fetched: exit ' + r.code + ' ' + brief(r));
      if (gitIn(d, 'rev-parse', '--is-shallow-repository') !== 'false') wrong.push('the clone is still shallow after the check');
      need(!wrong.length, wrong.join('; '));
      return 'not fetched: warned; fetched: whole history, names ' + R2;
    });
  }
  run.done();
})().catch((e) => { console.error(e); process.exit(1); });

#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUT_DIR = path.join(ROOT, 'test-results');

const PLAYERS = [
  'Matt', 'Megan', 'Mike', 'Vikki', 'Michelle', 'Brick', 'Cat',
  'Linda', 'Duke', 'Nora', 'Theo', 'Priya', 'Sam', 'Ruby'
];

function buildRealisticDataset() {
  const games = ['Five Crowns', 'Wizard', '818', 'Flip 7 Vengeance', 'Beat the Heat', 'Hand and Foot'];
  const history = [];
  const baseTs = Date.now() - 45 * 86400000;
  for (let i = 0; i < 45; i++) {
    const game = games[i % games.length];
    const roster = PLAYERS.slice(0, 4 + (i % 5));
    const roundCount = game === 'Five Crowns' ? 11 : game === 'Hand and Foot' ? 4 : game === 'Wizard' ? 10 : game === '818' ? 15 : 4;
    const rounds = [];
    const totals = Object.fromEntries(roster.map((p) => [p, 0]));
    for (let r = 1; r <= roundCount; r++) {
      const scores = {};
      const bids = {};
      const actuals = {};
      roster.forEach((p, idx) => {
        const val = game === 'Hand and Foot' ? (400 + ((i + r + idx) % 6) * 150)
          : game === 'Flip 7 Vengeance' ? (35 + ((i + r + idx) % 5) * 15)
          : game === 'Beat the Heat' ? (10 + ((i + r + idx) % 4) * 5)
          : game === 'Wizard' ? ((idx % 2 === 0 ? 20 : -10) + r * 5)
          : game === '818' ? (10 + ((idx + r) % 4))
          : (((i + r + idx) % 6) * 5);
        scores[p] = val;
        totals[p] += val;
        if (game === 'Wizard' || game === '818') {
          bids[p] = idx % 2;
          actuals[p] = idx % 2;
        }
      });
      const row = { round: r, scores };
      if (game === 'Wizard' || game === '818') {
        row.bids = bids;
        row.actuals = actuals;
      }
      rounds.push(row);
    }
    const winLow = game === 'Five Crowns' || game === 'Beat the Heat';
    const sorted = roster.slice().sort((a, b) => (winLow ? totals[a] - totals[b] : totals[b] - totals[a]));
    history.push({
      id: 10000 + i,
      gameId: 10000 + i,
      game,
      date: new Date(baseTs + i * 86400000).toLocaleDateString('en-US'),
      updatedAt: baseTs + i * 86400000,
      finishedAt: baseTs + i * 86400000,
      completed: true,
      maxRounds: game === 'Flip 7 Vengeance' || game === 'Beat the Heat' ? 999 : roundCount,
      endScore: game === 'Beat the Heat' ? 66 : game === 'Flip 7 Vengeance' ? 200 : undefined,
      originalRoster: roster,
      retired: [],
      rounds,
      totals,
      winners: [sorted[0]]
    });
  }
  const activeRoster = PLAYERS.slice(0, 6);
  const currentGame = {
    id: 20001,
    gameId: 20001,
    name: 'Five Crowns',
    originalRoster: activeRoster,
    currentRound: 5,
    maxRounds: 11,
    retired: [],
    hailMaryUsed: [],
    rounds: [1, 2, 3, 4].map((r) => ({
      round: r,
      scores: Object.fromEntries(activeRoster.map((p, idx) => [p, (r + idx) * 4]))
    })),
    totals: Object.fromEntries(activeRoster.map((p, idx) => [p, [1, 2, 3, 4].reduce((s, r) => s + (r + idx) * 4, 0)])),
    currentScoreDrafts: {}
  };
  const profiles = Object.fromEntries(PLAYERS.map((p) => [p, { color: '#0f766e' }]));
  return { allPlayers: PLAYERS.slice(), players: activeRoster, history, profiles, currentGame };
}

function measureAppShellAssets() {
  const shellFiles = [
    'public/index.html',
    'public/manifest.webmanifest',
    'public/sw.js',
    'public/assets/fonts.css',
    'public/assets/app-utilities.css',
    'public/assets/slice2.css',
    'public/assets/card-picker.css',
    'public/assets/porch-ledger.css',
    'public/assets/backup.js',
    'public/assets/game-registry.js',
    'public/assets/hand-foot-logic.js',
    'public/assets/life-preserver-logic.js',
    'public/assets/scorebook.js',
    'public/assets/records-logic.js',
    'public/assets/avatar-photo.js',
    'public/assets/slice2.js',
    'public/demo/try-demo.js',
    'public/assets/logo/back-porch-wordmark.webp',
    'public/assets/porch-felt.webp'
  ];
  const pickerFiles = [
    'public/assets/cards/five-crowns-picker.webp',
    'public/assets/cards/wizard-picker.webp',
    'public/assets/cards/canasta.webp',
    'public/assets/cards/flip7-picker.webp',
    'public/assets/cards/beat-the-heat-picker.webp',
    'public/assets/cards/818.webp'
  ];
  let pickerKB = 0;
  for (const rel of pickerFiles) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs)) pickerKB += fs.statSync(abs).size / 1024;
  }
  let totalRaw = 0;
  let totalGz = 0;
  const rows = [];
  for (const rel of shellFiles) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const buf = fs.readFileSync(abs);
    const gz = zlib.gzipSync(buf, { level: 9 }).length;
    totalRaw += buf.length;
    totalGz += gz;
    rows.push({ file: rel, rawKB: +(buf.length / 1024).toFixed(1), gzKB: +(gz / 1024).toFixed(1) });
  }
  const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const transitionAllCount = (html.match(/transition\s*:[^;]*\ball\b/gi) || []).length;
  return { totalRawKB: +(totalRaw / 1024).toFixed(1), totalGzKB: +(totalGz / 1024).toFixed(1), pickerCardsKB: +pickerKB.toFixed(1), transitionAllCount, files: rows };
}

function runNodeMicroBench(dataset) {
  const ctx = { window: {}, console, performance };
  ctx.window = ctx;
  for (const rel of [
    'public/assets/game-registry.js',
    'public/assets/hand-foot-logic.js',
    'public/assets/life-preserver-logic.js',
    'public/assets/scorebook.js',
    'public/assets/records-logic.js',
    'public/assets/backup.js'
  ]) {
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
  }
  const histJson = JSON.stringify(dataset.history);
  const t0 = performance.now();
  for (let i = 0; i < 20; i++) {
    const a = JSON.parse(histJson);
    const b = JSON.parse(histJson);
    if (!a.length || !b.length) throw new Error('unexpected');
  }
  const doubleParseMs = +((performance.now() - t0) / 20).toFixed(2);

  const recordedPlayers = (m) => m.originalRoster || [];
  const t1 = performance.now();
  for (const p of dataset.allPlayers) {
    ctx.BPGRecords.playerCareerStats(dataset.history, {
      scorebook: ctx.BPGScorebook,
      player: p,
      gameScope: 'all',
      recordedPlayers
    });
  }
  const career14PlayersMs = +(performance.now() - t1).toFixed(2);
  return {
    historyPayloadKB: +(Buffer.byteLength(histJson) / 1024).toFixed(1),
    doubleJsonParsePerWriteMs: doubleParseMs,
    careerStats14PlayersMs: career14PlayersMs
  };
}

function startStaticServer() {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json',
    '.json': 'application/json'
  };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const filePath = path.join(PUBLIC_DIR, urlPath === '/' ? 'index.html' : urlPath);
      if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

async function runPlaywrightBench(dataset) {
  let playwright;
  try {
    playwright = await import('@playwright/test');
  } catch {
    return null;
  }
  const { server, url } = await startStaticServer();
  const browser = await playwright.chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const page = await context.newPage();

    await page.addInitScript((seed) => {
      if (!localStorage.getItem('gn_perf_seeded')) {
        localStorage.setItem('gn_all_players', JSON.stringify(seed.allPlayers));
        localStorage.setItem('gn_players_v2', JSON.stringify(seed.players));
        localStorage.setItem('gn_history', JSON.stringify(seed.history));
        localStorage.setItem('gn_profiles', JSON.stringify(seed.profiles));
        localStorage.setItem('gn_current', JSON.stringify(seed.currentGame));
        localStorage.setItem('gn_pref_lineupintro', '0');
        localStorage.setItem('gn_pref_statmontage', '0');
        localStorage.setItem('gn_pref_dealerroll', '0');
        localStorage.setItem('gn_perf_seeded', '1');
      }
      window.__perfStats = { getItem: 0, setItem: 0, parseMs: 0, stringifyMs: 0, longTasks: [] };
      const origGet = Storage.prototype.getItem;
      const origSet = Storage.prototype.setItem;
      Storage.prototype.getItem = function (...args) { window.__perfStats.getItem++; return origGet.apply(this, args); };
      Storage.prototype.setItem = function (...args) { window.__perfStats.setItem++; return origSet.apply(this, args); };
      const origParse = JSON.parse;
      const origStringify = JSON.stringify;
      JSON.parse = function (...args) { const t = performance.now(); try { return origParse.apply(this, args); } finally { window.__perfStats.parseMs += performance.now() - t; } };
      JSON.stringify = function (...args) { const t = performance.now(); try { return origStringify.apply(this, args); } finally { window.__perfStats.stringifyMs += performance.now() - t; } };
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          new PerformanceObserver((list) => {
            for (const e of list.getEntries()) window.__perfStats.longTasks.push(+e.duration.toFixed(1));
          }).observe({ type: 'longtask', buffered: true });
        } catch {}
      }
    }, dataset);

    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(300);

    const coldLoad = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        domContentLoadedMs: +(nav?.domContentLoadedEventEnd || 0).toFixed(1),
        loadMs: +(nav?.loadEventEnd || 0).toFixed(1),
        fcpMs: +(fcp?.startTime || 0).toFixed(1),
        domNodes: document.getElementsByTagName('*').length
      };
    });

    const measureAction = async (label, fn) => {
      await page.evaluate(() => {
        window.__perfStats.getItem = 0;
        window.__perfStats.setItem = 0;
        window.__perfStats.parseMs = 0;
        window.__perfStats.stringifyMs = 0;
        window.__perfStats.longTasks = [];
      });
      const start = await page.evaluate(() => performance.now());
      await fn();
      const end = await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))));
      const stats = await page.evaluate(() => ({
        domNodes: document.getElementsByTagName('*').length,
        getItem: window.__perfStats.getItem,
        setItem: window.__perfStats.setItem,
        parseMs: +window.__perfStats.parseMs.toFixed(2),
        stringifyMs: +window.__perfStats.stringifyMs.toFixed(2),
        longTasks: window.__perfStats.longTasks.length
      }));
      return { label, ms: +(end - start).toFixed(1), ...stats };
    };

    const flows = [];
    flows.push(await measureAction('Home -> Active Scoreboard', () => page.locator('.s2-active-banner [data-s2-action="resume"]').click()));
    flows.push(await measureAction('Scoreboard -> Enter Scores modal', () => page.locator('#slice2-enter-btn').click()));
    flows.push(await measureAction('Enter scores & submit round', async () => {
      await page.evaluate(() => {
        for (const p of getActivePlayers(currentGame)) {
          scoreEntryKey('1'); scoreEntryKey('0'); scoreEntryNext();
        }
      });
      await page.locator('#score-entry-primary-btn').click();
    }));
    flows.push(await measureAction('Scoreboard -> Home', () => page.locator('#slice2-table-btn').click()));
    flows.push(await measureAction('Home -> Records (Overview)', () => page.getByRole('button', { name: 'Records', exact: true }).click()));
    flows.push(await measureAction('Records -> Past Nights', () => page.locator('#slice2-show-nights').click()));
    flows.push(await measureAction('Past Nights -> Player Passports', () => page.getByRole('button', { name: 'Player Passports', exact: true }).click()));
    flows.push(await measureAction('Passports -> Detail', () => page.locator('.profile-passport-name').first().click()));
    flows.push(await measureAction('Passport Detail -> Back', () => page.evaluate(() => closeProfileDetail())));

    return { coldLoad, flows };
  } finally {
    await browser.close();
    server.close();
  }
}

async function main() {
  const dataset = buildRealisticDataset();
  const assets = measureAppShellAssets();
  const micro = runNodeMicroBench(dataset);
  const browser = await runPlaywrightBench(dataset);
  const report = { timestamp: new Date().toISOString(), assets, micro, browser };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const saveAs = process.argv.includes('--save-baseline') ? 'perf-baseline.json' : 'perf-latest.json';
  fs.writeFileSync(path.join(OUT_DIR, saveAs), JSON.stringify(report, null, 2));

  console.log(`\n=== BACK PORCH PERF AUDIT (${saveAs}) ===`);
  console.log(`App shell total: ${assets.totalRawKB} KB raw / ${assets.totalGzKB} KB gz | Home 6 picker cards: ${assets.pickerCardsKB} KB | transition:all count: ${assets.transitionAllCount}`);
  console.log(`45-night history payload: ${micro.historyPayloadKB} KB | 2x JSON.parse per write: ${micro.doubleJsonParsePerWriteMs} ms | 14-player career scan: ${micro.careerStats14PlayersMs} ms`);
  if (browser) {
    console.log('Cold load:', browser.coldLoad);
    console.table(browser.flows);
  } else {
    console.log('Playwright not installed locally; ran static asset + Node micro-benchmark (full Playwright runs in CI or when @playwright/test is installed).');
  }
}

main().catch((err) => { console.error(err); process.exit(1); });

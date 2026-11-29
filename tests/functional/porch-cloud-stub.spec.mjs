import {expect, test} from '@playwright/test';

test.use({serviceWorkers: 'block'});

test('localhost does not call /api/sync, and a stubbed pull and push use the production request', async ({page}) => {
  const hits = [];
  page.on('request', (request) => {
    if (/\/api\//.test(request.url())) hits.push(request.url());
  });
  await page.goto('/?wipe=1', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof pullPorchCloud === 'function' && typeof BPGBackup !== 'undefined');
  expect(hits, 'boot must not call the API').toEqual([]);
  expect(await page.evaluate(() => canPorchCloud())).toBe(false);

  const result = await page.evaluate(async () => {
    const calls = [];
    const orig = window.fetch;
    window.fetch = (url, opts) => {
      calls.push({
        url: String(url),
        method: opts && opts.method,
        cache: opts && opts.cache,
        key: opts && opts.headers && opts.headers['x-porch-key'],
        body: opts && opts.body ? JSON.parse(opts.body) : null
      });
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ok: true, backup: null})
      });
    };
    const real = canPorchCloud;
    canPorchCloud = () => true;
    setPorchKey('stub-porch');
    const pulled = await pullPorchCloud();
    await pushPorchCloud();
    canPorchCloud = real;
    window.fetch = orig;
    setPorchKey('');
    return {calls, pulled, host: location.hostname, key: localStorage.getItem('gn_porch_key')};
  });

  expect(hits, 'the stub replaced fetch, so the browser made no API request').toEqual([]);
  expect(result.host).not.toBe('cardknight.vercel.app');
  expect(result.calls.map((call) => call.url)).toEqual(['/api/sync', '/api/sync']);
  expect(result.calls[0].method).toBe('POST');
  expect(result.calls[0].cache).toBe('no-store');
  expect(result.calls[1].method).toBe('PUT');
  expect(result.calls[0].key).toBe('stub-porch');
  expect(result.calls[1].key).toBe('stub-porch');
  expect(Array.isArray(result.calls[1].body.history)).toBe(true);
  expect(Array.isArray(result.calls[1].body.allPlayers)).toBe(true);
  expect(result.pulled && result.pulled.empty).toBe(true);
  expect(result.key).toBeNull();
});

test('mid-PUT local edit survives reload and reaches the cloud without being cleared by the older PUT ack', async ({page}) => {
  await page.goto('/?wipe=1', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof pullPorchCloud === 'function' && typeof schedulePorchPush === 'function');

  // Start PUT #1 (with v1 profile), make a newer edit (v2) while PUT #1 is in flight, then resolve PUT #1.
  const beforeReload = await page.evaluate(async () => {
    let resolvePut1 = null;
    const putPayloads = [];
    const origFetch = window.fetch;
    window.fetch = (url, opts) => {
      if (opts && opts.method === 'PUT') {
        putPayloads.push(JSON.parse(opts.body));
        return new Promise((resolve) => {
          resolvePut1 = () => resolve({
            ok: true,
            status: 200,
            json: async () => ({ok: true, savedAt: new Date().toISOString()})
          });
        });
      }
      return Promise.resolve({ok: true, status: 200, json: async () => ({ok: true, backup: null})});
    };
    const origCan = canPorchCloud;
    canPorchCloud = () => true;
    setPorchKey('stub-porch');
    allPlayers = ['Hazel'];
    players = ['Hazel'];
    playerProfiles = {Hazel: {avatar: 'v1.png', updatedAt: 1000}};
    saveData({fullPersist: true, syncCold: true});
    await pullPorchCloud({skipDrain: true});

    const put1 = pushPorchCloud();
    await new Promise((r) => setTimeout(r, 15));
    // Newer local edit while PUT #1 is still in flight
    playerProfiles = {Hazel: {avatar: 'v2-after-mid-put.png', updatedAt: 2000}};
    saveData({fullPersist: true, syncCold: true});
    schedulePorchPush();

    resolvePut1();
    await put1;
    const dirtyAfterPut1 = localStorage.getItem(gnKey('gn_porch_dirty'));
    canPorchCloud = origCan;
    window.fetch = origFetch;
    return {putCount: putPayloads.length, firstAvatar: putPayloads[0]?.playerProfiles?.Hazel?.avatar, dirtyAfterPut1};
  });

  expect(beforeReload).toEqual({putCount: 1, firstAvatar: 'v1.png', dirtyAfterPut1: '1'});

  // Reload the page with the persisted local state + gn_porch_dirty='1' and verify v2 reaches the cloud.
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof pullPorchCloud === 'function' && typeof BPGBackup !== 'undefined');

  const afterReload = await page.evaluate(async () => {
    const calls = [];
    const origFetch = window.fetch;
    window.fetch = (url, opts) => {
      const method = opts && opts.method;
      const body = opts && opts.body ? JSON.parse(opts.body) : null;
      calls.push({method, body});
      if (method === 'POST') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            backup: {
              savedAt: new Date(1500).toISOString(),
              allPlayers: ['Hazel'],
              players: ['Hazel'],
              history: [],
              playerProfiles: {Hazel: {avatar: 'v1.png', updatedAt: 1000}},
              currentGame: null
            }
          })
        });
      }
      return Promise.resolve({ok: true, status: 200, json: async () => ({ok: true, savedAt: new Date().toISOString()})});
    };
    const origCan = canPorchCloud;
    canPorchCloud = () => true;
    await pullPorchCloud();
    await new Promise((r) => setTimeout(r, 30));
    const dirtyAfterDrain = localStorage.getItem(gnKey('gn_porch_dirty'));
    canPorchCloud = origCan;
    window.fetch = origFetch;
    setPorchKey('');
    return {
      methods: calls.map((c) => c.method),
      uploadedAvatar: calls.find((c) => c.method === 'PUT')?.body?.playerProfiles?.Hazel?.avatar,
      dirtyAfterDrain
    };
  });

  expect(afterReload).toEqual({
    methods: ['POST', 'PUT'],
    uploadedAvatar: 'v2-after-mid-put.png',
    dirtyAfterDrain: null
  });
});

test('reconciling a paused local match with a finished cloud match updates history, Passports, and removes resumable state', async ({page}) => {
  await page.goto('/?wipe=1', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof pullPorchCloud === 'function' && window.BPGSlice2 && window.BPGRecords);

  await page.evaluate(() => {
    allPlayers = ['Hazel', 'Otis'];
    players = ['Hazel', 'Otis'];
    currentGame = null;
    history = [{
      id: 9901,
      game: 'Five Crowns',
      date: '11/28/2026',
      outcome: 'paused',
      completed: false,
      gameOver: false,
      parkedAt: 10000,
      updatedAt: 10000,
      originalRoster: ['Hazel', 'Otis'],
      rounds: [{round: 1, scores: {Hazel: 10, Otis: 15}}],
      totals: {Hazel: 10, Otis: 15},
      winners: [],
      retired: [],
      auditLog: []
    }];
    saveData({fullPersist: true, syncCold: true});
    goHome();
  });

  // Before cloud pull: paused match is resumable on Home.
  await expect(page.locator('.s2-unfinished-banner')).toBeVisible();

  // Pull finished version of match 9901 from cloud.
  const pullRes = await page.evaluate(async () => {
    const origFetch = window.fetch;
    window.fetch = () => Promise.resolve({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        backup: {
          savedAt: new Date(25000).toISOString(),
          allPlayers: ['Hazel', 'Otis'],
          players: ['Hazel', 'Otis'],
          history: [{
            id: '9901',
            game: 'Five Crowns',
            date: '11/28/2026',
            outcome: 'finished',
            completed: true,
            gameOver: true,
            finishedAt: 25000,
            updatedAt: 25000,
            originalRoster: ['Hazel', 'Otis'],
            rounds: [
              {round: 1, scores: {Hazel: 10, Otis: 15}},
              {round: 2, scores: {Hazel: 0, Otis: 20}}
            ],
            totals: {Hazel: 10, Otis: 35},
            winners: ['Hazel'],
            retired: [],
            auditLog: []
          }],
          playerProfiles: {},
          currentGame: null
        }
      })
    });
    const origCan = canPorchCloud;
    canPorchCloud = () => true;
    setPorchKey('stub-porch');
    const res = await pullPorchCloud({skipDrain: true});
    canPorchCloud = origCan;
    window.fetch = origFetch;
    setPorchKey('');
    return {
      historyChanged: res?.historyChanged,
      count: history.length,
      outcome: history[0]?.outcome,
      completed: history[0]?.completed,
      winners: history[0]?.winners
    };
  });

  expect(pullRes).toEqual({
    historyChanged: true,
    count: 1,
    outcome: 'finished',
    completed: true,
    winners: ['Hazel']
  });

  // Finished match is no longer resumable on Home.
  await expect(page.locator('.s2-unfinished-banner')).toHaveCount(0);

  // Player Passports reflect the reconciled finished win cleanly.
  await page.evaluate(() => showProfiles());
  await expect(page.locator('#profiles-grid')).toBeVisible();
  const passports = await page.evaluate(() => {
    const out = {};
    document.querySelectorAll('.profile-passport-card').forEach((card) => {
      const name = card.querySelector('.profile-passport-name')?.textContent?.trim();
      const stats = [...card.querySelectorAll('.profile-mini-stat')].map((el) => ({
        label: el.querySelector('span')?.textContent?.trim(),
        value: el.querySelector('strong')?.textContent?.trim()
      }));
      const games = stats.find((row) => row.label === 'Games');
      const wins = stats.find((row) => row.label === 'Wins');
      if (name) out[name] = {wins: Number(wins?.value), games: Number(games?.value)};
    });
    return out;
  });
  expect(passports.Hazel).toEqual({wins: 1, games: 1});
  expect(passports.Otis).toEqual({wins: 0, games: 1});
});

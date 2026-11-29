import {expect, test} from '@playwright/test';

// Release checks for the bpg2 candidate: interruptions, rename keeps one history,
// and an honest "Saved on this device". Fictional names only.
test.use({serviceWorkers: 'block', viewport: {width: 1024, height: 768}});

async function boot(page) {
  page.pageErrors = [];
  page.on('pageerror', (error) => page.pageErrors.push(String(error && error.message)));
  await page.goto('/', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof saveData === 'function' && window.BPGSlice2 && window.BPGRecords);
}
test.afterEach(async ({page}) => { expect(page?.pageErrors || []).toEqual([]); });

async function liveFiveCrowns(page) {
  await page.evaluate(() => {
    const n = ['Hazel', 'Otis', 'Juniper'];
    localStorage.clear(); allPlayers = n.slice(); players = n.slice(); history = []; prefs.lineupIntro = false; prefs.dealerRoll = false;
    currentGame = {id: 5501, name: 'Five Crowns', originalRoster: n.slice(), currentRound: 2, maxRounds: 11,
      rounds: [{round: 1, scores: {Hazel: 10, Otis: 0, Juniper: 25}}], totals: {Hazel: 10, Otis: 0, Juniper: 25},
      retired: [], currentScoreDrafts: {}, completed: false, winners: [], auditLog: []};
    saveData({fullPersist: true}); goActiveMatch();
  });
  await expect(page.locator('#game-screen')).toBeVisible();
}
const keyBtn = (page, d) => page.locator('#score-entry-modal .score-entry-key', {hasText: d}).first();
const committed = (page) => page.evaluate(() => ({rounds: currentGame.rounds.length, totals: {...currentGame.totals}}));
const stored = (page) => page.evaluate(() => { const g = JSON.parse(localStorage.getItem(gnKey('gn_current')) || 'null'); return g && {rounds: g.rounds.length, totals: g.totals}; });

test('closing the keypad mid-entry asks first; keeping or discarding never touches committed scores', async ({page}) => {
  await boot(page);
  await liveFiveCrowns(page);
  const before = await committed(page);
  await page.locator('#slice2-enter-btn').click();
  await keyBtn(page, '7').click();
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); d.dismiss(); });
  await page.keyboard.press('Escape');
  expect(asked).toMatch(/Discard score entry changes\?/);
  await expect(page.locator('#score-entry-modal'), 'Keep editing leaves the keypad open').not.toHaveClass(/hidden/);
  page.once('dialog', (d) => d.accept());
  await page.keyboard.press('Escape');
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  expect(await committed(page)).toEqual(before);
  expect(await stored(page)).toEqual(before);
});

test('reloading or leaving mid-entry keeps committed scores, restores exact player/field draft state, and adds no half round', async ({page}) => {
  await boot(page);
  await liveFiveCrowns(page);
  const before = await committed(page);
  await page.locator('#slice2-enter-btn').click();
  const firstPlayer = await page.evaluate(() => scoreEntryModalState.activePlayer);
  await keyBtn(page, '9').click();
  await page.locator('#score-entry-modal .score-entry-key.next').click();
  const secondPlayer = await page.evaluate(() => scoreEntryModalState.activePlayer);
  expect(secondPlayer).not.toBe(firstPlayer);
  await keyBtn(page, '4').click();
  const expectedBeforeReload = await page.evaluate(() => ({
    values: {...scoreEntryModalState.values},
    acknowledged: {...scoreEntryModalState.acknowledged},
    dirty: {...scoreEntryModalState.dirty},
    activePlayer: scoreEntryModalState.activePlayer,
    activeField: scoreEntryModalState.activeField,
    scope: scoreEntryModalState.draftScope
  }));
  expect(expectedBeforeReload.values[firstPlayer]).toBe('9');
  expect(expectedBeforeReload.values[secondPlayer]).toBe('4');

  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.BPGSlice2 && currentGame && currentGame.id === 5501);
  await expect(page.locator('#game-screen')).toBeVisible();
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  expect(await committed(page)).toEqual(before);

  // Verify the full recoverable draft payload was persisted in localStorage before reopening.
  const persistedDraft = await page.evaluate((scope) => JSON.parse(localStorage.getItem(interruptedEntryKey(scope)) || 'null'), expectedBeforeReload.scope);
  expect(persistedDraft?.values).toEqual(expectedBeforeReload.values);
  expect(persistedDraft?.acknowledged).toEqual(expectedBeforeReload.acknowledged);
  expect(persistedDraft?.dirty).toEqual(expectedBeforeReload.dirty);
  expect(persistedDraft?.activePlayer).toBe(expectedBeforeReload.activePlayer);
  expect(persistedDraft?.activeField).toBe(expectedBeforeReload.activeField);

  await page.locator('#slice2-enter-btn').click();
  const restored = await page.evaluate(() => ({
    values: {...scoreEntryModalState.values},
    acknowledged: {...scoreEntryModalState.acknowledged},
    dirty: {...scoreEntryModalState.dirty},
    activePlayer: scoreEntryModalState.activePlayer,
    activeField: scoreEntryModalState.activeField
  }));
  // Assert exact player-to-value mapping (never sorted values, which would mask swapped players).
  expect(restored.values).toEqual(expectedBeforeReload.values);
  expect(restored.values[firstPlayer]).toBe('9');
  expect(restored.values[secondPlayer]).toBe('4');
  expect(restored.acknowledged).toEqual(expectedBeforeReload.acknowledged);
  expect(restored.dirty).toEqual(expectedBeforeReload.dirty);
  expect(restored.activePlayer).toBe(expectedBeforeReload.activePlayer);
  expect(restored.activeField).toBe(expectedBeforeReload.activeField);
  expect(await committed(page)).toEqual(before);

  page.once('dialog', d => d.accept());
  await page.keyboard.press('Escape');
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  await page.reload();
  await expect(page.locator('#game-screen')).toBeVisible();
  await page.locator('#slice2-enter-btn').click();
  expect(await page.evaluate(() => ({...scoreEntryModalState.values}))).toEqual({Hazel: '', Otis: '', Juniper: ''});

  // Verify an active-seat / acknowledge-only change (without changing values) is also persisted across reload.
  const targetSeat = await page.evaluate(() => {
    const other = scoreEntryModalState.players.find((p) => p !== scoreEntryModalState.activePlayer);
    const idx = scoreEntryModalState.players.indexOf(other);
    selectScoreEntryPlayer(idx);
    scoreEntryModalState.skipped[other] = true;
    return other;
  });
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.BPGSlice2 && currentGame && currentGame.id === 5501);
  await page.locator('#slice2-enter-btn').click();
  const seatRestored = await page.evaluate(() => ({
    activePlayer: scoreEntryModalState.activePlayer,
    skipped: {...scoreEntryModalState.skipped}
  }));
  expect(seatRestored.activePlayer).toBe(targetSeat);
  expect(seatRestored.skipped[targetSeat]).toBe(true);
  page.once('dialog', d => d.accept());
  await page.keyboard.press('Escape');
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);

  // Leave for the table and come back: same game, same round.
  await page.locator('#slice2-table-btn').click();
  await expect(page.locator('#slice2-home')).toBeVisible();
  await page.locator('.s2-banner:not(.s2-unfinished-banner) [data-s2-action="resume"]').click();
  expect(await committed(page)).toEqual(before);
  expect(await stored(page)).toEqual(before);
});

test('renaming a player keeps one person with one history in Records and Passports, after reload too', async ({page}) => {
  await boot(page);
  await page.evaluate(() => {
    const night = (id, date, scores, winner) => ({id, game: 'Five Crowns', date, originalRoster: Object.keys(scores), maxRounds: 1,
      rounds: [{round: 1, scores}], totals: {...scores}, winners: [winner], retired: [], auditLog: [], completed: true, gameOver: true, outcome: 'finished'});
    localStorage.clear(); currentGame = null;
    allPlayers = ['Rafael', 'Hazel', 'Otis']; players = ['Hazel', 'Otis'];
    history = [night(9101, '11/01/2026', {Rafael: 5, Hazel: 20}, 'Rafael'), night(9102, '11/08/2026', {Rafael: 30, Otis: 10}, 'Otis')];
    saveData({fullPersist: true, syncCold: true});
    showProfiles(); openProfileDetail('Rafael');
  });
  await page.locator('#profile-detail-view [aria-label="Change name"]').click();
  await page.locator('#rename-input').fill('Rafe');
  await page.keyboard.press('Enter');
  const check = async () => {
    const s = await page.evaluate(() => {
      const t = BPGRecords.careerWinTally(history, {scorebook: BPGScorebook});
      const rows = Object.values(t.players || {});
      return {names: rows.map((r) => r.name).sort(), rafe: rows.find((r) => r.name === 'Rafe'), all: allPlayers.slice(),
        anyOld: JSON.stringify(history).includes('Rafael')};
    });
    expect(s.anyOld, 'no history row keeps the old name').toBe(false);
    expect(s.names).not.toContain('Rafael');
    expect(s.rafe).toMatchObject({wins: 1});
    expect(s.all.filter((n) => n === 'Rafe')).toHaveLength(1);
    await page.evaluate(() => showProfiles());
    await expect(page.locator('#profiles-screen')).not.toContainText('Rafael');
    await expect(page.locator('#profiles-screen')).toContainText('Rafe');
    await page.evaluate(() => showHistory());
    await page.locator('#slice2-show-nights').click();
    await expect(page.locator('#slice2-records, #history-screen').first()).not.toContainText('Rafael');
  };
  await check();
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.BPGRecords && Array.isArray(history) && history.length === 2);
  await check();
});

test('renaming into an existing name merges into one person, from the setup sheet, after a confirm', async ({page}) => {
  // The brief's example is a nickname that already has its own history; fictional stand-ins here.
  await boot(page);
  await page.evaluate(() => {
    const night = (id, scores, winner) => ({id, game: 'Five Crowns', date: '11/0' + (id % 10) + '/2026', originalRoster: Object.keys(scores), maxRounds: 1,
      rounds: [{round: 1, scores}], totals: {...scores}, winners: [winner], retired: [], auditLog: [], completed: true, gameOver: true, outcome: 'finished'});
    localStorage.clear(); currentGame = null;
    allPlayers = ['Hazel', 'Otis', 'Rafael', 'Bea']; players = ['Hazel', 'Otis'];
    history = [night(9201, {Rafael: 5, Hazel: 20}, 'Rafael'), night(9202, {Bea: 3, Otis: 10}, 'Bea')];
    saveData({fullPersist: true, syncCold: true}); goHome();
  });
  await page.locator('.s2-pick .s2-avatar-edit[data-s2-player="Rafael"]').click();
  await page.locator('#player-edit-rename').click();
  await page.locator('#rename-input').fill('Bea');
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); d.accept(); });
  await page.keyboard.press('Enter');
  expect(asked).toMatch(/Merge "Rafael" into "Bea"\?/);
  await expect(page.locator('#player-edit-name')).toHaveText('Bea');
  expect(await page.evaluate(() => editingPlayerProfile), 'the sheet still edits the merged player').toBe('Bea');
  const check = async () => {
    const s = await page.evaluate(() => {
      const t = BPGRecords.careerWinTally(history, {scorebook: BPGScorebook});
      return {bea: Object.values(t.players || {}).find((r) => r.name === 'Bea'), old: JSON.stringify(history).includes('Rafael'), beas: allPlayers.filter((n) => n === 'Bea').length, rafael: allPlayers.includes('Rafael')};
    });
    expect(s).toMatchObject({old: false, beas: 1, rafael: false});
    expect(s.bea).toMatchObject({wins: 2});
  };
  await check();
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.BPGRecords && Array.isArray(history) && history.length === 2);
  await check();
});

test('"Saved on this device" appears only after a real save', async ({page}) => {
  await boot(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.BPGSlice2);
  await expect(page.locator('#save-indicator')).toBeHidden();
  await page.locator('#quick-add-player').fill('Marigold');
  await page.locator('#quick-add-player').press('Enter');
  await expect(page.locator('#save-indicator')).toBeVisible();
  await expect(page.locator('#save-indicator')).toHaveText(/Saved on this device/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem(gnKey('gn_all_players')) || '[]'))).toContain('Marigold');
});

test('a full device warns, keeps every score on screen, keeps the last saved copy, and saves once there is room', async ({page}) => {
  await boot(page);
  await liveFiveCrowns(page);
  const before = await stored(page);
  await page.evaluate(() => {
    window.__realSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (/gn_|gameNight/.test(k)) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; }
      return window.__realSetItem.call(this, k, v);
    };
  });
  // The keypad starts with the dealer (Otis), then Hazel, then Juniper.
  await page.locator('#slice2-enter-btn').click();
  for (const d of ['3', '6', '2']) {
    await keyBtn(page, d).click();
    if (d !== '2') await page.locator('#score-entry-modal .score-entry-key.next').click();
  }
  await page.locator('#score-entry-primary-btn').click();
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/, {timeout: 8000});
  const ind = page.locator('#save-indicator');
  await expect(ind).toBeVisible();
  await expect(ind).toHaveText(/Not saved yet: this device is full\. Your scores are still here\./);
  await expect(ind).not.toHaveText(/Saved on this device/);
  await expect(page.locator('body')).toContainText(/This device is full/);
  expect(await committed(page)).toEqual({rounds: 2, totals: {Hazel: 16, Otis: 3, Juniper: 27}});
  expect(await stored(page), 'the last saved copy is not replaced or lost').toEqual(before);
  await page.evaluate(() => { Storage.prototype.setItem = window.__realSetItem; });
  await expect(ind).toHaveText(/Saved on this device/, {timeout: 8000});
  expect(await stored(page)).toEqual({rounds: 2, totals: {Hazel: 16, Otis: 3, Juniper: 27}});
});

test('Wizard recovery keeps an interrupted bid with its match, round, and phase', async ({page}) => {
  await boot(page);
  await liveFiveCrowns(page);
  await page.evaluate(() => {
    Object.assign(currentGame,{name:'Wizard',wizardPhase:'bidding',currentBids:{}});
    saveData();
    renderGame();
  });
  await page.locator('#slice2-enter-btn').click();
  const bidder = await page.evaluate(() => scoreEntryModalState.activePlayer);
  await keyBtn(page, '1').click();
  const readDraft = () => page.evaluate(() => ({
    phase:scoreEntryModalState.mode.kind, values:{...scoreEntryModalState.values}
  }));
  const emptyBids = {Hazel: '', Otis: '', Juniper: ''};
  await page.reload();
  await expect(page.locator('#game-screen')).toBeVisible();
  await page.locator('#slice2-enter-btn').click();
  expect(await readDraft()).toEqual({phase:'wizard-bids',values:{...emptyBids, [bidder]:'1'}});
  await page.reload();
  for (const [patch,phase] of [
    [{wizardPhase:'scoring'},'wizard-tricks'],
    [{wizardPhase:'bidding',currentRound:3},'wizard-bids'],
    [{currentRound:2,id:'different-match',gameId:'different-match'},'wizard-bids']
  ]) {
    await expect(page.locator('#game-screen')).toBeVisible();
    await page.evaluate(change=>{Object.assign(currentGame,change);saveData();renderGame();},patch);
    await page.locator('#slice2-enter-btn').click();
    expect(await readDraft()).toEqual({phase,values:emptyBids});
    await page.keyboard.press('Escape');
    await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  }
});

test('discard also clears interrupted scores saved by a visit to Home', async ({page}) => {
  await boot(page);
  await liveFiveCrowns(page);
  const before=await committed(page);
  await page.locator('#slice2-enter-btn').click();
  const firstPlayer = await page.evaluate(() => scoreEntryModalState.activePlayer);
  await keyBtn(page, '7').click();
  await page.evaluate(()=>leaveMatchToTable());
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  await page.reload();
  await expect(page.locator('#game-screen')).toBeVisible();
  await page.locator('#slice2-enter-btn').click();
  expect(await page.evaluate(()=>({...scoreEntryModalState.values}))).toEqual({Hazel: '', Otis: '', Juniper: '', [firstPlayer]: '7'});
  page.once('dialog',dialog=>dialog.accept());
  await page.keyboard.press('Escape');
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  await page.reload();
  await expect(page.locator('#game-screen')).toBeVisible();
  await page.locator('#slice2-enter-btn').click();
  expect(await page.evaluate(()=>({...scoreEntryModalState.values}))).toEqual({Hazel: '', Otis: '', Juniper: ''});
  expect(await committed(page)).toEqual(before);
});

test('stale score sheet refuses submission when the match advances underneath and preserves the old draft', async ({page}) => {
  await boot(page);
  await liveFiveCrowns(page);
  await page.locator('#slice2-enter-btn').click();
  const firstPlayer = await page.evaluate(() => scoreEntryModalState.activePlayer);
  const oldScope = await page.evaluate(() => scoreEntryModalState.draftScope);
  // Enter a full round of stale scores in the open sheet (without submitting yet)
  for (const d of ['8', '3', '5']) {
    await keyBtn(page, d).click();
    if (d !== '5') await page.locator('#score-entry-modal .score-entry-key.next').click();
  }
  const staleValues = await page.evaluate(() => ({...scoreEntryModalState.values}));

  // Simulate cloud pull / another device advancing the live match to Round 3 while the Round 2 sheet is open
  await page.evaluate(() => {
    currentGame.rounds.push({round: 2, scores: {Hazel: 2, Otis: 4, Juniper: 6}});
    currentGame.totals = {Hazel: 12, Otis: 4, Juniper: 31};
    currentGame.currentRound = 3;
    currentGame.updatedAt = Date.now() + 5000;
    currentGame.auditLog.push({ts: Date.now(), action: 'R2 scored on another device'});
  });

  // Clicking Submit on the stale sheet must NOT submit Round 3 or copy old values into Round 3 drafts
  await page.locator('#score-entry-primary-btn').click();
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);
  const afterStale = await page.evaluate((scope) => ({
    rounds: currentGame.rounds.length,
    currentRound: currentGame.currentRound,
    totals: {...currentGame.totals},
    currentScoreDrafts: {...(currentGame.currentScoreDrafts || {})},
    preservedOldDraft: JSON.parse(localStorage.getItem(interruptedEntryKey(scope)) || 'null')
  }), oldScope);
  expect(afterStale.rounds).toBe(2);
  expect(afterStale.currentRound).toBe(3);
  expect(afterStale.totals).toEqual({Hazel: 12, Otis: 4, Juniper: 31});
  expect(afterStale.currentScoreDrafts).toEqual({});
  expect(afterStale.preservedOldDraft?.values).toEqual(staleValues);
  expect(afterStale.preservedOldDraft?.values?.[firstPlayer]).toBe('8');

  // Reopening entry starts cleanly on Round 3 with empty drafts.
  await page.locator('#slice2-enter-btn').click();
  expect(await page.evaluate(() => ({
    round: scoreEntryModalState.targetToken.round,
    values: {...scoreEntryModalState.values}
  }))).toEqual({round: 3, values: {Hazel: '', Otis: '', Juniper: ''}});
  await page.keyboard.press('Escape');
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);

  // Also test the Canasta / Hand & Foot round-editor path: mutating currentGame underneath blocks stale save.
  await page.evaluate(() => {
    const sides = BPGHandFoot.buildSides(['Hazel', 'Otis', 'Juniper', 'Silas'], 'teams');
    const round1 = BPGHandFoot.persistTeamRound(1, {
      'Hazel & Otis': {basic: 500, count: 100, got22: false, wentOut: true, cardsLeft: 0},
      'Juniper & Silas': {basic: 300, count: 50, got22: false, wentOut: false, cardsLeft: 20}
    }, sides);
    currentGame = {
      id: 5509, gameId: 5509, name: 'Hand and Foot',
      originalRoster: ['Hazel', 'Otis', 'Juniper', 'Silas'],
      currentRound: 2, maxRounds: 4,
      handFoot: {format: 'teams', sides},
      rounds: [round1],
      totals: {Hazel: 700, Otis: 700, Juniper: 330, Silas: 330},
      retired: [], currentScoreDrafts: {}, auditLog: [{ts: 1000, action: 'R1 scored'}],
      updatedAt: 1000, completed: false, winners: []
    };
    saveData({fullPersist: true, syncCold: true});
    goActiveMatch();
    openHandFootRoundEditor('Hazel & Otis', 0);
    // Simulate typing a change in the open round editor
    scoreEntryModalState.values['Hazel & Otis'].basic = '1500';
    scoreEntryModalState.values['Hazel & Otis'].confirmed.basic = true;
  });

  const hfEditScope = await page.evaluate(() => scoreEntryModalState.draftScope);
  // Advance/mutate the live match underneath the open Canasta round editor
  await page.evaluate(() => {
    currentGame.updatedAt = 999999;
    currentGame.auditLog.push({ts: 999999, action: 'R1 updated remotely'});
  });
  await page.evaluate(() => submitScoreEntryModal());
  await expect(page.locator('#score-entry-modal')).toHaveClass(/hidden/);

  const hfAfter = await page.evaluate((scope) => ({
    r1Hazel: currentGame.rounds[0].scores.Hazel,
    totals: {...currentGame.totals},
    preserved: JSON.parse(localStorage.getItem(interruptedEntryKey(scope)) || 'null')
  }), hfEditScope);
  expect(hfAfter.r1Hazel).toBe(700);
  expect(hfAfter.totals).toMatchObject({Hazel: 700, Otis: 700, Juniper: 330, Silas: 330});
  expect(hfAfter.preserved?.values?.['Hazel & Otis']?.basic).toBe('1500');
});

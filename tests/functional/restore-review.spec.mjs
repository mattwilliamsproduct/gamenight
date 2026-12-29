import {expect, test} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test.use({serviceWorkers: 'block'});

const players = ['Ava', 'Ben'];
const nights = [1, 2].map(id => ({
  id, game: 'Five Crowns', originalRoster: players, completed: true,
  rounds: [{round: 1, scores: {Ava: 4, Ben: 20}}],
  totals: {Ava: 4, Ben: 20}, winners: ['Ava'], countResult: id === 2
}));
const reviews = {decisions: {
  1: {decision: 'counted', reviewedAt: '2026-11-12T00:00:00.000Z'},
  2: {decision: 'not_counted', reviewedAt: '2026-11-13T00:00:00.000Z'}
}};

async function results(page) {
  return page.evaluate(() => ({
    counted: currentBackupState().history.map(row => BPGScorebook.countsForTallies(row)),
    wins: getProfileSummary('Ava', '').wins,
    decisions: readHistoryReviewStore()
  }));
}

test.beforeEach(async ({page}) => {
  await page.goto('/');
  await page.evaluate(({players, nights, reviews}) => {
    localStorage.setItem('gn_all_players', JSON.stringify(players));
    localStorage.setItem('gn_history', JSON.stringify(nights));
    localStorage.setItem('gn_history_review', JSON.stringify(reviews));
  }, {players, nights, reviews});
  await page.reload();
});

test('download and restore preserve reviewed wins on a fresh device, including repeat import', async ({page}) => {
  const expected = {counted: [true, false], wins: 1, decisions: reviews};
  expect(await results(page)).toEqual(expected);
  const download = page.waitForEvent('download');
  await page.evaluate(() => exportData());
  const file = await readFile(await (await download).path(), 'utf8');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  expect((await results(page)).wins).toBe(0);
  for (let i = 0; i < 2; i++) {
    await page.evaluate(text => { importBackupText(text); confirmRestore(); }, file);
    expect(await results(page)).toEqual(expected);
    await page.reload();
    expect(await results(page)).toEqual(expected);
  }
});

test('failed and interrupted restores recover the prior book and review choices', async ({page}) => {
  const before = await results(page);
  const incoming = {history: [{...nights[0], id: 3}], historyReview: {decisions: {3: 'counted'}}};
  const download = page.waitForEvent('download');
  const interrupted = await page.evaluate(book => {
    importBackupText(JSON.stringify(book));
    const original = Storage.prototype.removeItem;
    let captured;
    Storage.prototype.removeItem = function(key) {
      if (key === 'gn_restore_pending' && !captured) {
        captured = {...localStorage};
        throw new Error('simulate interruption before commit');
      }
      return original.call(this, key);
    };
    try { confirmRestore(); } finally { Storage.prototype.removeItem = original; }
    return captured;
  }, incoming);
  expect(JSON.parse(interrupted.gn_history_review).decisions[3]).toBe('counted');
  const recovery = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  expect(recovery.historyReview).toEqual(reviews);
  expect(recovery).not.toHaveProperty('previousReview');
  expect(await results(page)).toEqual(before);
  await page.evaluate(state => {
    for (const [key, value] of Object.entries(state)) localStorage.setItem(key, value);
  }, interrupted);
  await page.reload();
  expect(await results(page)).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem('gn_restore_pending'))).toBeNull();
});

test('a missing choice updates cached wins without replacing a local choice or adding games', async ({page}) => {
  await page.evaluate(() => {
    localStorage.setItem('gn_history_review', JSON.stringify({decisions: {2: 'not_counted'}}));
  });
  await page.reload();
  expect((await results(page)).wins).toBe(0);
  const local = await page.evaluate(({nights, reviews}) => {
    const legacy = JSON.stringify({history: nights});
    importBackupText(legacy);
    confirmRestore();
    const prior = readHistoryReviewStore();
    const plan = importBackupText(JSON.stringify({history: nights,
      historyReview: {decisions: {1: reviews.decisions[1], 2: 'counted'}}}));
    confirmRestore();
    return {prior, added: plan.added.games};
  }, {nights, reviews});
  expect(local).toEqual({prior: {decisions: {2: 'not_counted'}}, added: 0});
  expect(await results(page)).toEqual({counted: [true, false], wins: 1,
    decisions: {decisions: {1: reviews.decisions[1], 2: 'not_counted'}}});
});

test('a blocked review write cancels the restore', async ({page}) => {
  const before = await results(page);
  const blocked = await page.evaluate(night => {
    const original = Storage.prototype.setItem;
    let failed = false;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'gn_history_review') {
        failed = true;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
    try {
      importBackupText(JSON.stringify({history: [{...night, id: 3}], historyReview: {decisions: {3: 'counted'}}}));
      confirmRestore();
    } finally { Storage.prototype.setItem = original; }
    return failed;
  }, nights[0]);
  expect(blocked).toBe(true);
  expect(await results(page)).toEqual(before);
  await page.reload();
  expect(await results(page)).toEqual(before);
});

import {expect, test} from '@playwright/test';

test.use({serviceWorkers: 'block', viewport: {width: 1194, height: 834}});

test('retiring a player in 7-player Five Crowns frees a seat for a 7th active player while blocking an 8th', async ({page}) => {
  await page.goto('/', {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => typeof saveData === 'function' && typeof goActiveMatch === 'function');

  await page.evaluate(() => {
    localStorage.clear();
    const roster = ['Owen', 'Nora', 'Priya', 'Theo', 'Ruby', 'Felix', 'June'];
    allPlayers = [...roster, 'Marco', 'Vera'];
    players = roster.slice();
    history = [];
    prefs.lineupIntro = false;
    prefs.dealerRoll = false;
    currentGame = {
      id: 9201,
      name: 'Five Crowns',
      originalRoster: roster.slice(),
      currentRound: 3,
      maxRounds: 11,
      rounds: [
        {round: 1, scores: {Owen: 5, Nora: 8, Priya: 12, Theo: 10, Ruby: 6, Felix: 14, June: 18}},
        {round: 2, scores: {Owen: 0, Nora: 4, Priya: 9, Theo: 7, Ruby: 11, Felix: 8, June: 10}}
      ],
      totals: {Owen: 5, Nora: 12, Priya: 21, Theo: 17, Ruby: 17, Felix: 22, June: 28},
      hailMaryUsed: [],
      retired: ['Priya'],
      currentScoreDrafts: {},
      auditLog: [],
      winners: [],
      completed: false
    };
    saveData();
    goActiveMatch();
  });

  // 6 active players (Priya retired): adding Marco as 7th active player must succeed.
  await page.locator('#actions-btn').click();
  await page.locator('#actions-add-player-btn').click();
  await expect(page.locator('#add-player-modal')).toBeVisible();
  await page.locator('#midgame-add-player-input').fill('Marco');
  await page.locator('#add-player-modal').getByRole('button', {name: 'Add', exact: true}).click();
  await expect(page.locator('#midgame-player-name-error')).toBeHidden();
  await expect(page.locator('#midgame-add-confirm')).toBeVisible();
  await page.locator('#midgame-add-confirm').getByRole('button', {name: /Add/i}).click();
  await expect(page.locator('#add-player-modal')).toBeHidden();

  const afterJoin = await page.evaluate(() => ({
    active: getActivePlayers(currentGame),
    retired: currentGame.retired,
    priyaR1: currentGame.rounds[0].scores.Priya,
    priyaR2: currentGame.rounds[1].scores.Priya,
    marcoTotal: currentGame.totals.Marco
  }));
  expect(afterJoin.active).toHaveLength(7);
  expect(afterJoin.active).toContain('Marco');
  expect(afterJoin.retired).toEqual(['Priya']);
  expect(afterJoin.priyaR1).toBe(12);
  expect(afterJoin.priyaR2).toBe(9);
  expect(Number.isFinite(afterJoin.marcoTotal)).toBe(true);

  // Now 7 active players are seated: adding an 8th active player (Vera) must be blocked with mid-game copy.
  await page.locator('#actions-btn').click();
  await page.locator('#actions-add-player-btn').click();
  await expect(page.locator('#add-player-modal')).toBeVisible();
  await page.locator('#midgame-add-player-input').fill('Vera');
  await page.locator('#add-player-modal').getByRole('button', {name: 'Add', exact: true}).click();
  await expect(page.locator('#midgame-player-name-error')).toBeVisible();
  await expect(page.locator('#midgame-player-name-error')).toHaveText('Five Crowns plays up to 7 active players. Retire a player first.');
  await expect(page.locator('#midgame-add-confirm')).toBeHidden();
});

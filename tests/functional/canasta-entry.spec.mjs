import {execSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect, test, webkit} from '@playwright/test';
import {freshTable, openScoreEntry, readGame, silencePorchPrompts, startHandFoot, submitEntry} from '../helpers/hand-foot.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const sha = execSync('git rev-parse --short HEAD', {cwd: root}).toString().trim();
const evidenceDir = join(root, 'test-results/functional-evidence/canasta-entry');
const artifactDir = 'test-results/functional-evidence';
mkdirSync(evidenceDir, {recursive: true});
mkdirSync(artifactDir, {recursive: true});

test.use({serviceWorkers: 'block'});

async function saveShot(page, name) {
  const file = `${sha}-${name}.png`;
  await page.screenshot({path: join(evidenceDir, file), fullPage: false});
  await page.screenshot({path: join(artifactDir, file), fullPage: false});
}

async function openCanasta(page, names) {
  await freshTable(page);
  await startHandFoot(page, {names});
  await openScoreEntry(page);
  await expect(page.locator('#score-entry-context')).toContainText(/Round 1 of 4 · Meld minimum 50/);
}

async function press(page, value) {
  const tokens = [];
  const text = String(value);
  if (text.startsWith('-')) {
    tokens.push('-');
    for (const ch of text.slice(1)) tokens.push(ch);
  } else {
    for (const ch of text) tokens.push(ch);
  }
  tokens.push('next');
  await page.evaluate((list) => {
    list.forEach((token) => token === 'next' ? scoreEntryNext() : scoreEntryKey(token));
  }, tokens);
}

test.beforeEach(async ({page}) => {
  await silencePorchPrompts(page);
});

test('iPad landscape shows the five Canasta inputs and blocks a blank round', async ({page}) => {
  test.setTimeout(120000);
  await page.setViewportSize({width: 1024, height: 768});
  await openCanasta(page, ['Ann', 'Bo', 'Cy', 'Dee']);
  await expect(page.locator('.hf-team-card')).toHaveCount(2);
  await expect(page.locator('.hf-team-card.is-active .hf-total-state')).toHaveText('Not ready');
  await expect(page.locator('.hf-team-card.is-active .hf-total-num')).toHaveText('—');
  await expect(page.locator('.score-entry-selected-card')).toBeHidden();
  await expect(page.locator('#hf-rate-bar')).toBeHidden();
  await expect(page.locator('#hf-keypad-help')).toBeVisible();
  await expect(page.locator('#hf-keypad-help')).toContainText('Red 3s, clean, dirty, and sevens.');
  await expect(page.locator('.hf-team-card .hf-help')).toHaveCount(0);
  await expect(page.locator('#score-entry-primary-btn')).toBeDisabled();
  await expect(page.locator('#score-entry-zero-note')).toContainText(/Went out/);
  await saveShot(page, 'canasta-empty-1024x768-chromium');

  await press(page, '1600');
  await expect(page.locator('#hf-keypad-help')).toContainText('Card points still in hand');
  await page.locator('.hf-team-card.is-active .hf-num[data-field="count"]').click();
  await expect(page.locator('#hf-keypad-help')).toContainText('Card points before subtracting cards left.');
  await press(page, '-40');
  // Next from Team 1 Count moves to Team 2 Count; tap Team 1 Got the 22 to inspect Team 1's live math.
  await page.locator('.hf-team-card').first().locator('input[data-check="got22"]').first().click();
  await expect(page.locator('.hf-team-card.is-active .hf-total')).toHaveAttribute('data-ready', '0');
  await expect(page.locator('#score-entry-review-btn')).toBeHidden();
  await expect(page.locator('#hf-guide-btn')).toBeVisible();
  await page.locator('#hf-guide-btn').click();
  await expect(page.locator('#hf-guide-popover')).toBeVisible();
  await page.locator('#hf-guide-popover .hf-guide-close').click();
  await expect(page.locator('#hf-guide-popover')).toBeHidden();
  await expect(page.locator('.hf-team-card.is-active .hf-total-state')).toBeHidden();
  await page.locator('.hf-team-card.is-active .hf-total').click();
  await expect(page.locator('.hf-team-card.is-active .hf-total-state')).toBeVisible();
  await expect(page.locator('.hf-team-card.is-active .hf-total-state')).toHaveText('Basic 1600 + Count -40 + Got the 22 100');
  await page.locator('.hf-team-card.is-active .hf-total').click();
  await expect(page.locator('.hf-team-card.is-active .hf-total-state')).toBeHidden();
  await expect(page.locator('.hf-team-card.is-active .hf-total-num')).toHaveText('1660');
  await expect(page.locator('#score-entry-primary-btn')).toBeDisabled();
  await saveShot(page, 'canasta-partial-1024x768-chromium');

  // In 2v2 team Canasta, checking Went out enables Submit and never disables or wipes Cards left (partners still hold cards).
  await page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"]').click();
  await press(page, '12');
  await page.locator('.hf-team-card').nth(1).locator('input[data-check="wentOut"]').click();
  await expect(page.locator('#score-entry-primary-btn')).toBeEnabled();
  await expect(page.locator('.hf-confirm')).toHaveCount(0);
  await expect(page.locator('.hf-team-card').nth(1).locator('input[data-check="wentOut"]')).toBeChecked();
  await expect(page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"]')).toBeEnabled();
  await expect(page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('12');

  await page.locator('.hf-team-card').first().locator('input[data-check="wentOut"]').click();
  await expect(page.locator('.hf-confirm')).toHaveCount(0);
  await expect(page.locator('.hf-team-card').first().locator('input[data-check="wentOut"]')).toBeChecked();
  await expect(page.locator('.hf-team-card').nth(1).locator('input[data-check="wentOut"]')).not.toBeChecked();
  await expect(page.locator('.hf-team-card').first().locator('.hf-num[data-field="cardsLeft"]')).toBeEnabled();
  await expect(page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('12');
});

test('soft-confirm zeros allows submitting blank Canasta fields with 1-tap confirm', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 768});
  await openCanasta(page, ['Ann', 'Bo']);
  // Submit requires Went out first, then is never hard-blocked on blank numeric fields.
  await expect(page.locator('#score-entry-primary-btn')).toBeDisabled();
  await press(page, '500');
  await page.locator('.hf-team-card').first().locator('input[data-check="wentOut"]').click();
  await expect(page.locator('#score-entry-primary-btn')).toBeEnabled();
  await page.locator('#score-entry-primary-btn').click();
  await expect(page.locator('#hf-zero-confirm')).toBeVisible();
  await expect(page.locator('#hf-zero-confirm')).toContainText(/Ann \(Count\)/);
  await expect(page.locator('#hf-zero-confirm')).toContainText(/Bo \(Basic, Count, Cards left\)/);
  // Go back dismisses the soft-confirm without submitting.
  await page.locator('#hf-zero-confirm-cancel').click();
  await expect(page.locator('#hf-zero-confirm')).toBeHidden();
  await expect(page.locator('#score-entry-modal')).toBeVisible();
  // Submit as 0 fills blanks with 0 and submits cleanly.
  await page.locator('#score-entry-primary-btn').click();
  await page.locator('#hf-zero-confirm-ok').click();
  await expect(page.locator('#score-entry-modal')).toBeHidden();
  const game = await readGame(page);
  expect(game.rounds[0].scores.Ann).toBe(600);
  expect(game.rounds[0].scores.Bo).toBe(0);
  expect(game.rounds[0].handFootParts.Ann.cardsLeft).toBe(0);
  expect(game.rounds[0].handFootParts.Bo.basic).toBe(0);
});

test('phone keeps entries when switching teams and reviews both totals', async ({page}) => {
  test.setTimeout(90000);
  await page.setViewportSize({width: 390, height: 844});
  await openCanasta(page, ['Ann', 'Bo', 'Cy', 'Dee']);
  await expect(page.locator('.hf-team-card:visible')).toHaveCount(1);
  await press(page, '15'); // Team 1 Basic = 15 -> Team 1 Cards left
  await page.getByRole('button', {name: 'Team 2', exact: true}).click();
  await expect(page.locator('.hf-team-card.is-phone-current .hf-num[data-field="basic"] .hf-field-value')).toHaveText('');
  await page.getByRole('button', {name: 'Team 1', exact: true}).click();
  await expect(page.locator('.hf-team-card.is-phone-current .hf-num[data-field="basic"] .hf-field-value')).toHaveText('15');
  await page.locator('.hf-team-card.is-phone-current .hf-num[data-field="cardsLeft"]').click();
  await press(page, '0');  // Team 1 Cards left = 0 -> Team 2 Basic
  await press(page, '8');  // Team 2 Basic = 8 -> Team 2 Cards left
  await press(page, '0');  // Team 2 Cards left = 0 -> Team 1 Count
  await press(page, '0');  // Team 1 Count = 0 -> Team 2 Count
  await press(page, '0');  // Team 2 Count = 0
  await page.locator('.hf-team-card.is-phone-current input[data-check="wentOut"]').click();
  await expect(page.locator('#score-entry-primary-btn')).toHaveText('Review');
  await page.locator('#score-entry-primary-btn').click();
  await expect(page.locator('.hf-review')).toContainText('Ann');
  await expect(page.locator('.hf-review')).toContainText('Cy');
  await expect(page.locator('.hf-review-total').first()).toHaveText('115');
  await saveShot(page, 'canasta-phone-review-390x844-chromium');
  await page.locator('#score-entry-primary-btn').click();
  const game = await readGame(page);
  expect(game.rounds[0].scores.Ann).toBe(115);
  expect(game.rounds[0].scores.Cy).toBe(8);
});

test('a legacy round shows the saved total and edits only on purpose', async ({page}) => {
  test.setTimeout(90000);
  await page.setViewportSize({width: 1024, height: 768});
  await freshTable(page);
  await startHandFoot(page, {names: ['Ann', 'Bo', 'Cy', 'Dee']});
  await page.evaluate(() => {
    const oldAnn = {cleanCanastas: 2, dirtyCanastas: 1, goingOut: 1, cardPoints: 450, cardsLeft: 95, roundScore: 1111};
    const oldCy = {bonuses: 300, cardPoints: 0, cardsLeft: 20, legacy: true, roundScore: 111};
    currentGame.rounds = [{
      round: 1,
      scores: {Ann: 1955, Bo: 1955, Cy: 280, Dee: 280},
      handFootParts: {Ann: oldAnn, Bo: {...oldAnn}, Cy: oldCy, Dee: {...oldCy}}
    }];
    currentGame.currentRound = 2;
    recomputeGameTotals(currentGame);
    renderGame();
  });
  await page.locator('#score-past-0-Ann___Bo').click();
  await expect(page.locator('.hf-saved-num').first()).toHaveText('1955');
  await expect(page.locator('.hf-legacy-card').first()).toContainText('Older round · total only');
  await expect(page.locator('#hf-convert')).toHaveCount(0);
  await expect(page.locator('.hf-num[data-field="basic"]')).toHaveCount(0);
  await expect(page.locator('.hf-legacy-card').first()).not.toContainText('1111');
  await page.locator('#hf-edit-total').click();
  await expect(page.locator('.hf-num[data-field="total"]')).toHaveCount(2);
  await expect(page.locator('.hf-num[data-field="basic"]')).toHaveCount(0);
  await saveShot(page, 'canasta-legacy-edit-1024x768-chromium');
  await press(page, '2000');
  await press(page, '300');
  await submitEntry(page);
  const game = await readGame(page);
  expect(game.rounds[0].scores.Ann).toBe(2000);
  expect(game.rounds[0].scores.Cy).toBe(300);
  expect(game.rounds[0].handFootParts.Ann.breakdownCleared).toBe(true);
  expect(game.rounds[0].handFootParts.Ann.cleanCanastas).toBeUndefined();
  expect(game.rounds[0].handFootParts.Ann.basic).toBeUndefined();
  expect(game.rounds[0].handFootParts.Ann.count).toBeUndefined();
  expect(game.rounds[0].handFootParts.Ann.got22).toBeUndefined();
  expect(game.rounds[0].handFootParts.Ann.wentOut).toBeUndefined();
  expect(game.rounds[0].handFootParts.Ann.roundScore).toBe(2000);
});

async function setTextSize(page, px) {
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = `${size}px`;
  }, px);
}

async function entryMeasure(page) {
  return page.evaluate(() => {
    const list = document.querySelector('#score-entry-rows');
    const grid = document.querySelector('.hf-card-grid');
    const cards = [...document.querySelectorAll('.hf-team-card')];
    const keypad = document.querySelector('#score-entry-modal .score-entry-keypad');
    const listBox = list.getBoundingClientRect();
    const keyBox = keypad ? keypad.getBoundingClientRect() : null;
    const problems = [];
    const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    if (!keypad || getComputedStyle(keypad).display === 'none' || !keyBox || keyBox.height < 40) problems.push('keypad closed');
    if (keyBox && (keyBox.bottom > window.innerHeight + 1 || keyBox.right > window.innerWidth + 1 || keyBox.left < 0)) problems.push('keypad off screen');
    const nextKey = keypad && keypad.querySelector('.score-entry-key.next');
    if (nextKey) {
      const nextText = (nextKey.textContent || '').replace(/\s+/g, '');
      if (!/^next$/i.test(nextText)) problems.push(`next key ${nextText}`);
      if (nextKey.scrollWidth > nextKey.clientWidth + 2) problems.push('NEXT clipped');
      const nextBox = nextKey.getBoundingClientRect();
      if (nextBox.right > window.innerWidth + 1 || nextBox.left < -1) problems.push('NEXT off screen');
    }
    const lastBox = cards.at(-1)?.getBoundingClientRect();
    const lastPast = !!(lastBox && lastBox.bottom > listBox.bottom + 12);
    cards.forEach((card) => {
      card.scrollIntoView({block: 'center'});
      if (card.scrollHeight > card.clientHeight + 2) problems.push('card clipped');
      if (card.getBoundingClientRect().height < 180) problems.push(`short card ${Math.round(card.getBoundingClientRect().height)}`);
      card.querySelectorAll('.hf-help, .hf-field-value, .hf-check span, .hf-side-names, .hf-match-total .score-entry-meta-label').forEach((el) => {
        const text = (el.textContent || '').trim();
        if (!text) return;
        if (el.scrollWidth > el.clientWidth + 4) problems.push(`wide ${text.slice(0, 36)}`);
      });
      const match = card.querySelector('.hf-match-total .score-entry-meta-label');
      if (match) {
        const matchBox = match.getBoundingClientRect();
        const cardBox = card.getBoundingClientRect();
        if (matchBox.width < 8 || matchBox.right > cardBox.right + 1 || matchBox.left < cardBox.left - 1 || matchBox.right > window.innerWidth + 1) {
          problems.push('MATCH outside the card');
        }
      }
    });
    const value = cards[0]?.querySelector('.hf-field-value');
    const help = document.getElementById('hf-keypad-help') || cards[0]?.querySelector('.hf-help');
    return {
      problems,
      cols,
      cards: cards.length,
      lastPast,
      scrolls: list.scrollHeight > list.clientHeight + 8,
      valuePx: value ? parseFloat(getComputedStyle(value).fontSize) : 0,
      helpPx: help ? parseFloat(getComputedStyle(help).fontSize) : 0
    };
  });
}

test('Canasta team and singles cards remain readable with the keypad open', async ({page}) => {
  test.setTimeout(120000);
  await page.setViewportSize({width: 1024, height: 768});
  await openCanasta(page, ['Ann', 'Bo', 'Cy', 'Dee']);
  const pairNormal = await entryMeasure(page);
  expect(pairNormal.problems).toEqual([]);
  expect(pairNormal.cols).toBe(2);
  await setTextSize(page, 24);
  const pairLarge = await entryMeasure(page);
  expect(pairLarge.problems).toEqual([]);
  expect(pairLarge.cols).toBe(2);
  expect(pairLarge.valuePx).toBeGreaterThan(pairNormal.valuePx * 1.4);
  expect(pairLarge.helpPx).toBeGreaterThan(pairNormal.helpPx * 1.4);
  await setTextSize(page, 16);

  await page.locator('#score-entry-modal button', {hasText: 'Cancel'}).click();
  await freshTable(page);
  await startHandFoot(page, {names: ['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay']});
  await openScoreEntry(page);
  const trioNormal = await entryMeasure(page);
  expect(trioNormal.problems).toEqual([]);
  expect(trioNormal.cols).toBe(2);
  expect(trioNormal.cards).toBe(2);
  expect(trioNormal.valuePx).toBeCloseTo(pairNormal.valuePx, 0);

  await page.locator('#score-entry-modal button', {hasText: 'Cancel'}).click();
  await freshTable(page);
  await startHandFoot(page, {names: ['Ann', 'Bo', 'Cy', 'Dee', 'Eve']});
  await openScoreEntry(page);
  const singlesNormal = await entryMeasure(page);
  expect(singlesNormal.problems).toEqual([]);
  expect(singlesNormal.cols).toBe(2);
  expect(singlesNormal.cards).toBe(5);
  expect(singlesNormal.scrolls).toBe(true);
  expect(singlesNormal.lastPast).toBe(true);
  expect(singlesNormal.valuePx).toBeCloseTo(pairNormal.valuePx, 0);
  await saveShot(page, 'canasta-5singles-keypad-1024x768-normal-chromium');
  await setTextSize(page, 24);
  const singlesLarge = await entryMeasure(page);
  expect(singlesLarge.problems).toEqual([]);
  expect(singlesLarge.scrolls).toBe(true);
  expect(singlesLarge.valuePx).toBeCloseTo(pairLarge.valuePx, 0);
  expect(singlesLarge.helpPx).toBeGreaterThan(16);
  await saveShot(page, 'canasta-5singles-keypad-1024x768-largest-chromium');
});

test('a Wizard cell tap opens bid, actual, and recalculated points', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 768});
  await freshTable(page);
  await page.evaluate(() => {
    const roster = ['Ava', 'Ben'];
    allPlayers = roster.slice();
    players = roster.slice();
    history = [];
    prefs.lineupIntro = false;
    currentGame = {
      id: 8601,
      name: 'Wizard',
      originalRoster: roster.slice(),
      currentRound: 2,
      maxRounds: 10,
      rounds: [{
        round: 1,
        bids: {Ava: 2, Ben: 1},
        actuals: {Ava: 2, Ben: 0},
        scores: {Ava: 40, Ben: -10}
      }],
      totals: {Ava: 40, Ben: -10},
      hailMaryUsed: [],
      retired: [],
      currentBids: {},
      currentScoreDrafts: {},
      wizardPhase: 'bidding',
      completed: false,
      winners: []
    };
    goActiveMatch();
    renderGame();
  });
  await page.locator('#score-past-0-Ava').click();
  const row = page.locator('.round-correction-row[data-player="Ava"]');
  await expect(page.locator('#round-correction-modal')).toBeVisible();
  await expect(row.locator('.round-correction-bid')).toHaveText('Bid 2');
  await expect(row.locator('.round-correction-actual')).toHaveText('Took 2');
  await expect(row.locator('.round-correction-score')).toHaveText('Points 40');
  await row.locator('.round-correction-actual').click();
  await page.locator('#round-correction-modal').getByRole('button', {name: '⌫', exact: true}).click();
  await page.locator('#round-correction-modal').getByRole('button', {name: '1', exact: true}).click();
  await expect(row.locator('.round-correction-score')).toHaveText('Points -10');
});

test('WebKit and phone shots match the Chromium entry states', async () => {
  test.setTimeout(180000);
  const browser = await webkit.launch();
  const context = await browser.newContext({
    viewport: {width: 1024, height: 768},
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:4173'
  });
  const page = await context.newPage();
  await silencePorchPrompts(page);
  await openCanasta(page, ['Ann', 'Bo', 'Cy', 'Dee']);
  await saveShot(page, 'canasta-empty-1024x768-webkit');
  await press(page, '1600');
  await page.locator('.hf-team-card').first().locator('.hf-num[data-field="count"]').click();
  await press(page, '-40');
  await saveShot(page, 'canasta-partial-1024x768-webkit');
  await page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"]').click();
  await press(page, '12');
  await page.locator('.hf-team-card').nth(1).locator('input[data-check="wentOut"]').click();
  await expect(page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"]')).toBeEnabled();
  await expect(page.locator('.hf-team-card').nth(1).locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('12');
  await saveShot(page, 'canasta-went-out-confirm-1024x768-webkit');
  await page.evaluate(() => {
    const oldAnn = {cleanCanastas: 2, dirtyCanastas: 1, goingOut: 1, cardPoints: 450, cardsLeft: 95, roundScore: 1111};
    closeScoreEntryModalOnly();
    currentGame.rounds = [{
      round: 1,
      scores: {Ann: 1955, Bo: 1955, Cy: 280, Dee: 280},
      handFootParts: {Ann: oldAnn, Bo: {...oldAnn}, Cy: {bonuses: 20, cardPoints: 0, cardsLeft: 0, legacy: true, roundScore: 20}, Dee: {bonuses: 20, cardPoints: 0, cardsLeft: 0, legacy: true, roundScore: 20}}
    }];
    currentGame.currentRound = 2;
    recomputeGameTotals(currentGame);
    renderGame();
  });
  await page.waitForFunction(() => document.getElementById('score-entry-modal')?.classList.contains('hidden'));
  await page.locator('#score-past-0-Ann___Bo').click();
  await expect(page.locator('.hf-saved-num').first()).toHaveText('1955');
  await saveShot(page, 'canasta-legacy-1024x768-webkit');
  await page.setViewportSize({width: 390, height: 844});
  await page.evaluate(() => closeScoreEntryModalOnly());
  await openScoreEntry(page);
  await press(page, '15'); // Team 1 Basic
  await press(page, '0');  // Team 1 Cards left
  await press(page, '8');  // Team 2 Basic
  await press(page, '0');  // Team 2 Cards left
  await press(page, '0');  // Team 1 Count
  await press(page, '0');  // Team 2 Count
  await page.locator('.hf-team-card.is-phone-current input[data-check="wentOut"]').click();
  await page.locator('#score-entry-primary-btn').click();
  await expect(page.locator('.hf-review')).toBeVisible();
  await saveShot(page, 'canasta-phone-review-390x844-webkit');
  await browser.close();
});

test('Cards left stays editable/deletable and Went out never deadlocks across teams', async ({page}) => {
  await page.setViewportSize({width: 1194, height: 834});
  await openCanasta(page, ['Nora', 'Theo', 'Ruby', 'Priya', 'Felix', 'June']);

  // Next order: Team 1 Basic -> Team 1 Cards left -> Team 2 Basic -> Team 2 Cards left -> Team 1 Count -> Team 2 Count.
  await press(page, '2');   // Team 1 Basic = 2
  await press(page, '3');   // Team 1 Cards left = 3
  await press(page, '3');   // Team 2 Basic = 3
  await press(page, '3');   // Team 2 Cards left = 3
  await press(page, '3');   // Team 1 Count = 3
  await press(page, '3');   // Team 2 Count = 3

  const card1 = page.locator('.hf-team-card').nth(0);
  const card2 = page.locator('.hf-team-card').nth(1);
  await expect(card1.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('3');
  await expect(card2.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('3');

  // In 3v3 team Canasta, checking Went out never disables or clears Cards left (partners still have cards in hand).
  await card2.locator('input[data-check="wentOut"]').click();
  await expect(page.locator('.hf-confirm')).toHaveCount(0);
  await expect(card2.locator('input[data-check="wentOut"]')).toBeChecked();
  await expect(card2.locator('.hf-num[data-field="cardsLeft"]')).toBeEnabled();
  await expect(card2.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('3');

  // Team 1 can delete and re-enter Cards left cleanly.
  await card1.locator('.hf-num[data-field="cardsLeft"]').click();
  await page.locator('#score-entry-delete-key').click();
  await expect(card1.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('');
  await page.locator('#score-entry-modal .score-entry-keypad button', {hasText: /^5$/}).click();
  await expect(card1.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('5');

  // Move Went out from Team 2 to Team 1 -> mutually exclusive, keeps both teams' Cards left enabled and intact.
  await card1.locator('input[data-check="wentOut"]').click();
  await expect(card1.locator('input[data-check="wentOut"]')).toBeChecked();
  await expect(card2.locator('input[data-check="wentOut"]')).not.toBeChecked();
  await expect(card1.locator('.hf-num[data-field="cardsLeft"]')).toBeEnabled();
  await expect(card1.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('5');
  await expect(card2.locator('.hf-num[data-field="cardsLeft"]')).toBeEnabled();
  await expect(card2.locator('.hf-num[data-field="cardsLeft"] .hf-field-value')).toHaveText('3');

  // Team 2 updates Cards left to 15 and submits cleanly; Team 1 keeps its 5 Cards left subtracted.
  await card2.locator('.hf-num[data-field="cardsLeft"]').click();
  await page.locator('#score-entry-delete-key').click();
  await press(page, '15');
  await expect(page.locator('#score-entry-primary-btn')).toBeEnabled();
  await submitEntry(page);
  const game = await readGame(page);
  expect(game.rounds[0].handFootParts.Nora.wentOut).toBe(true);
  expect(game.rounds[0].handFootParts.Nora.cardsLeft).toBe(5);
  expect(game.rounds[0].scores.Nora).toBe(100);
  expect(game.rounds[0].handFootParts.Priya.wentOut).toBe(false);
  expect(game.rounds[0].handFootParts.Priya.cardsLeft).toBe(15);
});

test('6-player Canasta supports per-player Got the 22 toggles (+100 each) and explicit readiness guidance', async ({page}) => {
  await page.setViewportSize({width: 1194, height: 834});
  await openCanasta(page, ['Nora', 'Theo', 'Ruby', 'Priya', 'Felix', 'June']);

  // Duplicate active target must not appear inside #score-entry-context.
  await expect(page.locator('#score-entry-context')).toContainText(/Round 1 of 4/);
  await expect(page.locator('#score-entry-context')).toContainText(/Meld minimum 50/);
  await expect(page.locator('#score-entry-context')).not.toContainText(/Basic/);

  const card1 = page.locator('.hf-team-card').nth(0);
  const card2 = page.locator('.hf-team-card').nth(1);
  // Canasta keypad includes a dedicated 00 key for fast 100s entry (5 + 00 = 500).
  await expect(page.locator('#score-entry-key-00')).toBeVisible();
  await expect(page.locator('#score-entry-key-00')).toHaveText('00');
  await page.locator('#score-entry-modal .score-entry-keypad button', {hasText: /^5$/}).click();
  await page.locator('#score-entry-key-00').click();
  await page.locator('#score-entry-next-btn').click();
  // Next from Team 1 Basic goes to Team 1 Cards left; tap Team 1 Count to enter 100.
  await expect(card1.locator('.hf-num[data-field="cardsLeft"]')).toHaveClass(/active/);
  await card1.locator('.hf-num[data-field="count"]').click();
  await press(page, '100');

  // Toggle 2 teammates (Nora + Ruby) on Team 1 -> +200, then all 3 -> +300, then back to 2 -> +200.
  await card1.locator('input[data-check="got22"][data-player="Nora"]').click();
  await card1.locator('input[data-check="got22"][data-player="Ruby"]').click();
  await expect(card1.locator('.hf-bonus-badge')).toHaveText('+200');
  await expect(card1.locator('.hf-total-num')).toHaveText('800');
  await card1.locator('input[data-check="got22"][data-player="Theo"]').click();
  await expect(card1.locator('.hf-bonus-badge')).toHaveText('+300');
  await expect(card1.locator('.hf-total-num')).toHaveText('900');
  await card1.locator('input[data-check="got22"][data-player="Theo"]').click();
  await expect(card1.locator('.hf-bonus-badge')).toHaveText('+200');

  // Finish Team 2 completely (Basic 300, Cards left 0, Count 50, Went out) while leaving Team 1 missing only Cards left.
  await card2.locator('.hf-num[data-field="basic"]').click();
  await press(page, '300'); // Team 2 Basic = 300 -> advances to Team 2 Cards left
  await press(page, '0');   // Team 2 Cards left = 0 -> advances to Team 1 Count
  await card2.locator('.hf-num[data-field="count"]').click();
  await press(page, '50');  // Team 2 Count = 50
  await card2.locator('input[data-check="wentOut"]').click();
  await expect(page.locator('#score-entry-primary-btn')).toBeEnabled();
  await page.locator('#score-entry-primary-btn').click();
  await expect(page.locator('#hf-zero-confirm')).toContainText(/Nora, Theo & Ruby \(Cards left\)/);
  // On iPad landscape (1024x768), the soft-confirm sits in the right keypad column and both ROUND TOTAL bars stay completely visible inside the rows viewport.
  const ipadFit = await page.evaluate(() => {
    const rowsBox = document.getElementById('score-entry-rows').getBoundingClientRect();
    const totals = [...document.querySelectorAll('.hf-team-card .hf-total')].map((el) => el.getBoundingClientRect());
    const confirmBox = document.getElementById('hf-zero-confirm')?.getBoundingClientRect();
    return {
      rowsOverflowY: getComputedStyle(document.getElementById('score-entry-rows')).overflowY,
      allTotalsVisible: totals.length === 2 && totals.every((b) => b.bottom <= rowsBox.bottom + 2),
      confirmInSide: !!document.getElementById('hf-side-confirm-slot')?.contains(document.getElementById('hf-zero-confirm')),
      confirmVisible: !!(confirmBox && confirmBox.height > 20)
    };
  });
  expect(ipadFit.rowsOverflowY).toBe('auto');
  expect(ipadFit.confirmInSide, 'soft-confirm sits in keypad column instead of pushing team cards down').toBe(true);
  expect(ipadFit.confirmVisible).toBe(true);
  expect(ipadFit.allTotalsVisible, 'both 6-player ROUND TOTAL bars fit completely on iPad landscape').toBe(true);
  await page.locator('#hf-zero-confirm-cancel').click();

  // Typing Team 1 Cards left = 25 submits immediately without soft-confirm.
  await card1.locator('.hf-num[data-field="cardsLeft"]').click();
  await page.locator('#score-entry-modal .score-entry-keypad button', {hasText: /^2$/}).click();
  await page.locator('#score-entry-modal .score-entry-keypad button', {hasText: /^5$/}).click();
  await expect(page.locator('#score-entry-primary-btn')).toBeEnabled();
  await expect(page.locator('#score-entry-zero-note')).toBeHidden();
  await submitEntry(page);
  const game = await readGame(page);
  expect(game.rounds[0].scores.Nora).toBe(775);
  expect(game.rounds[0].scores.Theo).toBe(775);
  expect(game.rounds[0].scores.Ruby).toBe(775);
  expect(game.rounds[0].handFootParts.Nora.got22).toBe(true);
  expect(game.rounds[0].handFootParts.Nora.got22Players).toEqual(['Nora', 'Ruby']);
  expect(game.rounds[0].scores.Priya).toBe(450);

  // Verify head-to-head Team Canasta scoreboard + Round 3 120 meld minimum on board and score-entry.
  await page.evaluate(() => {
    currentGame.currentRound = 3;
    renderGame();
    if (window.BPGSlice2) BPGSlice2.refresh('game');
  });
  await expect(page.locator('#hf-team-board')).toBeVisible();
  await expect(page.locator('#hf-team-board .hf-h2h-banner-meld')).toHaveText('120 to meld');
  await expect(page.locator('#hf-team-board .hf-h2h-card')).toHaveCount(2);
  await expect(page.locator('#slice2-board-bar .s2-board-context-wild')).toContainText(/Meld\s+120/);
  await expect(page.locator('#slice2-board-sub')).toContainText(/6\s+players/);
  await page.locator('#slice2-enter-btn').click();
  await expect(page.locator('#score-entry-context .se-context-pill')).toHaveText('Meld minimum 120');
  await page.locator('#score-entry-modal').getByRole('button', {name: 'Cancel'}).click();

  // Actions -> Reorder table works on Team Canasta and preserves scores.
  await page.locator('#actions-btn').click();
  await expect(page.locator('#actions-reorder-btn')).toBeVisible();
  await page.locator('#actions-reorder-btn').click();
  await expect(page.locator('#reorder-players-modal')).toBeVisible();
  await page.locator('#reorder-players-list .reorder-step-btn[aria-label="Move down"]').first().click();
  await page.locator('#reorder-players-modal').getByRole('button', {name: /Save|Apply|Update/i}).click();
  await expect(page.locator('#reorder-players-modal')).toBeHidden();
  const afterReorder = await readGame(page);
  expect(afterReorder.totals.Nora).toBe(775);
  expect(afterReorder.totals.Priya).toBe(450);

  // Actions -> Sub in + Return to seat records substitution cleanly.
  await page.locator('#actions-btn').click();
  await page.locator('#actions-sub-in-btn').click();
  await expect(page.locator('#sub-in-modal')).toBeVisible();
  await page.locator('#sub-original-select').selectOption('Nora');
  await page.locator('#sub-player-input').fill('Mike');
  await page.locator('#sub-in-start-btn').click();
  await expect(page.locator('#sub-in-modal')).toBeHidden();
  await expect(page.locator('#hf-team-board')).toContainText('Sub: Mike');
  await page.locator('#actions-btn').click();
  await page.locator('#actions-sub-in-btn').click();
  await page.locator('[data-sub-return="0"]').click();
  await page.locator('#sub-in-modal').getByRole('button', {name: 'Close'}).first().click();
  const afterSub = await readGame(page);
  expect(afterSub.substitutions).toEqual([{originalPlayerId: 'Nora', subPlayerId: 'Mike', startRound: 3, endRound: 3}]);

  // Actions -> Call game / Concede ends the match, awards official win, and renders compact 2-team Past nights card.
  await page.locator('#actions-btn').click();
  await page.locator('#actions-call-game-btn').click();
  await expect(page.locator('#call-game-modal')).toBeVisible();
  await page.locator('#call-game-confirm-btn').click();
  await expect(page.locator('#call-game-modal')).toBeHidden();
  const saved = await page.evaluate(() => ({
    match: history[0],
    countsTallies: BPGScorebook.countsForTallies(history[0]),
    countsMagnitude: BPGScorebook.countsForScoreMagnitude(history[0])
  }));
  expect(saved.match.conceded).toBe(true);
  expect(saved.match.winners).toEqual(['Nora', 'Theo', 'Ruby']);
  expect(saved.match.substitutions).toEqual([{originalPlayerId: 'Nora', subPlayerId: 'Mike', startRound: 3, endRound: 3}]);
  expect(saved.countsTallies).toBe(true);
  expect(saved.countsMagnitude).toBe(false);

  // Open Records -> Past nights and confirm compact 2-team rows + Called / Conceded + Sub badges.
  await page.evaluate(() => {
    closeModal('victory-modal');
    showHistory();
    if (window.BPGSlice2) BPGSlice2.setRecordsPane('nights');
  });
  const card = page.locator('.s2-night-card').first();
  await expect(card).toContainText('Called / Conceded');
  await expect(card).toContainText('Mike for Nora');
  await expect(card.locator('.s2-night-finish-team')).toHaveCount(2);
});

test('Canasta Call game Books-only updates projected winner live, preserves manual override, and recomputes totals', async ({ page }) => {
  await freshTable(page);
  await startHandFoot(page, {names: ['Nora', 'Theo', 'Priya', 'Sam']});
  const teams = await page.evaluate(() => {
    const sides = (currentGame.handFoot?.sides || []).map((s) => (Array.isArray(s) ? s.slice() : (s.members || []).slice()));
    const scores = {};
    (sides[0] || []).forEach((m) => { scores[m] = 1000; });
    (sides[1] || []).forEach((m) => { scores[m] = 800; });
    currentGame.rounds = [{ round: 1, scores }];
    currentGame.currentRound = 2;
    recomputeGameTotals(currentGame);
    renderScoreboard();
    return sides;
  });

  await page.locator('#actions-btn').click();
  await page.locator('#actions-call-game-btn').click();
  await expect(page.locator('#call-game-modal')).toBeVisible();
  await expect(page.locator('#call-game-winner-select')).toHaveValue('team:0');

  // Switch to Books only (Basic) and give Team 1 500 points (800 + 500 = 1,300 > 1,000).
  await page.locator('#call-mode-books').click();
  await page.locator('#call-books-input-1').click();
  await page.locator('#call-game-books-wrap .bp-call-books-key', { hasText: /^5$/ }).click();
  await page.locator('#call-game-books-wrap .bp-call-books-key', { hasText: /^00$/ }).click();

  await expect(page.locator('#call-books-projected-1')).toContainText('800 + 500 = 1,300');
  await expect(page.locator('#call-game-winner-select')).toHaveValue('team:1');

  // Explicitly override winner back to Team 0, then edit Books points — override must stick.
  await page.locator('#call-game-winner-select').selectOption('team:0');
  await page.locator('#call-game-books-wrap .bp-call-books-key', { hasText: /^Delete$/ }).click();
  await page.locator('#call-game-books-wrap .bp-call-books-key', { hasText: /^5$/ }).click();
  await expect(page.locator('#call-game-winner-select')).toHaveValue('team:0');

  // Confirm Call game: saved totals include Books points AND saved winners honor manual selection.
  await page.locator('#call-game-confirm-btn').click();
  await expect(page.locator('#call-game-modal')).toBeHidden();
  const saved = await page.evaluate(() => ({
    match: history[0]
  }));
  expect(saved.match.conceded).toBe(true);
  expect(saved.match.concededMode).toBe('books-only');
  expect(saved.match.winners).toEqual(teams[0]);
  teams[0].forEach((m) => expect(saved.match.totals[m]).toBe(1000));
  teams[1].forEach((m) => expect(saved.match.totals[m]).toBe(1305));
});

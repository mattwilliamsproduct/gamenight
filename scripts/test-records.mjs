import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import test from 'node:test';
import {QA_SCENARIOS} from '../public/qa/fixtures.mjs';
import {buildDemoBook} from '../public/demo/try-demo-cast.mjs';

const require = createRequire(import.meta.url);
const Records = require('../public/assets/records-logic.js');
const Scorebook = require('../public/assets/scorebook.js');

const helpers = {
  configs: Object.fromEntries(Records.GAMES.map((game) => [game.id, {winLow: game.winLow}])),
  getDisplayPlayers(match) {
    return (match.originalRoster || Object.keys(match.totals || {})).filter(Boolean);
  },
  sortPlayersByTotal(players, totals, cfg) {
    return [...players].sort((a, b) => {
      const diff = cfg.winLow ? (totals[a] || 0) - (totals[b] || 0) : (totals[b] || 0) - (totals[a] || 0);
      return diff || String(a).localeCompare(String(b));
    });
  },
  competitionPlaces: Scorebook.competitionPlaces,
  scorebook: Scorebook
};

function paintHtml(history, pane = 'overview', extra = {}, options = {}) {
  const view = {classList: {contains: () => false}, className: '', dataset: {}, innerHTML: ''};
  const completed = (history || []).filter((match) => Scorebook.isCompletedHistoryMatch(match));
  Records.paint({
    view,
    table: {history: history || []},
    pane,
    hall: extra.hall || {},
    data: {
      completed,
      allTime: {mostWins: [], bestWinRate: [], mostGames: [], mostLasts: [], longestWinningStreak: null, longestLosingStreak: null, longestNoLastStreak: null},
      games: Object.fromEntries(Records.GAMES.map((game) => [game.id, {}])),
      playerCards: [],
      rivalries: {top: [], lopsided: []},
      shameAwards: [],
      ...extra
    },
    scorebook: Scorebook,
    configs: helpers.configs,
    getDisplayPlayers: helpers.getDisplayPlayers,
    sortPlayersByTotal: helpers.sortPlayersByTotal,
    competitionPlaces: helpers.competitionPlaces,
    escapeHtml(value) { return String(value == null ? '' : value); },
    getAvatarImg() { return ''; },
    compact: !!options.compact
  });
  return view.innerHTML;
}

test('ledger night count is singular for one night', () => {
  assert.equal(Records.formatNightCount(1), '1 night');
  assert.equal(Records.formatNightCount(0), '0 nights');
  assert.equal(Records.formatNightCount(2), '2 nights');
  assert.equal(Records.formatNightCount(11), '11 nights');
  assert.equal(Records.formatCompletedMatches(1), '1 completed match');
  assert.equal(Records.formatCompletedMatches(2), '2 completed matches');
  assert.equal(Records.SINGLE_MATCH_BID_RATE_MIN, 5);
  assert.equal(Records.singleMatchBidRateEligible(1), false);
  assert.equal(Records.singleMatchBidRateEligible(4), false);
  assert.equal(Records.singleMatchBidRateEligible(5), true);
});

test('records copy uses singular nouns for a count of one', () => {
  assert.equal(Records.formatPlural(1, 'win'), '1 win');
  assert.equal(Records.formatPlural(2, 'win'), '2 wins');
  assert.equal(Records.formatWinsGames(1, 1), '1 win · 1 game');
  assert.equal(Records.formatWinsGames(2, 3), '2 wins · 3 games');
  assert.equal(Records.formatPlural(1, 'game'), '1 game');
  assert.equal(Records.formatPlural(1, 'straight last-place finish', 'straight last-place finishes'), '1 straight last-place finish');
  assert.equal(Records.formatPlural(2, 'straight last-place finish', 'straight last-place finishes'), '2 straight last-place finishes');
});

test('Rook stays hidden on the championship ledger when no Rook history exists', () => {
  const ids = Records.visibleRecordGames().map((game) => game.id);
  assert.ok(!ids.includes('Rook'));
  assert.ok(ids.includes('Five Crowns'));
  assert.ok(ids.includes('Beat the Heat'));
  assert.ok(ids.includes('Hand and Foot'));
});

test('completed Hand and Foot nights appear as Canasta on Records', () => {
  const canasta = Records.GAMES.find((game) => game.id === 'Hand and Foot');
  assert.ok(canasta);
  assert.equal(canasta.title, 'Canasta');
  assert.equal(Records.gameTitle('Hand and Foot'), 'Canasta');
  const book = QA_SCENARIOS['records-book'].data.history.filter((row) => row.game === 'Hand and Foot' && row.completed !== false);
  assert.ok(book.length >= 1);
  const html = paintHtml(QA_SCENARIOS['records-book'].data.history, 'overview');
  assert.match(html, /Canasta/);
  assert.match(html, /Hall of Fame/);
  assert.match(html, /17 completed matches/);
  assert.doesNotMatch(html, /Game Championship Ledger/);
  assert.doesNotMatch(html, /Only games without the Wheel on best final/);
  assert.match(paintHtml(QA_SCENARIOS['records-book'].data.history, 'explore'), /Only games without the Wheel/);
  const nights = paintHtml(QA_SCENARIOS['records-book'].data.history, 'nights');
  assert.match(nights, /Canasta/);
  assert.match(nights, /Left early/);
  assert.doesNotMatch(nights, /Retired/);
});

test('Rook history appears on Records', () => {
  const rook = {
    id: 2,
    game: 'Rook',
    date: '10/20/2026',
    completed: true,
    totals: {Ann: 110, Bo: 90},
    winners: ['Ann'],
    originalRoster: ['Ann', 'Bo'],
    rounds: [{round: 1, scores: {Ann: 110, Bo: 90}}]
  };
  assert.ok(Records.visibleRecordGames([rook]).some((game) => game.id === 'Rook'));
  assert.ok(!Records.visibleRecordGames([{...rook, completed: false}]).some((game) => game.id === 'Rook'));
  const html = paintHtml([rook], 'overview');
  assert.match(html, />Rook</);
});

test('Comeback Extra uses the production labels when a night stored an extra', () => {
  const night = [{
    id: 9,
    game: 'Wizard',
    date: '11/1/2026',
    completed: true,
    originalRoster: ['Ada', 'Bea'],
    totals: {Ada: 30, Bea: 20},
    winners: ['Ada'],
    completed: true,
    countResult: true, // bpg2: a counted result, so Records renders instead of the empty state
    rounds: [{round: 1, scores: {Ada: 10, Bea: 20}, comeback: {Ada: 20}}]
  }];
  const html = paintHtml(night, 'explore', {
    allTime: {
      mostComebackExtras: {player: 'Ada', value: 2, label: '2 Comeback extras', date: '11/1/2026'},
      biggestComebackExtra: {player: 'Bea', value: 20, label: '+20 extra', date: '11/1/2026'}
    }
  });
  assert.match(html, /Most comeback extras in one game/);
  assert.match(html, /Biggest Comeback Extra/);
  assert.match(html, /Ada/);
  assert.match(html, /Bea/);
  const empty = paintHtml(night, 'explore');
  assert.doesNotMatch(empty, /Most comeback extras in one game/);
  assert.doesNotMatch(empty, /Biggest Comeback Extra/);
});

test('win rate always prints the denominator and hides thin samples from the lead', () => {
  assert.equal(Records.formatWinRate(9, 20), '45% · 9 of 20');
  assert.equal(Records.formatWinRateDenom(9, 20), '9 of 20');
  assert.equal(Records.formatWinRate(1, 1), '100% · 1 of 1');
  assert.equal(Records.winRateEligible(1), false);
  assert.equal(Records.winRateEligible(5), true);
  assert.equal(Records.WIN_RATE_MIN_GAMES, 5);
  const ranked = Records.rankWinRates([
    {name: 'One-game', wins: 1, games: 1},
    {name: 'Solid', wins: 9, games: 20},
    {name: 'Also solid', wins: 9, games: 20}
  ]);
  assert.equal(ranked.ties.length, 2);
  assert.deepEqual(ranked.ties.map((row) => row.name).sort(), ['Also solid', 'Solid']);
  assert.equal(ranked.label, '45% · 9 of 20');
  assert.ok(!ranked.ties.some((row) => row.name === 'One-game'));
});

test('tied records keep every name', () => {
  const first = Records.keepBestWithTies(null, {player: 'Matt', value: 42}, (a, b) => a.value > b.value);
  const tied = Records.keepBestWithTies(first, {player: 'Cat', value: 42}, (a, b) => a.value > b.value);
  assert.equal(tied.ties.length, 2);
  assert.equal(Records.formatTiedNames(tied.ties), 'Matt and Cat');
  const again = Records.keepBestWithTies(tied, {player: 'Matt', value: 42}, (a, b) => a.value > b.value);
  assert.equal(again.ties.length, 2);
  const three = Records.keepBestWithTies(tied, {player: 'Megan', value: 42}, (a, b) => a.value > b.value);
  assert.equal(three.ties.length, 3);
  assert.equal(Records.recordHolderText(three, true), 'Matt and Cat + 1 more');
  assert.equal(Records.recordHolderText(three), 'Matt, Cat, and Megan');
  const better = Records.keepBestWithTies(tied, {player: 'Megan', value: 50}, (a, b) => a.value > b.value);
  assert.equal(better.player, 'Megan');
  assert.equal(better.ties.length, 1);
});

test('past nights sort by real date, newest first, and group one evening', () => {
  const nights = [
    {id: 1, date: '7/7/2026', game: '818'},
    {id: 2, date: '7/18/2026', game: 'Wizard'},
    {id: 3, date: '7/18/2026', game: 'Five Crowns'}
  ];
  const sorted = Records.sortNights(nights);
  assert.deepEqual(sorted.map((row) => row.date), ['7/18/2026', '7/18/2026', '7/7/2026']);
  assert.ok(sorted[0].id > sorted[2].id);
  const groups = Records.groupNightsByEvening(nights);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].matches.length, 2);
  assert.match(groups[0].label, /July 18, 2026/);
  assert.equal(groups[1].matches[0].date, '7/7/2026');
});

test('completed matches do not get Resume', () => {
  const done = {completed: true, outcome: 'finished', winners: ['Matt'], totals: {Matt: 10, Cat: 4}, game: 'Wizard', originalRoster: ['Matt', 'Cat'], rounds: [{round: 1, scores: {Matt: 10, Cat: 4}}]};
  const open = {completed: false, winners: [], totals: {Matt: 10, Cat: 4}, game: 'Wizard', originalRoster: ['Matt', 'Cat'], rounds: [{round: 1, scores: {Matt: 10, Cat: 4}}], currentRound: 2};
  assert.equal(Records.shouldShowResume(done, Scorebook), false);
  assert.equal(Records.shouldShowResume(open, Scorebook), true);
  const doneCard = Records.nightCardModel(done, helpers);
  const openCard = Records.nightCardModel(open, helpers);
  assert.equal(doneCard.showResume, false);
  assert.equal(doneCard.showFinal, true);
  assert.equal(doneCard.winnerText, 'Matt won');
  assert.equal(openCard.showResume, true);
  assert.equal(openCard.showFinal, false);
  assert.equal(openCard.winnerText, '');
  assert.match(String(openCard.throughRound), /1/);
});

test('joint winners stay joint on the night card', () => {
  const seeded = QA_SCENARIOS['demo-seed'].data.history.find((row) => (row.winners || []).length > 1);
  assert.ok(seeded, 'demo-seed needs a joint win');
  // Nov 15: an uncounted night never names a winner. The seeded joint night is uncounted.
  const uncounted = Records.nightCardModel(seeded, helpers);
  assert.equal(uncounted.winnerText, '');
  assert.deepEqual(uncounted.winners, []);
  assert.match(uncounted.noWinnerText, /no winner/);
  assert.equal(uncounted.standings.some((row) => row.isWinner), false);
  const match = {...seeded, countResult: true};
  const card = Records.nightCardModel(match, helpers);
  assert.ok(card.winners.length > 1);
  assert.match(card.winnerText, / and /);
  assert.match(card.winnerText, /won$/);
  const listed = card.standings.filter((row) => row.isWinner).map((row) => row.name);
  assert.ok(listed.length > 1);
  assert.equal(card.winnerText, `${listed[0]} and ${listed[1]} won`);
});

test('demo-seed past nights include an incomplete match', () => {
  const history = QA_SCENARIOS['demo-seed'].data.history;
  const incomplete = history.filter((row) => row.completed === false);
  assert.ok(incomplete.length >= 1);
  const card = Records.nightCardModel(incomplete[0], helpers);
  assert.equal(card.incomplete, true);
  assert.equal(card.showResume, true);
  assert.equal(card.winnerText, '');
});

function pairLead(history, a, b) {
  const map = Records.collectPairFinishes(history, {isCompleted: (match) => Scorebook.isCompletedHistoryMatch(match)});
  const pair = map[Records.pairKey(a, b)];
  return pair ? Records.headToHeadLead(pair) : null;
}

test('head-to-head uses who finished ahead, and Matt leads Cat in the demo book', () => {
  const demo = pairLead(QA_SCENARIOS['demo-seed'].data.history, 'Matt', 'Cat');
  const porch = pairLead(QA_SCENARIOS['home-party'].data.history, 'Matt', 'Cat');
  assert.ok(demo);
  assert.ok(porch);
  // Pair names stay alphabetical (Cat, Matt). aWins is Cat. Matt has 11.
  // An audit that prints `${a} leads ${max}-${min}` would wrongly say Cat leads.
  assert.equal(demo.leader, 'Matt');
  assert.equal(demo.text, 'Matt leads 11-4');
  assert.equal(porch.leader, 'Matt');
  assert.equal(porch.text, 'Matt leads 11-5');
  const swapped = Records.headToHeadLead({a: 'Cat', b: 'Matt', aWins: 11, bWins: 7, together: 18});
  assert.equal(swapped.text, 'Cat leads 11-7');
  const mattLeads = Records.headToHeadLead({a: 'Cat', b: 'Matt', aWins: 7, bWins: 11, together: 18});
  assert.equal(mattLeads.text, 'Matt leads 11-7');
});

test('Life Preserver places gained stop at the spin', () => {
  const match = {
    game: '818',
    date: '10/19/2026',
    originalRoster: ['Matt', 'Cat', 'Mike', 'Duke'],
    totals: {Matt: 40, Cat: 20, Mike: 10, Duke: 32},
    rounds: [
      {round: 1, scores: {Matt: 20, Cat: 20, Mike: 10, Duke: 8}},
      {round: 0, hailMaryBonus: true, scores: {Duke: 12}},
      {round: 2, scores: {Matt: 20, Cat: 0, Mike: 0, Duke: 12}}
    ]
  };
  const events = Records.lifePreserverEvents([match], helpers);
  assert.equal(events.length, 1);
  assert.equal(events[0].player, 'Duke');
  assert.equal(events[0].adjustment, 12);
  assert.ok(events[0].placesGained >= 0);
  assert.ok(events[0].placeAfter <= events[0].placeBefore);
});

test('comeback stats stay off without stored round.comeback data', () => {
  const demo = QA_SCENARIOS['demo-seed'].data.history;
  assert.equal(Records.shouldShowComebackStats(demo), false);
  assert.equal(Records.shouldShowComebackStats([{rounds: [{comeback: {Matt: 8}}]}]), true);
});

test('exact-bid rates print a percent sign', () => {
  assert.equal(Records.formatStatValue(100, 'Best career exact-bid rate'), '100%');
  assert.equal(Records.formatStatValue(67, 'Best single-match exact rate'), '67%');
  assert.equal(Records.formatStatValue(4, 'Most exact bids · Wizard'), '4 bids');
  assert.equal(Records.formatStatValue(1, 'Most exact bids · Wizard'), '1 bid');
  assert.equal(Records.formatStatValue(90, 'Highest bid made'), '90');
  assert.equal(Records.formatStatValue(90, 'Biggest set'), '90');
  assert.equal(Records.formatStatValue(1, 'Most successful bids in one match'), '1 bid');
  assert.equal(Records.formatStatValue(20, 'Best final score'), '20 pts');
  assert.equal(Records.scoreLabel(100, '%'), '100%');
});

test('displayed record numbers use at most one decimal place', () => {
  assert.equal(Records.formatDisplayNumber(19 / 11), '1.7');
  assert.equal(Records.formatDisplayNumber(20), '20');
  assert.equal(Records.formatDisplayNumber(1.04), '1.0');
  assert.equal(Records.formatStatValue(19 / 11, 'Cleanest game'), '1.7 pts');
  assert.equal(Records.scoreLabel(19 / 11, 'pts'), '1.7 pts');
  assert.equal(Records.formatStreakPhrase('W1'), 'Won the last match');
  assert.equal(Records.formatStreakPhrase('L2'), 'Lost the last 2 matches');
  assert.match(Records.formatStreakTitle('W1'), /Won the last completed match/);
  assert.equal(Records.formatSpecialChip('whammy', 2), 'Only player to score, twice');
  assert.equal(Records.formatSpecialChip('nolie', 1), 'Everyone made their bid, once');
  assert.equal(Records.formatSpecialChip('cami', 3), 'Everyone missed, 3 times');
});

test('end-of-match copy names every tied winner and skips a single loser', () => {
  const winTie = Records.matchResult(['Nora', 'Owen'], ['Theo']);
  assert.equal(Records.formatVictoryHeadline(winTie), 'Nora and Owen Tie!');
  assert.equal(Records.formatLoserHeadline(winTie), 'Theo loses.');
  assert.equal(winTie.skipLoser, false);

  const allTied = Records.matchResult(['Nora', 'Owen', 'Priya', 'Theo'], ['Theo', 'Priya', 'Owen', 'Nora']);
  assert.equal(allTied.allTied, true);
  assert.equal(allTied.skipLoser, true);
  assert.equal(Records.formatVictoryHeadline(allTied), 'Everyone tied.');
  assert.equal(Records.formatLoserHeadline(allTied), '');

  const lastTie = Records.matchResult(['Nora'], ['Priya', 'Theo']);
  assert.equal(Records.formatVictoryHeadline(lastTie), 'Nora Wins!');
  assert.equal(Records.formatLoserHeadline(lastTie), 'Priya and Theo share last.');
  assert.equal(lastTie.lastTied, true);
});

test('tied records share rank 1, 1, 3 and name every tied player', () => {
  assert.equal(Records.competitionListRank([{value: 5}, {value: 5}, {value: 3}], 0), 1);
  assert.equal(Records.competitionListRank([{value: 5}, {value: 5}, {value: 3}], 1), 1);
  assert.equal(Records.competitionListRank([{value: 5}, {value: 5}, {value: 3}], 2), 3);
  const tied = Records.closestMarginRecord(['Ada', 'Cleo', 'Bea'], {Ada: 10, Cleo: 10, Bea: 40});
  assert.equal(tied.value, 30);
  assert.equal(tied.label, 'tied');
  assert.deepEqual(tied.ties.map((row) => row.player), ['Ada', 'Cleo']);
  assert.match(Records.recordHolderText(tied), /Ada and Cleo/);
  const tiedZero = Records.closestMarginRecord(['Ada', 'Bo'], {Ada: 12, Bo: 12});
  assert.equal(tiedZero.value, 0);
  assert.equal(tiedZero.label, 'tied');
  assert.match(Records.recordHolderText(tiedZero), /Ada and Bo/);
  assert.equal(Scorebook.classifyBidAccuracy({
    round: 1,
    bids: {Ada: 2, Bea: 1},
    actuals: {Ada: 2, Bea: 0},
    joinBonus: {Bea: true},
    scores: {Ada: 30, Bea: 10}
  }, 'Bea'), null);
  assert.equal(Scorebook.classifyBidAccuracy({
    round: 1,
    bids: {Ada: 2},
    actuals: {Ada: 2},
    scores: {Ada: 30}
  }, 'Ada'), 'exact');
  assert.equal(Scorebook.matchHasPlayedBid({
    game: 'Wizard',
    rounds: [{round: 1, bids: {Ada: 1}, actuals: {Ada: 1}, scores: {Ada: 30}}]
  }), true);
  const solo = Records.closestMarginRecord(['Ada', 'Cleo'], {Ada: 10, Cleo: 14});
  assert.equal(solo.label, 'Ada by 4 over Cleo');
  const alerts = Records.collectRecordAlerts({
    game: 'Five Crowns',
    outcome: 'finished',
    totals: {Ada: 80, Eli: 20},
    retired: ['Eli'],
    winners: ['Ada'],
    rounds: [{round: 1, scores: {Ada: 80, Eli: 20}}]
  }, {'Five Crowns': {bestScore: 90}}, {scorebook: Scorebook});
  assert.equal(alerts.some((line) => line.includes('Eli')), false);
  assert.equal(Records.collectRecordAlerts({
    game: 'Five Crowns',
    completed: true,
    totals: {Eli: 20},
    winners: ['Eli'],
    rounds: [{round: 1, scores: {Eli: 20}}]
  }, {'Five Crowns': {bestScore: 90}}, {scorebook: Scorebook}).length, 0);
});

test('several players tying a new record share one line', () => {
  assert.equal(
    Records.formatTiedRecordAlert(['Nora', 'Owen', 'Priya', 'Theo'], 'lowest Five Crowns score', 4),
    'Nora, Owen, Priya, and Theo tied for the lowest Five Crowns score (4)'
  );
  assert.equal(
    Records.formatTiedRecordAlert(['Nora'], 'lowest Five Crowns score', 4),
    'Nora set a new lowest Five Crowns score (4)'
  );
});

test('818 Brick is retired as a primary Shame label', () => {
  const brick = Records.SHAME_CATALOG.find((row) => row.oldName === 'The 818 Brick');
  assert.ok(brick);
  assert.equal(brick.name, 'Worst final score · 818');
  assert.equal(brick.subtitle, '');
  const crash = Records.SHAME_CATALOG.find((row) => row.id === 'fc-worst-round');
  assert.equal(crash.name, 'Highest single-round score · Five Crowns');
  assert.equal(crash.subtitle, 'Crash and burn');
});

test('Explore copy hides catch-alls and moves positive records out of Shame', () => {
  const awards = Records.buildShameAwards({
    games: {},
    allTime: {longestWinningStreak: {player: 'Matt', value: 4}}
  }, [{name: 'Cat', wins: 0, games: 9, longestLast: 2}], {Cat: {busted: 3}});
  const ids = awards.map((row) => row.id);
  assert.ok(!ids.includes('no-wins'));
  assert.ok(!ids.includes('wizard-exact'));
  assert.ok(!ids.includes('comeback-wins'));
  assert.ok(!ids.includes('win-streak'));
  const html = paintHtml(QA_SCENARIOS['records-book'].data.history, 'explore', {
    rivalries: {
      top: [{a: 'Cat', b: 'Matt', aWins: 4, bWins: 11, together: 16}],
      lopsided: [{a: 'Cat', b: 'Matt', aWins: 2, bWins: 8, together: 10}]
    },
    playerCards: [{player: 'Matt', wins: 8, games: 15, currentStreak: 'W2'}]
  });
  assert.match(html, /Bid accuracy/);
  assert.match(html, /Longest stretch without a win/);
  assert.match(html, /Highest head-to-head win rate/);
  assert.match(html, /View player profiles/);
  assert.match(html, /Highest final-round score|Best 4-player final score|Best career exact-bid rate/);
  assert.doesNotMatch(html, /More from the book/);
  assert.doesNotMatch(html, /Longest losing streak/);
  assert.doesNotMatch(html, /Most games without a win/);
  assert.doesNotMatch(html, /Rook bids won/);
  assert.doesNotMatch(html, /stored-halftime/);
  assert.doesNotMatch(html, /stored Turbo/);
  assert.doesNotMatch(html, /This is not a second dashboard/);
  assert.doesNotMatch(html, /Biggest final-round swing/);
  assert.doesNotMatch(html, />career</);
  assert.doesNotMatch(html, /busts/);
});

test('head-to-head scoreline names ties and the rate denominator', () => {
  const lead = Records.headToHeadLead({a: 'Linda', b: 'Matt', aWins: 2, bWins: 4, together: 7});
  assert.equal(lead.scoreline, 'Linda 2 · Matt 4 · Tied 1');
  assert.equal(lead.leader, 'Matt');
  assert.equal(lead.ties, 1);
  assert.equal(lead.text, 'Matt leads 4-2');
});

test('addendum labels stay relabel-only', () => {
  const book = QA_SCENARIOS['records-book'].data.history;
  const overview = paintHtml(book, 'overview');
  const explore = paintHtml(book, 'explore', {
    rivalries: {
      top: [{a: 'Linda', b: 'Matt', aWins: 2, bWins: 4, together: 7}],
      lopsided: [{a: 'Linda', b: 'Matt', aWins: 2, bWins: 4, together: 7}]
    },
    playerCards: [{player: 'Matt', wins: 8, games: 15, currentStreak: 'W2'}],
    games: {
      ...Object.fromEntries(Records.GAMES.map((game) => [game.id, {}])),
      Wizard: {
        bestExactRateSingleGame: {player: 'Cat', value: 80, label: '8 of 10 bids', date: '10/19/2026'}
      },
      'Hand and Foot': {
        closestMargin: {player: 'Matt', value: 0, label: 'Matt by 0 over Megan'},
        bestGame: {player: 'Matt', value: 4577}
      },
      Rook: {
        closestMargin: {player: 'Matt', value: 0, label: 'Matt by 0 over Megan'},
        bestGame: {player: 'Matt', value: 110}
      }
    }
  });
  assert.match(overview, />Overview</);
  assert.match(overview, /Explore<span class="s2-tab-rest"> records<\/span>/);
  assert.match(overview, />Past nights</);
  assert.doesNotMatch(overview, /Only games without the Wheel on best final/);
  assert.match(explore, /Only games without the Wheel/);
  assert.match(explore, /8 of 10 bids/);
  assert.match(explore, /Best single-match exact rate/);
  assert.match(explore, /Linda 2 · Matt 4 · Tied 1/);
  assert.match(explore, /Places gained are measured immediately after each spin/);
  assert.doesNotMatch(explore, /won because of the wheel|the wheel caused/);
  assert.match(explore, /View player profiles/);
  assert.doesNotMatch(explore, /This is not a second dashboard/);
  assert.doesNotMatch(explore, /Matt by 0 over Megan/);
  const nights = paintHtml(book, 'nights');
  assert.match(nights, /Left early/);
  assert.doesNotMatch(nights, /Retired/);
  assert.match(nights, /Resume/);
});

test('Life Preserver totals include a paused night and stay per game', () => {
  const done = {
    game: '818',
    date: '10/19/2026',
    completed: true,
    originalRoster: ['Matt', 'Cat', 'Mike', 'Duke'],
    totals: {Matt: 40, Cat: 20, Mike: 10, Duke: 32},
    rounds: [
      {round: 1, scores: {Matt: 20, Cat: 20, Mike: 10, Duke: 8}},
      {round: 0, hailMaryBonus: true, scores: {Duke: 12}}
    ]
  };
  const open = {...done, completed: false, game: 'Wizard'};
  const events = Records.lifePreserverEvents([done, open], helpers);
  assert.deepEqual(events.map((event) => event.game).sort(), ['818', 'Wizard']);
  const summary = Records.lifePreserverSummary([
    {player: 'Duke', game: '818', adjustment: 12, placesGained: 1},
    {player: 'Duke', game: 'Wizard', adjustment: 8, placesGained: 1}
  ]);
  assert.equal(summary.length, 2);
  assert.ok(summary.every((row) => row.game === '818' || row.game === 'Wizard'));
  assert.equal(summary.find((row) => row.game === '818').adjustment, 12);
});

test('nightStandings ranks finishers and lists Left early unranked', () => {
  const match = {
    game: 'Wizard',
    totals: { Megan: 40, Matt: 30, Linda: 10 },
    winners: ['Megan'],
    retired: ['Linda'],
    originalRoster: ['Megan', 'Matt', 'Linda'],
    completed: true,
    rounds: [{ round: 1, scores: { Megan: 40, Matt: 30, Linda: 10 } }]
  };
  const helpers = {
    configs: { Wizard: { winLow: false } },
    getRecordedPlayers: (m) => (m.originalRoster || []).filter((p) => !(m.retired || []).includes(p)),
    getDisplayPlayers: (m) => m.originalRoster,
    sortPlayersByTotal: (players, totals, cfg) => players.slice().sort((a, b) => (cfg.winLow ? totals[a] - totals[b] : totals[b] - totals[a])),
    competitionPlaces: Scorebook.competitionPlaces,
    scorebook: Scorebook
  };
  const rows = Records.nightStandings(match, helpers);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].name, 'Megan');
  assert.equal(rows[0].place, 1);
  assert.equal(rows[1].name, 'Matt');
  assert.equal(rows[1].place, 2);
  assert.equal(rows[2].name, 'Linda');
  assert.equal(rows[2].place, null);
  assert.equal(rows[2].leftEarly, true);

  const model = Records.nightCardModel({ ...match, endedEarly: true, maxRounds: 7 }, helpers);
  assert.equal(model.endedEarly, true);
  assert.deepEqual(model.retired, ['Linda']);
});

test('early-ended better final does not take the full-game record', () => {
  assert.equal(Scorebook.isFullGame({
    game: 'Five Crowns',
    completed: true,
    endedEarly: true,
    maxRounds: 11,
    rounds: Array.from({ length: 3 }, (_, i) => ({ round: i + 1, scores: { Matt: 1 } })),
    totals: { Matt: 3 }
  }), false);
  assert.equal(Scorebook.isFullGame({
    game: 'Five Crowns',
    completed: true,
    maxRounds: 11,
    rounds: Array.from({ length: 11 }, (_, i) => ({ round: i + 1, scores: { Matt: 8 } })),
    totals: { Matt: 88 }
  }), true);
});

test('nightStandings ranks finishers only with no gaps after a departed seat', () => {
  const match = {
    game: 'Rook',
    totals: { Owen: 110, Priya: 90, Theo: 50 },
    winners: ['Owen'],
    retired: ['Theo'],
    originalRoster: ['Owen', 'Priya', 'Theo'],
    completed: true,
    rounds: [{ round: 1, scores: { Owen: 110, Priya: 90, Theo: 50 } }]
  };
  const helpers = {
    configs: { Rook: { winLow: false } },
    // Intentionally include retired in getRecordedPlayers to prove nightStandings still drops them.
    getRecordedPlayers: (m) => m.originalRoster.slice(),
    getDisplayPlayers: (m) => m.originalRoster,
    sortPlayersByTotal: (players, totals, cfg) => players.slice().sort((a, b) => (cfg.winLow ? totals[a] - totals[b] : totals[b] - totals[a])),
    competitionPlaces: Scorebook.competitionPlaces,
    scorebook: Scorebook
  };
  const rows = Records.nightStandings(match, helpers);
  assert.deepEqual(rows.map((r) => [r.name, r.place, !!r.leftEarly]), [
    ['Owen', 1, false],
    ['Priya', 2, false],
    ['Theo', null, true]
  ]);
});

test('nightCardHtml puts Left early in its own section without a dash place', () => {
  const model = {
    id: 'n1',
    gameTitle: 'Rook',
    incomplete: false,
    endedEarly: false,
    throughRound: 1,
    rounds: 1,
    assisted: false,
    retired: ['Theo'],
    winners: ['Owen'],
    winnerText: 'Owen won',
    showResume: false,
    standings: [
      { name: 'Owen', score: 110, place: 1, isWinner: true, retired: false, leftEarly: false },
      { name: 'Priya', score: 90, place: 2, isWinner: false, retired: false, leftEarly: false },
      { name: 'Theo', score: 50, place: null, isWinner: false, retired: true, leftEarly: true }
    ]
  };
  const html = Records.nightCardHtml(model, {
    escapeHtml: (s) => String(s),
    getAvatarImg: () => '<img>'
  }, false);
  assert.match(html, /s2-night-left-label">Left early</);
  assert.match(html, /is-left-early/);
  assert.doesNotMatch(html, /is-left-early[\s\S]*?—/);
  assert.match(html, /s2-night-place">1st</);
  assert.match(html, /s2-night-place">2nd</);
  assert.doesNotMatch(html, /s2-night-place">3(?:rd|\.)</);
});

test('Past nights competition ranks: ties read 1, 1, 3 and departed take no spot', () => {
  const match = {
    game: 'Wizard',
    totals: { Megan: 50, Matt: 50, Cat: 20, Linda: 5 },
    winners: ['Megan', 'Matt'],
    retired: ['Linda'],
    originalRoster: ['Megan', 'Matt', 'Cat', 'Linda'],
    completed: true,
    countResult: true,
    rounds: [{ round: 1, scores: { Megan: 50, Matt: 50, Cat: 20, Linda: 5 } }]
  };
  const rows = Records.nightStandings(match, helpers);
  assert.deepEqual(rows.map((r) => [r.name, r.place, !!r.leftEarly]), [
    ['Matt', 1, false],
    ['Megan', 1, false],
    ['Cat', 3, false],
    ['Linda', null, true]
  ]);
  const model = Records.nightCardModel(match, helpers);
  const html = Records.nightCardHtml(model, {
    escapeHtml: (s) => String(s),
    getAvatarImg: () => '<img>'
  }, false);
  assert.match(html, /s2-night-place">1st</);
  assert.match(html, /s2-night-place">3rd</);
  assert.doesNotMatch(html, /s2-night-place">2nd</);
  assert.match(html, /s2-night-left-label">Left early</);
  // bpg2: the same game left uncounted is not a ranking.
  const uncounted = Records.nightCardHtml(Records.nightCardModel({...match, countResult: false}, helpers), {
    escapeHtml: (s) => String(s),
    getAvatarImg: () => '<img>'
  }, false);
  assert.doesNotMatch(uncounted, /s2-night-place">(1st|3rd)</);
  assert.match(uncounted, /not counted/);
});

test('demo career wins sum from completed nights, including ties and assisted', () => {
  const book = buildDemoBook(QA_SCENARIOS);
  const tally = Records.careerWinTally(book.history, {scorebook: Scorebook});
  assert.match(tally.rule, /One counting rule/);
  assert.match(tally.rule, /Every tied winner gets a win/);
  assert.match(tally.rule, /never a winner/);
  assert.equal(tally.counted, 7);
  assert.equal(tally.winSum, 8);
  assert.equal(tally.rows.filter((row) => !row.counts && row.reason === 'unfinished').length >= 1, true);
  assert.equal(tally.rows.some((row) => row.assisted && !row.counts), true);
  const assisted = book.history.find((row) => row.id === 1786100000008);
  const countedAssisted = Records.careerWinTally([{...assisted, countResult: true}], {scorebook: Scorebook});
  assert.equal(countedAssisted.counted, 1);
  assert.equal(countedAssisted.winSum, 3);
  const tied = book.history.find((row) => row.id === 1784390400000);
  const countedTie = Records.careerWinTally([{...tied, countResult: true}], {scorebook: Scorebook});
  assert.equal(countedTie.winSum, 2);
});

test('Passport career stats equal the per-match tally for every demo player', () => {
  const book = buildDemoBook(QA_SCENARIOS);
  const tally = Records.careerWinTally(book.history, {scorebook: Scorebook});
  Object.keys(tally.players).forEach((name) => {
    const passport = Records.playerCareerStats(book.history, {scorebook: Scorebook, player: name});
    assert.equal(passport.wins, tally.players[name].wins, `${name} wins`);
    assert.equal(passport.games, tally.players[name].games, `${name} games`);
  });
});

test('Canasta partners share a counted win and an uncounted night stays at zero', () => {
  const match = {
    game: 'Hand and Foot',
    outcome: 'uncertain',
    totals: {Ann: 11, Bo: 11, Cy: 6, Dee: 6},
    winners: ['Ann'],
    handFoot: {
      format: 'teams',
      sides: [{members: ['Ann', 'Bo']}, {members: ['Cy', 'Dee']}]
    },
    originalRoster: ['Ann', 'Bo', 'Cy', 'Dee'],
    rounds: [{round: 1, scores: {Ann: 11, Bo: 11, Cy: 6, Dee: 6}}]
  };
  const rows = Records.nightStandings(match, helpers);
  assert.deepEqual(rows.map((row) => [row.name, row.place]), [['Ann', 1], ['Bo', 1], ['Cy', 2], ['Dee', 2]]);
  const hidden = Records.careerWinTally([match], {scorebook: Scorebook});
  assert.equal(hidden.counted, 0);
  const counted = Records.careerWinTally([{...match, countResult: true}], {scorebook: Scorebook});
  assert.equal(counted.players.Ann.wins, 1);
  assert.equal(counted.players.Bo.wins, 1);
  assert.equal(counted.players.Cy.wins, 0);
  assert.equal(counted.players.Dee.games, 1);
  assert.equal(counted.players.Bo.games, 1);
});

test('tied winners each get a win on the shared career function', () => {
  const match = {
    game: 'Flip 7 Vengeance',
    outcome: 'finished',
    completed: true,
    totals: {Ada: 40, Beau: 40, Cy: 10},
    winners: ['Ada', 'Beau'],
    originalRoster: ['Ada', 'Beau', 'Cy'],
    rounds: [{round: 1, scores: {Ada: 40, Beau: 40, Cy: 10}}]
  };
  assert.deepEqual(Records.eligibleWinners(match, {scorebook: Scorebook}), ['Ada', 'Beau']);
  assert.equal(Records.playerCareerStats([match], {scorebook: Scorebook, player: 'Ada'}).wins, 1);
  assert.equal(Records.playerCareerStats([match], {scorebook: Scorebook, player: 'Beau'}).wins, 1);
  assert.equal(Records.playerCareerStats([match], {scorebook: Scorebook, player: 'Cy'}).wins, 0);
  assert.equal(Records.playerCareerStats([match], {scorebook: Scorebook, player: 'Ada'}).games, 1);
});

test('unfinished nights are excluded from wins, win %, and games', () => {
  const history = [
    {
      game: 'Five Crowns',
      completed: false,
      totals: {Ada: 5, Beau: 9},
      winners: ['Ada'],
      originalRoster: ['Ada', 'Beau'],
      rounds: [{round: 1, scores: {Ada: 5, Beau: 9}}]
    },
    {
      game: 'Five Crowns',
      outcome: 'finished',
      completed: true,
      totals: {Ada: 10, Beau: 8},
      winners: ['Beau'],
      originalRoster: ['Ada', 'Beau'],
      rounds: [{round: 1, scores: {Ada: 10, Beau: 8}}]
    }
  ];
  const ada = Records.playerCareerStats(history, {scorebook: Scorebook, player: 'Ada'});
  const beau = Records.playerCareerStats(history, {scorebook: Scorebook, player: 'Beau'});
  assert.equal(ada.wins, 0);
  assert.equal(ada.games, 1);
  assert.equal(beau.wins, 1);
  assert.equal(beau.games, 1);
  assert.equal(ada.games ? ada.wins / ada.games : 0, 0);
});

test('left-early player who would have won is not a winner; remaining finishers win', () => {
  const match = {
    game: 'Five Crowns',
    outcome: 'finished',
    completed: true,
    totals: {Ada: 4, Beau: 10, Cy: 12},
    winners: ['Ada'],
    retired: ['Ada'],
    originalRoster: ['Ada', 'Beau', 'Cy'],
    rounds: [{round: 1, scores: {Ada: 4, Beau: 10, Cy: 12}}]
  };
  assert.deepEqual(Records.eligibleWinners(match, {scorebook: Scorebook}), ['Beau']);
  const ada = Records.playerCareerStats([match], {scorebook: Scorebook, player: 'Ada'});
  const beau = Records.playerCareerStats([match], {scorebook: Scorebook, player: 'Beau'});
  assert.equal(ada.wins, 0);
  assert.equal(ada.games, 1);
  assert.equal(beau.wins, 1);
  assert.equal(beau.games, 1);
  assert.equal(Records.playerWonMatch(match, 'Ada', {scorebook: Scorebook}), false);
});

test('demo Rook night has a left-early player and does not change the stored winners', () => {
  const book = buildDemoBook(QA_SCENARIOS);
  const rook = book.history.find((row) => row.game === 'Rook' && (row.retired || []).includes('Theo'));
  assert.ok(rook, 'demo fixture should include the remapped Rook night with Theo left early');
  assert.deepEqual(Records.eligibleWinners(rook, {scorebook: Scorebook}).slice().sort(), ['Nora', 'Owen']);
  const theo = Records.playerCareerStats([rook], {scorebook: Scorebook, player: 'Theo'});
  assert.equal(theo.wins, 0);
  assert.equal(theo.games, 0);
});

test('Delete game is on a past night and stays off the live match', () => {
  const model = {
    id: 9,
    game: 'Wizard',
    gameTitle: 'Wizard',
    incomplete: false,
    winners: ['Ava'],
    standings: [{name: 'Ava', score: 10, place: 1, isWinner: true, leftEarly: false, retired: false}],
    retired: [],
    rounds: 1,
    assisted: false,
    winnerText: 'Ava',
    showResume: false,
    showCountToggle: false,
    throughRound: 1
  };
  const ctx = {
    escapeHtml: (value) => String(value ?? ''),
    getAvatarImg: () => '',
    table: {currentGame: {id: 3}},
    expandedNights: new Set()
  };
  assert.match(Records.nightCardHtml(model, ctx, false), /Delete game/);
  assert.doesNotMatch(Records.nightCardHtml({...model, id: 3}, ctx, false), /Delete game/);
});

test('biggest single-game comeback uses round totals, not Turbo', () => {
  const rounds = [];
  for (let i = 1; i <= 15; i += 1) {
    rounds.push({
      round: i,
      scores: i <= 7
        ? {Ada: i === 1 ? 100 : 0, Bea: 10, Cleo: 0, Dee: 5}
        : {Ada: 0, Bea: 0, Cleo: 20, Dee: 0}
    });
  }
  const match = {
    game: 'Wizard',
    date: '10/27/2026',
    originalRoster: ['Ada', 'Bea', 'Cleo', 'Dee'],
    winners: ['Cleo'],
    totals: {Ada: 100, Bea: 70, Cleo: 160, Dee: 35},
    rounds
  };
  assert.equal(Scorebook.countsForScoreMagnitude(match), true);
  const row = Records.biggestSingleGameComeback([match], helpers);
  assert.equal(row.player, 'Cleo');
  assert.equal(row.value, 100);
  assert.equal(row.label, 'Last at halfway, won Wizard');
  assert.equal(Records.shouldShowComebackStats([match]), false);
  const book = QA_SCENARIOS['records-book'].data.history;
  const shown = Records.biggestSingleGameComeback(book, helpers);
  assert.equal(shown.player, 'Cleo');
  assert.equal(shown.value, 100);
  assert.equal(shown.label, 'Last at halfway, won Wizard');
});

test('a team comeback uses the shelf name and both partners', () => {
  const match = QA_SCENARIOS['canasta-comeback'].data.history[0];
  const row = Records.biggestSingleGameComeback([match], helpers);
  assert.equal(row.label, 'Last at halfway, won Canasta');
  assert.equal(Records.recordHolderText(row), 'Cat and Mike');
  assert.equal(row.value, 180);
  assert.equal(Records.publicGamePhrase('Hand and Foot'), 'Canasta');
  assert.equal(Records.publicGamePhrase('Flip 7 Vengeance'), 'Flip 7');
  assert.equal(Records.publicGamePhrase('Most played Hand and Foot'), 'Most played Canasta');
  const book = QA_SCENARIOS['records-book'].data.history;
  const shown = Records.biggestSingleGameComeback(book, helpers);
  assert.equal(shown.player, 'Cleo');
  assert.equal(shown.label, 'Last at halfway, won Wizard');
  const mixed = QA_SCENARIOS['comeback-by-game'].data.history;
  assert.equal(Records.biggestSingleGameComeback(mixed, helpers), null);
  const rows = Records.biggestComebacksByGame(mixed, helpers);
  const wizard = rows.find((row) => row.game === 'Wizard');
  const canasta = rows.find((row) => row.game === 'Hand and Foot');
  assert.equal(rows.length, 2);
  assert.equal(wizard.player, 'Cleo');
  assert.equal(wizard.value, 100);
  assert.equal(wizard.label, 'Last at halfway, won Wizard');
  assert.equal(canasta.value, 180);
  assert.equal(canasta.label, 'Last at halfway, won Canasta');
  assert.equal(Records.recordHolderText(canasta), 'Cat and Mike');
  assert.ok(rows.indexOf(wizard) < rows.indexOf(canasta));
});

test('Hall of Fame names a three-way tie at laptop width', () => {
  const html = paintHtml([{
    id: 1,
    game: 'Five Crowns',
    date: '10/1/2026',
    rounds: Array.from({length: 11}, (_, index) => ({round: index + 1, scores: {Ada: 1, Cleo: 1, Bea: 1}})),
    totals: {Ada: 11, Cleo: 11, Bea: 11},
    winners: ['Ada', 'Cleo', 'Bea'],
    completed: true
  }], 'overview', {
    games: {
      'Five Crowns': {
        bestGame: {
          player: 'Ada',
          value: 11,
          ties: [
            {player: 'Ada', value: 11},
            {player: 'Cleo', value: 11},
            {player: 'Bea', value: 11}
          ]
        }
      }
    }
  });
  assert.match(html, /Ada, Cleo, and Bea/);
  assert.doesNotMatch(html, /\+ 1 more/);
});

test('Player career cards are on the records overview and say Canasta', () => {
  const html = paintHtml([{
    id: 2,
    game: 'Hand and Foot',
    date: '10/2/2026',
    rounds: [{round: 1, scores: {Ada: 10}}],
    totals: {Ada: 10},
    winners: ['Ada'],
    completed: true,
    countResult: true, // bpg2: a counted result, so Records renders instead of the empty state
    completed: true
  }], 'overview', {
    playerCards: [{
      player: 'Ada',
      wins: 1,
      games: 3,
      winRate: 33,
      favorite: 'Hand and Foot',
      currentStreak: 'W1',
      bestGameType: 'Hand and Foot (100%)',
      nemesisGame: 'Hand and Foot (0%)',
      trend: 'Holding steady',
      bests: [{name: 'Hand and Foot', best: {value: 10}, worst: {value: 4}}]
    }]
  });
  assert.match(html, /Player career cards/);
  assert.match(html, /Most played Canasta/);
  assert.doesNotMatch(html, /Most played Hand and Foot/);
  assert.match(html, /Best type Canasta/);
});

test('Canasta Got the 22, Went out, and Cards left show on Records', () => {
  require('../public/assets/hand-foot-logic.js');
  const html = paintHtml([{
    id: 3,
    game: 'Hand and Foot',
    date: '10/3/2026',
    originalRoster: ['Ann', 'Bo'],
    totals: {Ann: 100, Bo: 40},
    winners: ['Ann'],
    completed: true,
    countResult: true, // bpg2: a counted result, so Records renders instead of the empty state
    rounds: [{
      round: 1,
      scores: {Ann: 100, Bo: 40},
      handFootParts: {
        Ann: {basic: 1, count: 20, got22: true, wentOut: true, cardsLeft: 0, roundScore: 100},
        Bo: {basic: 1, count: 20, got22: false, wentOut: false, cardsLeft: 12, roundScore: 40}
      }
    }]
  }], 'explore');
  assert.match(html, /Got the 22/);
  assert.match(html, /Went out/);
  assert.match(html, /Cards left/);
  assert.match(html, /Ann/);
  const overview = paintHtml([{
    id: 3,
    game: 'Hand and Foot',
    date: '10/3/2026',
    originalRoster: ['Ann', 'Bo'],
    totals: {Ann: 100, Bo: 40},
    winners: ['Ann'],
    completed: true,
    countResult: true, // bpg2: a counted result, so Records renders instead of the empty state
    rounds: [{
      round: 1,
      scores: {Ann: 100, Bo: 40},
      handFootParts: {
        Ann: {basic: 1, count: 20, got22: true, wentOut: true, cardsLeft: 0, roundScore: 100},
        Bo: {basic: 1, count: 20, got22: false, wentOut: false, cardsLeft: 12, roundScore: 40}
      }
    }]
  }], 'overview', {
    playerCards: [{
      player: 'Ann',
      wins: 1,
      games: 1,
      winRate: 100,
      favorite: 'Hand and Foot',
      currentStreak: 'W1',
      bestGameType: 'Hand and Foot (100%)',
      nemesisGame: 'Hand and Foot (0%)',
      trend: 'Holding steady',
      bests: []
    }]
  });
  assert.match(overview, /data-canasta-events="overview"/);
  assert.match(overview, /Got the 22/);
  assert.match(overview, /Went out/);
  assert.match(overview, /Cards left/);
  assert.match(overview, /data-canasta-events="career"/);
  const phone = paintHtml([{
    id: 3,
    game: 'Hand and Foot',
    date: '10/3/2026',
    originalRoster: ['Ann', 'Bo'],
    totals: {Ann: 100, Bo: 40},
    winners: ['Ann'],
    completed: true,
    countResult: true, // bpg2: a counted result, so Records renders instead of the empty state
    rounds: [{
      round: 1,
      scores: {Ann: 100, Bo: 40},
      handFootParts: {
        Ann: {basic: 1, count: 20, got22: true, wentOut: true, cardsLeft: 0, roundScore: 100},
        Bo: {basic: 1, count: 20, got22: false, wentOut: false, cardsLeft: 12, roundScore: 40}
      }
    }]
  }], 'explore', {}, {compact: true});
  assert.match(phone, /<details class="s2-disclose">/);
  assert.match(phone, /Got the 22/);
});

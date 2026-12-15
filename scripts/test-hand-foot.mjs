import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const require = createRequire(import.meta.url);
const HF = require('../public/assets/hand-foot-logic.js');

test('four rounds use the usual minimum melds', () => {
  assert.deepEqual(HF.MELDS, [50, 90, 120, 150]);
  assert.equal(HF.ROUNDS, 4);
  assert.equal(HF.meldForRound(1), 50);
  assert.equal(HF.meldForRound(2), 90);
  assert.equal(HF.meldForRound(3), 120);
  assert.equal(HF.meldForRound(4), 150);
  assert.equal(HF.meldForRound(5), null);
});

test('player counts pick the locked default format', () => {
  assert.equal(HF.defaultFormat(2), 'singles');
  assert.equal(HF.defaultFormat(3), 'singles');
  assert.equal(HF.defaultFormat(4), 'teams');
  assert.equal(HF.defaultFormat(5), 'singles');
  assert.equal(HF.defaultFormat(6), 'teams');
});

test('teams are one score column and singles stay one per player', () => {
  const four = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  assert.deepEqual(HF.scoringKeys(four), ['Ann & Bo', 'Cy & Dee']);
  assert.deepEqual(four[0].members, ['Ann', 'Bo']);
  assert.equal(HF.scoringKeys(four).includes('Ann'), false);

  const six = HF.buildSides(['A', 'B', 'C', 'D', 'E', 'F'], 'teams');
  assert.deepEqual(HF.scoringKeys(six), ['A, B & C', 'D, E & F']);
  assert.equal(six.length, 2);
  assert.equal(six[0].members.length, 3);
  assert.equal(six.every(side => side.members.length === 3), true);

  const singles = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'singles');
  assert.deepEqual(HF.scoringKeys(singles), ['Ann', 'Bo', 'Cy', 'Dee']);

  const headsUp = HF.buildSides(['Ann', 'Bo'], 'singles');
  assert.deepEqual(HF.scoringKeys(headsUp), ['Ann', 'Bo']);
});

test('two, four, and six players use the locked columns', () => {
  assert.deepEqual(HF.scoringKeys(HF.buildSides(['Ann', 'Bo'], 'teams')), ['Ann', 'Bo']);
  assert.deepEqual(HF.scoringKeys(HF.buildSides(['Ann', 'Bo'], 'singles')), ['Ann', 'Bo']);

  const fourTeams = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  assert.deepEqual(HF.scoringKeys(fourTeams), ['Ann & Bo', 'Cy & Dee']);
  assert.deepEqual(HF.scoringKeys(HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'singles')), ['Ann', 'Bo', 'Cy', 'Dee']);

  const sixTeams = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay'], 'teams');
  assert.deepEqual(HF.scoringKeys(sixTeams), ['Ann, Bo & Cy', 'Dee, Eve & Fay']);
  assert.equal(sixTeams.length, 2);
  assert.deepEqual(sixTeams[0].members, ['Ann', 'Bo', 'Cy']);
  assert.deepEqual(sixTeams[1].members, ['Dee', 'Eve', 'Fay']);
  assert.deepEqual(
    HF.scoringKeys(HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay'], 'singles')),
    ['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay']
  );

  assert.deepEqual(HF.scoringKeys(HF.buildSides(['Ann', 'Bo', 'Cy'], 'teams')), ['Ann', 'Bo', 'Cy']);
  assert.deepEqual(HF.scoringKeys(HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee', 'Eve'], 'teams')), ['Ann', 'Bo', 'Cy', 'Dee', 'Eve']);
});

test('negative rounds stay negative when the match total is added up', () => {
  const keys = ['Ann & Bo', 'Cy & Dee'];
  const totals = HF.totalForSides([
    { scores: { 'Ann & Bo': -30, 'Cy & Dee': 110 } },
    { scores: { 'Ann & Bo': 20, 'Cy & Dee': -15 } }
  ], keys);
  assert.deepEqual(totals, { 'Ann & Bo': -10, 'Cy & Dee': 95 });
  assert.equal(HF.roundScore({ cardPoints: 20, bonuses: 0, cardsLeft: 50 }), -30);
});

test('two players each enter canastas, red threes, a foot penalty, and card points', () => {
  const ann = { canastas: 2, redThrees: 1, footPenalty: 0, cardPoints: 80 };
  const bo = { canastas: 0, redThrees: 3, footPenalty: 100, cardPoints: -20 };
  assert.equal(HF.roundScore(ann), 1180);
  assert.equal(HF.roundScore(bo), 180);
  const keys = HF.scoringKeys(HF.buildSides(['Ann', 'Bo'], 'singles'));
  assert.deepEqual(keys, ['Ann', 'Bo']);
  assert.deepEqual(HF.totalForSides([
    { scores: { Ann: HF.roundScore(ann), Bo: HF.roundScore(bo) } }
  ], keys), { Ann: 1180, Bo: 180 });
});

test('a team side uses that same five-input score once', () => {
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const keys = HF.scoringKeys(sides);
  const annBo = HF.roundScore({ canastas: 2, redThrees: 1, footPenalty: 0, cardPoints: 80 });
  const cyDee = HF.roundScore({ canastas: 0, redThrees: 0, footPenalty: 100, cardPoints: 40 });
  assert.equal(annBo, 1180);
  assert.equal(cyDee, -60);
  assert.deepEqual(HF.totalForSides([
    { scores: { 'Ann & Bo': annBo, 'Cy & Dee': cyDee } }
  ], keys), { 'Ann & Bo': 1180, 'Cy & Dee': -60 });
  assert.equal(keys.includes('Ann'), false);
});

// Older saves still use one canasta count times 500. A new round splits
// that into clean 500 and dirty 300. One red three is 100, so four red
// threes are 400 unless the table edits the rate. The old foot penalty
// stays on those older saves. A new round subtracts cards left instead.
test('the round is canastas times 500, plus red threes times 100, plus card points, minus the foot penalty', () => {
  assert.deepEqual(HF.SCORE_DEFAULTS, {
    cleanCanastaEach: 500,
    dirtyCanastaEach: 300,
    redThreeEach: 100,
    goingOutBonus: 100,
    canastaEach: 500,
    footPenalty: 100
  });
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 1, footPenalty: 0, cardPoints: 0 }), 600);
  assert.equal(HF.roundScore({ canastas: 2, redThrees: 0, footPenalty: 0, cardPoints: 35 }), 1035);
  assert.equal(HF.roundScore({ canastas: '1', redThrees: '', footPenalty: '-', cardPoints: '15' }), 515);
  assert.equal(HF.roundScore({ canastas: 0, redThrees: 4, footPenalty: 0, cardPoints: 0 }), 400);
});

test('a blank foot penalty subtracts nothing, and 100 applies only when that side enters it', () => {
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 0, footPenalty: '', cardPoints: 20 }), 520);
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 0, footPenalty: 0, cardPoints: 20 }), 520);
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 0, footPenalty: 100, cardPoints: 20 }), 420);
  assert.equal(HF.roundScore({ canastas: 0, redThrees: 0, footPenalty: -100, cardPoints: 50 }), -50);
});

test('negative card points stay in the automatic round', () => {
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 0, footPenalty: 0, cardPoints: -40 }), 460);
  assert.equal(HF.roundScore({ canastas: 0, redThrees: 0, footPenalty: 100, cardPoints: -25 }), -125);
});

test('canasta and red-three rates stay editable', () => {
  assert.equal(HF.roundScore({ canastas: 2, redThrees: 1, footPenalty: 0, cardPoints: 0, canastaEach: 300, redThreeEach: 100 }), 700);
  assert.equal(HF.roundScore({ canastas: 0, redThrees: 4, footPenalty: 0, cardPoints: 0, redThreeEach: 200 }), 800);
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 0, footPenalty: 0, cardPoints: 0, canastaEach: '' }), 500);
});

test('a team total is recorded for both teammates', () => {
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const totals = { 'Ann & Bo': -15, 'Cy & Dee': 0 };
  assert.deepEqual(HF.recordedKeys(sides, totals), ['Ann', 'Bo', 'Cy', 'Dee']);
  assert.deepEqual(HF.scoringKeys(sides), ['Ann & Bo', 'Cy & Dee']);

  const six = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay'], 'teams');
  const sixTotals = { 'Ann, Bo & Cy': 40 };
  assert.deepEqual(HF.recordedKeys(six, sixTotals), ['Ann', 'Bo', 'Cy']);
  assert.equal(HF.recordedKeys(six, sixTotals).includes('Dee'), false);

  const headsUp = HF.buildSides(['Ann', 'Bo'], 'singles');
  assert.deepEqual(HF.recordedKeys(headsUp, { Ann: -5, Bo: 12 }), ['Ann', 'Bo']);
});

test('renaming a player rewrites the side key and a partner merge collapses that side', () => {
  const teams = { format: 'teams', sides: HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams') };
  const renamed = HF.renameMember(teams, 'Ann', 'Annie');
  assert.equal(renamed.config.sides[0].key, 'Annie & Bo');
  assert.deepEqual(renamed.config.sides[0].members, ['Annie', 'Bo']);
  assert.equal(renamed.config.sides[1].key, 'Cy & Dee');
  assert.deepEqual(renamed.keyMap, { 'Ann & Bo': 'Annie & Bo' });

  const merged = HF.renameMember(teams, 'Ann', 'Bo');
  assert.deepEqual(merged.config.sides[0].members, ['Bo']);
  assert.equal(merged.config.sides[0].key, 'Bo');
  assert.equal(merged.keyMap['Ann & Bo'], 'Bo');

  const singles = { format: 'singles', sides: HF.buildSides(['Ann', 'Bo'], 'singles') };
  const headsUp = HF.renameMember(singles, 'Ann', 'Annie');
  assert.equal(headsUp.config.sides[0].key, 'Annie');
  assert.deepEqual(headsUp.keyMap, { Ann: 'Annie' });

  const three = { format: 'singles', sides: HF.buildSides(['Ann', 'Bo', 'Cy'], 'singles') };
  const collapsed = HF.renameMember(three, 'Ann', 'Bo');
  assert.deepEqual(HF.scoringKeys(collapsed.config.sides), ['Bo', 'Cy']);
  assert.deepEqual(HF.recordedKeys(collapsed.config.sides, { Bo: 10, Cy: -4 }), ['Bo', 'Cy']);
  assert.equal(collapsed.keyMap.Ann, 'Bo');
});

test('a repeated side key is recorded once', () => {
  const dup = [{ key: 'Bo', members: ['Bo'] }, { key: 'Bo', members: ['Bo'] }, { key: 'Cy', members: ['Cy'] }];
  assert.deepEqual(HF.scoringKeys(dup), ['Bo', 'Cy']);
  assert.deepEqual(HF.recordedKeys(dup, { Bo: -8, Cy: 0 }), ['Bo', 'Cy']);
});

test('each scoring input is its own field and survives a history save', () => {
  const round = HF.persistRound(1, {
    Ann: { canastas: 2, redThrees: 1, footPenalty: 0, cardPoints: 80 },
    Bo: { canastas: 0, redThrees: 3, footPenalty: 100, cardPoints: -20 }
  });
  assert.deepEqual(round.handFootParts.Ann, {
    canastas: 2,
    canastaPoints: 1000,
    redThrees: 1,
    footPenalty: 0,
    cardPoints: 80,
    canastaEach: 500,
    redThreeEach: 100,
    roundScore: 1180
  });
  assert.equal(round.scores.Ann, 1180);
  assert.equal(round.scores.Ann, round.handFootParts.Ann.roundScore);
  assert.equal(round.handFootParts.Bo.redThrees, 3);
  assert.equal(round.handFootParts.Bo.footPenalty, 100);
  assert.equal(round.handFootParts.Bo.cardPoints, -20);
  assert.equal(round.handFootParts.Bo.roundScore, 180);
  assert.equal(Object.prototype.hasOwnProperty.call(round.handFootParts.Ann, 'bonuses'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(round.handFootParts.Ann, 'cardsLeft'), false);

  const match = {
    id: 1,
    game: 'Hand and Foot',
    handFoot: { format: 'singles', sides: HF.buildSides(['Ann', 'Bo'], 'singles') },
    totals: { Ann: 1180, Bo: 180 },
    rounds: [round]
  };
  const saved = JSON.parse(JSON.stringify(HF.normalizeMatch(match)));
  assert.equal(saved.rounds[0].handFootParts.Ann.canastas, 2);
  assert.equal(saved.rounds[0].handFootParts.Ann.redThrees, 1);
  assert.equal(saved.rounds[0].handFootParts.Ann.footPenalty, 0);
  assert.equal(saved.rounds[0].handFootParts.Ann.cardPoints, 80);
  assert.equal(saved.rounds[0].handFootParts.Ann.roundScore, 1180);
  assert.equal(saved.rounds[0].scores.Ann, 1180);
  assert.equal(saved.rounds[0].scores.Bo, 180);
  assert.deepEqual(HF.sumFieldForPlayer([saved], 'Ann', 'redThrees'), {
    total: 1, roundsRecorded: 1, roundsUnknown: 0
  });
  assert.deepEqual(HF.sumFieldForMatch(saved, 'canastas'), {
    total: 2, roundsRecorded: 2, roundsUnknown: 0
  });
});

test('one team entry is copied onto both teammates and a match total counts the pair once', () => {
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const round = HF.persistTeamRound(2, {
    'Ann & Bo': { canastas: 1, redThrees: 4, footPenalty: 0, cardPoints: 10 },
    'Cy & Dee': { canastas: 0, redThrees: 1, footPenalty: 100, cardPoints: 0 }
  }, sides);
  const match = HF.normalizeMatch({
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    totals: { Ann: 910, Bo: 910, Cy: 0, Dee: 0 },
    rounds: [round]
  });
  assert.equal(match.rounds[0].handFootParts.Ann.redThrees, 4);
  assert.equal(match.rounds[0].handFootParts.Bo.redThrees, 4);
  assert.equal(match.rounds[0].handFootParts.Ann.canastaPoints, 500);
  assert.equal(match.rounds[0].handFootParts.Ann.roundScore, 500 + 400 + 10);
  assert.equal(match.rounds[0].scores.Ann, 910);
  assert.equal(match.rounds[0].scores.Bo, 910);
  assert.equal(match.rounds[0].scores.Cy, 0);
  assert.equal(match.rounds[0].scores.Dee, 0);
  assert.notEqual(match.rounds[0].handFootParts.Ann, match.rounds[0].handFootParts.Bo);
  assert.deepEqual(match.rounds[0].handFootParts.Ann, match.rounds[0].handFootParts.Bo);
  assert.equal(Object.prototype.hasOwnProperty.call(match.rounds[0].handFootParts, 'Ann & Bo'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(match.rounds[0].scores, 'Ann & Bo'), false);
  assert.equal(HF.sumFieldForPlayer([match], 'Ann', 'redThrees').total, 4);
  assert.equal(HF.sumFieldForPlayer([match], 'Bo', 'redThrees').total, 4);
  assert.equal(HF.sumFieldForPlayer([match], 'Ann', 'roundScore').total, 910);
  assert.equal(HF.sumFieldForPlayer([match], 'Bo', 'roundScore').total, 910);
  assert.equal(HF.sumFieldForMatch(match, 'redThrees').total, 5);
  assert.equal(HF.sumFieldForMatch(match, 'roundScore').total, 910);
});

test('red threes add across saved Hand and Foot matches and skip other games', () => {
  const first = {
    game: 'Hand and Foot',
    handFoot: { format: 'singles', sides: HF.buildSides(['Ann', 'Bo'], 'singles') },
    rounds: [HF.persistRound(1, {
      Ann: { canastas: 0, redThrees: 2, footPenalty: 0, cardPoints: 0 },
      Bo: { canastas: 0, redThrees: 1, footPenalty: 0, cardPoints: 0 }
    })]
  };
  const second = {
    game: 'Hand and Foot',
    handFoot: { format: 'singles', sides: HF.buildSides(['Ann', 'Cy'], 'singles') },
    rounds: [HF.persistRound(1, {
      Ann: { canastas: 1, redThrees: 3, footPenalty: 0, cardPoints: 0 },
      Cy: { canastas: 0, redThrees: 0, footPenalty: 0, cardPoints: 0 }
    })]
  };
  const wizard = { game: 'Wizard', rounds: [{ round: 1, scores: { Ann: 20 } }] };
  const history = [first, wizard, second];
  assert.deepEqual(HF.sumFieldForPlayer(history, 'Ann', 'redThrees'), {
    total: 5, roundsRecorded: 2, roundsUnknown: 0
  });
  assert.equal(HF.sumFieldForPlayer(history, 'Ann', 'canastas').total, 1);
  assert.equal(HF.sumFieldForMatch(wizard, 'redThrees').total, 0);
});

test('an older three-field save keeps its score and does not invent canasta or red-three counts', () => {
  const oldRound = {
    round: 1,
    scores: { Ann: -30, Bo: 120 },
    handFootParts: {
      Ann: { cardPoints: 20, bonuses: 0, cardsLeft: 50 },
      Bo: { cardPoints: 100, bonuses: 50, cardsLeft: 30 }
    }
  };
  const mapped = HF.normalizeMatch({
    game: 'Hand and Foot',
    handFoot: { format: 'singles', sides: HF.buildSides(['Ann', 'Bo'], 'singles') },
    rounds: [oldRound]
  });
  const ann = mapped.rounds[0].handFootParts.Ann;
  assert.equal(mapped.rounds[0].scores.Ann, -30);
  assert.equal(ann.roundScore, -30);
  assert.equal(ann.cardPoints, 20);
  assert.equal(ann.bonuses, 0);
  assert.equal(ann.cardsLeft, 50);
  assert.equal(ann.legacy, true);
  assert.equal(HF.roundScore(ann), -30);
  assert.equal(Object.prototype.hasOwnProperty.call(ann, 'canastas'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ann, 'redThrees'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(ann, 'footPenalty'), false);
  assert.deepEqual(HF.sumFieldForPlayer([mapped], 'Ann', 'redThrees'), {
    total: 0, roundsRecorded: 0, roundsUnknown: 1
  });
  assert.equal(HF.sumFieldForPlayer([mapped], 'Bo', 'cardPoints').total, 100);
  assert.equal(HF.sumFieldForMatch(mapped, 'roundScore').total, 90);
});

test('new matches form two teams and can swap seats between them', () => {
  const roster = ['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay'];
  assert.deepEqual(HF.defaultTeams(roster.slice(0, 4)), [['Ann', 'Bo'], ['Cy', 'Dee']]);
  const trios = HF.defaultTeams(roster);
  assert.deepEqual(trios, [['Ann', 'Bo', 'Cy'], ['Dee', 'Eve', 'Fay']]);
  const swapped = HF.swapPairMember(trios, 0, 1, 'Eve');
  assert.deepEqual(swapped, [['Ann', 'Eve', 'Cy'], ['Dee', 'Bo', 'Fay']]);
  const sides = HF.buildSides(roster, 'teams', swapped);
  assert.deepEqual(HF.scoringKeys(sides), ['Ann, Eve & Cy', 'Dee, Bo & Fay']);
  assert.equal(new Set(sides.flatMap(side => side.members)).size, 6);

  const broken = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams', [['Ann', 'Bo']]);
  assert.deepEqual(HF.scoringKeys(broken), ['Ann & Bo', 'Cy & Dee']);
  assert.deepEqual(
    HF.scoringKeys(HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams', [['Ann', 'Cy'], ['Bo', 'Dee']])),
    ['Ann & Cy', 'Bo & Dee']
  );
});

test('typed canasta points are the round amount and are not added on top of count times 500', () => {
  const example = { canastas: 3, canastaPoints: 900, redThrees: 0, footPenalty: 95, cardPoints: 450 };
  assert.equal(HF.roundScore(example), 1255);
  assert.equal(HF.roundScore({ canastas: 3, canastaPoints: 900, redThrees: 1, footPenalty: 95, cardPoints: 450 }), 1355);
  assert.equal(HF.roundScore({ canastas: 2, canastaPoints: 0, redThrees: 0, footPenalty: 0, cardPoints: 80 }), 80);
  assert.equal(HF.roundScore({ canastas: 2, canastaPoints: '', redThrees: 0, footPenalty: 0, cardPoints: 80 }), 80);
  assert.equal(HF.roundScore({ canastas: 2, redThrees: 1, footPenalty: 0, cardPoints: 80 }), 1180);
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const round = HF.persistTeamRound(1, {
    'Ann & Bo': example,
    'Cy & Dee': { canastas: 2, canastaPoints: 2000, redThrees: 0, footPenalty: 0, cardPoints: 0 }
  }, sides);
  assert.equal(round.scores.Ann, 1255);
  assert.equal(round.scores.Bo, 1255);
  assert.equal(round.handFootParts.Ann.canastas, 3);
  assert.equal(round.handFootParts.Bo.canastaPoints, 900);
  assert.equal(round.handFootParts.Ann.footPenalty, 95);
  assert.equal(round.handFootParts.Bo.cardPoints, 450);
  assert.equal(round.scores.Cy, 2000);
  assert.equal(round.scores.Dee, 2000);
  assert.equal(round.handFootParts.Ann.roundScore, round.scores.Ann);
  const saved = JSON.parse(JSON.stringify(HF.normalizeMatch({
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    totals: { Ann: 1255, Bo: 1255, Cy: 2000, Dee: 2000 },
    rounds: [round]
  })));
  assert.equal(saved.rounds[0].handFootParts.Ann.canastaPoints, 900);
  assert.equal(saved.rounds[0].handFootParts.Bo.canastaPoints, 900);
  assert.equal(saved.rounds[0].scores.Ann, 1255);
  assert.equal(saved.rounds[0].scores.Bo, 1255);
  assert.equal(HF.sumFieldForPlayer([saved], 'Ann', 'canastas').total, 3);
  assert.equal(HF.sumFieldForPlayer([saved], 'Bo', 'canastas').total, 3);
  assert.equal(HF.sumFieldForPlayer([saved], 'Ann', 'cardPoints').total, 450);
  assert.equal(HF.sumFieldForPlayer([saved], 'Ann', 'footPenalty').total, 95);
  assert.equal(HF.sumFieldForMatch(saved, 'canastas').total, 5);
});

test('an older team save stored on the side name is copied onto both players without inventing counts', () => {
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const mapped = HF.normalizeMatch({
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    totals: { 'Ann & Bo': 910, 'Cy & Dee': -30 },
    winners: ['Ann & Bo'],
    rounds: [{
      round: 1,
      scores: { 'Ann & Bo': 910, 'Cy & Dee': -30 },
      handFootParts: {
        'Ann & Bo': { canastas: 1, redThrees: 4, footPenalty: 0, cardPoints: 10 },
        'Cy & Dee': { cardPoints: 20, bonuses: 0, cardsLeft: 50 }
      }
    }]
  });
  assert.equal(mapped.rounds[0].handFootParts.Ann.redThrees, 4);
  assert.equal(mapped.rounds[0].handFootParts.Bo.canastas, 1);
  assert.equal(mapped.rounds[0].scores.Ann, 910);
  assert.equal(mapped.rounds[0].scores.Bo, 910);
  assert.equal(mapped.totals.Ann, 910);
  assert.equal(mapped.totals.Bo, 910);
  assert.deepEqual(mapped.winners, ['Ann', 'Bo']);
  assert.equal(Object.prototype.hasOwnProperty.call(mapped.rounds[0].scores, 'Ann & Bo'), false);
  const cy = mapped.rounds[0].handFootParts.Cy;
  const dee = mapped.rounds[0].handFootParts.Dee;
  assert.equal(cy.legacy, true);
  assert.equal(dee.legacy, true);
  assert.equal(mapped.rounds[0].scores.Cy, -30);
  assert.equal(mapped.rounds[0].scores.Dee, -30);
  assert.equal(Object.prototype.hasOwnProperty.call(cy, 'canastas'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(dee, 'redThrees'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cy, 'footPenalty'), false);
  assert.deepEqual(HF.sumFieldForPlayer([mapped], 'Cy', 'redThrees'), {
    total: 0, roundsRecorded: 0, roundsUnknown: 1
  });
  assert.equal(HF.sumFieldForPlayer([mapped], 'Ann', 'redThrees').total, 4);
  assert.equal(HF.sumFieldForMatch(mapped, 'redThrees').total, 4);
});

test('an older saved round still adds card points and bonuses and subtracts cards left', () => {
  assert.equal(HF.roundScore({ cardPoints: 100, bonuses: 50, cardsLeft: 30 }), 120);
  assert.equal(HF.roundScore({ cardPoints: 20, bonuses: 0, cardsLeft: 50 }), -30);
  assert.equal(HF.roundScore({ cardPoints: 0, bonuses: -100, cardsLeft: 15 }), -115);
  assert.equal(HF.roundScore({ cardPoints: '80', bonuses: '', cardsLeft: '-' }), 80);
  assert.equal(HF.roundScore({ cardPoints: 40, bonuses: 10, cardsLeft: -25 }), 25);
  assert.equal(HF.parsePart(-25, true), 25);
});

// The entry form sends a canasta count, not a separate points box.
// 3 canastas at the documented rate of 500 is 1500. Matt's 900 example
// stays valid only when a save already has canastaPoints. Dropping that
// key, which a re-edit of the four fields does, uses the rate instead.
test('prove-it: auto-total sums the four inputs under the documented rates', () => {
  const entered = { canastas: 3, redThrees: 0, footPenalty: 95, cardPoints: 450 };
  assert.equal(Object.prototype.hasOwnProperty.call(entered, 'canastaPoints'), false);
  assert.equal(HF.roundScore(entered), (3 * 500) + 450 - 95);
  assert.equal(HF.roundScore(entered), 1855);

  assert.equal(HF.roundScore({ canastas: 1, redThrees: 1, cardPoints: 20 }), 620);
  assert.equal(HF.roundScore({ canastas: 1, redThrees: 0, footPenalty: 100, cardPoints: 20 }), 420);
  assert.equal(HF.roundScore({ canastas: 0, redThrees: 0, footPenalty: 0, cardPoints: -40 }), -40);
  assert.equal(HF.roundScore({ canastas: 0, redThrees: 0, footPenalty: -50, cardPoints: 0 }), -50);

  const typed = { canastas: 3, canastaPoints: 900, redThrees: 0, footPenalty: 95, cardPoints: 450 };
  assert.equal(HF.roundScore(typed), 1255);
  assert.notEqual(HF.roundScore(typed), 1255 + (3 * 500));
  assert.equal(HF.roundScore({ canastas: 3, redThrees: 0, footPenalty: 95, cardPoints: 450, canastaEach: 300 }), 1255);

  const mixed = { canastas: 1, redThrees: 0, footPenalty: 0, cardPoints: 10, bonuses: 999, cardsLeft: 999 };
  assert.equal(HF.roundScore(mixed), 510);
});

test('prove-it: each input and the computed round score persist per side', () => {
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const round = HF.persistTeamRound(1, {
    'Ann & Bo': { canastas: 3, redThrees: 2, footPenalty: 95, cardPoints: 450 },
    'Cy & Dee': { canastas: 1, redThrees: 0, footPenalty: 0, cardPoints: -10 }
  }, sides);
  const ann = round.handFootParts.Ann;
  assert.equal(ann.canastas, 3);
  assert.equal(ann.redThrees, 2);
  assert.equal(ann.footPenalty, 95);
  assert.equal(ann.cardPoints, 450);
  assert.equal(ann.canastaPoints, 1500);
  assert.equal(ann.roundScore, 2055);
  assert.equal(HF.roundScore(ann), 2055);
  assert.notEqual(HF.roundScore(ann), 2055 + 1500);
  assert.equal(round.scores.Ann, 2055);
  assert.equal(round.scores.Bo, 2055);
  assert.deepEqual(round.handFootParts.Ann, round.handFootParts.Bo);
  assert.notEqual(round.handFootParts.Ann, round.handFootParts.Bo);
  assert.equal(round.handFootParts.Cy.roundScore, 490);
  assert.equal(round.scores.Cy, 490);
  assert.equal(round.scores.Dee, 490);
  assert.equal(Object.prototype.hasOwnProperty.call(round.scores, 'Ann & Bo'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(round.handFootParts, 'Ann & Bo'), false);

  const saved = JSON.parse(JSON.stringify(HF.normalizeMatch({
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    rounds: [round],
    totals: { Ann: 2055, Bo: 2055, Cy: 490, Dee: 490 }
  })));
  assert.equal(saved.rounds[0].handFootParts.Ann.redThrees, 2);
  assert.equal(saved.rounds[0].handFootParts.Bo.footPenalty, 95);
  assert.equal(saved.rounds[0].handFootParts.Ann.cardPoints, 450);
  assert.equal(saved.rounds[0].scores.Ann, saved.rounds[0].handFootParts.Ann.roundScore);
  assert.equal(HF.sumFieldForPlayer([saved], 'Ann', 'redThrees').total, 2);
  assert.equal(HF.sumFieldForPlayer([saved], 'Bo', 'redThrees').total, 2);
  assert.equal(HF.sumFieldForMatch(saved, 'redThrees').total, 2);
  assert.equal(HF.sumFieldForMatch(saved, 'roundScore').total, 2055 + 490);
  assert.equal(
    HF.sumFieldForPlayer([saved], 'Ann', 'roundScore').total
      + HF.sumFieldForPlayer([saved], 'Bo', 'roundScore').total,
    2055 * 2
  );
});

test('prove-it: the lineup creates two pairs or two trios', () => {
  const four = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  assert.equal(four.length, 2);
  assert.deepEqual(four.map(side => side.members), [['Ann', 'Bo'], ['Cy', 'Dee']]);
  const six = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay'], 'teams');
  assert.equal(six.length, 2);
  assert.deepEqual(six.map(side => side.members), [['Ann', 'Bo', 'Cy'], ['Dee', 'Eve', 'Fay']]);
  assert.equal(six.every(side => side.members.length === 3), true);

  const singles = HF.persistRound(1, {
    Ann: { canastas: 1, redThrees: 0, footPenalty: 0, cardPoints: 0 },
    Bo: { canastas: 0, redThrees: 1, footPenalty: 0, cardPoints: 0 }
  });
  assert.deepEqual(Object.keys(singles.scores).sort(), ['Ann', 'Bo']);
  assert.equal(Object.prototype.hasOwnProperty.call(singles.scores, 'Ann & Bo'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(singles.handFootParts, 'Ann & Bo'), false);
  assert.equal(singles.scores.Ann, 500);
  assert.equal(singles.scores.Bo, 100);
});

test('prove-it: a new Canasta round is Basic, Count, two checkboxes, and Cards left', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /Got the 22/);
  assert.match(html, /Went out/);
  assert.match(html, /Card points before subtracting cards left\./);
  assert.match(html, /Cards left/);
  assert.match(html, /hf-guide-popover/);
  assert.match(html, /Meld minimum/);
  assert.match(html, /type="checkbox"/);
  assert.match(html, /data-check="got22"/);
  assert.match(html, /data-check="wentOut"/);
  assert.doesNotMatch(html, /<input[^>]*hf-round/);
  assert.match(html, /!!merge && !partners/);
});

const NEW_EXAMPLE = {
  cleanCanastas: 2,
  dirtyCanastas: 1,
  redThrees: 2,
  goingOut: 1,
  cardPoints: 450,
  cardsLeft: 95
};

test('clean canastas score 500 each', () => {
  assert.equal(HF.roundScore({ cleanCanastas: 1, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 500);
  assert.equal(HF.roundScore({ cleanCanastas: 2, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 1000);
  assert.equal(HF.roundScore({ cleanCanastas: 2, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0, cleanCanastaEach: 400 }), 800);
});

test('dirty canastas score 300 each', () => {
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 1, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 300);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 2, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 600);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 1, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0, dirtyCanastaEach: 250 }), 250);
});

test('red 3s score 100 each', () => {
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 1, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 100);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 4, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 400);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 4, goingOut: 0, cardPoints: 0, cardsLeft: 0, redThreeEach: 200 }), 800);
});

test('going out adds 100 once', () => {
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 0, goingOut: 1, cardPoints: 0, cardsLeft: 0 }), 100);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 0, goingOut: 2, cardPoints: 0, cardsLeft: 0 }), 100);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 0 }), 0);
  const stored = HF.persistSideParts({ cleanCanastas: 0, dirtyCanastas: 0, goingOut: 2, goingOutPoints: 100, cardPoints: 0, cardsLeft: 0 });
  assert.equal(stored.goingOut, 1);
  assert.equal(stored.goingOutPoints, 100);
  assert.equal(stored.roundScore, 100);
  assert.equal(HF.roundScore(stored), 100);
});

test('melded card points are added and cards left are subtracted once', () => {
  assert.equal(HF.roundScore(NEW_EXAMPLE), 1955);
  assert.equal(HF.roundScore({ cleanCanastas: 1, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: 25, cardsLeft: 0 }), 525);
  assert.equal(HF.roundScore({ cleanCanastas: 1, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: 200, cardsLeft: 40, footPenalty: 100 }), 660);
  const stored = HF.persistSideParts({
    cleanCanastas: 1,
    dirtyCanastas: 0,
    redThrees: 0,
    goingOut: 0,
    cardPoints: 200,
    cardsLeft: 40,
    footPenalty: 100
  });
  assert.equal(stored.cardsLeft, 40);
  assert.equal(Object.prototype.hasOwnProperty.call(stored, 'footPenalty'), false);
  assert.equal(stored.roundScore, 660);
  assert.equal(HF.roundScore({ cleanCanastas: 1, goingOut: 0, cardPoints: 200, footPenalty: 100 }), 600);
});

test('a new round can be negative', () => {
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: -80, cardsLeft: 50 }), -130);
  assert.equal(HF.roundScore({ cleanCanastas: 0, dirtyCanastas: 0, redThrees: 0, goingOut: 1, cardPoints: -200, cardsLeft: 0 }), -100);
  const keys = ['Ann', 'Bo'];
  const totals = HF.totalForSides([
    { scores: { Ann: -130, Bo: 1955 } },
    { scores: { Ann: 20, Bo: -40 } }
  ], keys);
  assert.deepEqual(totals, { Ann: -110, Bo: 1915 });
});

test('editing a previous round replaces the stored fields and drops the old canasta amount', () => {
  const first = HF.persistSideParts({ canastas: 3, canastaPoints: 900, redThrees: 0, footPenalty: 95, cardPoints: 450 });
  assert.equal(first.roundScore, 1255);
  const edited = HF.persistSideParts({
    cleanCanastas: 3,
    dirtyCanastas: 0,
    redThrees: 0,
    goingOut: 0,
    cardPoints: 450,
    cardsLeft: 95
  });
  assert.equal(edited.roundScore, 1855);
  assert.equal(Object.prototype.hasOwnProperty.call(edited, 'canastaPoints'), false);
  assert.equal(HF.persistSideParts(first).roundScore, 1255);
});

test('renaming and merging players keeps one copy of a Hand and Foot round', () => {
  const Scorebook = require('../public/assets/scorebook.js');
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const round = HF.persistTeamRound(1, {
    'Ann & Bo': NEW_EXAMPLE,
    'Cy & Dee': { cleanCanastas: 0, dirtyCanastas: 0, redThrees: 0, goingOut: 0, cardPoints: -40, cardsLeft: 0 }
  }, sides);
  const game = {
    name: 'Hand and Foot',
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    originalRoster: ['Ann', 'Bo', 'Cy', 'Dee'],
    totals: { Ann: 1955, Bo: 1955, Cy: -40, Dee: -40, 'Ann & Bo': 1955 },
    rounds: [round]
  };
  const renamed = HF.renameMember(game.handFoot, 'Ann', 'Annie');
  assert.equal(renamed.config.sides[0].key, 'Annie & Bo');
  assert.deepEqual(renamed.keyMap, { 'Ann & Bo': 'Annie & Bo' });
  Scorebook.applyPlayerNameOnGame(game, 'Ann', 'Annie', false);
  assert.equal(game.rounds[0].handFootParts.Annie.cleanCanastas, 2);
  assert.equal(game.rounds[0].scores.Annie, 1955);
  assert.equal(game.rounds[0].handFootParts.Ann, undefined);
  assert.equal(game.totals.Annie, 1955);

  const singles = {
    totals: { Ann: 100, Bo: 40 },
    rounds: [{
      round: 1,
      scores: { Ann: 100, Bo: 40 },
      handFootParts: {
        Ann: HF.persistSideParts({ cleanCanastas: 0, dirtyCanastas: 0, goingOut: 1, cardPoints: 0, cardsLeft: 0 }),
        Bo: HF.persistSideParts({ cleanCanastas: 0, dirtyCanastas: 0, goingOut: 0, cardPoints: 40, cardsLeft: 0 })
      }
    }]
  };
  const beforeSameMatch = JSON.parse(JSON.stringify(singles));
  Scorebook.applyPlayerNameOnGame(singles, 'Ann', 'Bo', true);
  assert.deepEqual(singles, beforeSameMatch);

  const otherNight = {
    totals: { Ann: 100 },
    rounds: [{
      round: 1,
      scores: { Ann: 100 },
      handFootParts: {
        Ann: HF.persistSideParts({ cleanCanastas: 0, dirtyCanastas: 0, goingOut: 1, cardPoints: 0, cardsLeft: 0 })
      }
    }]
  };
  Scorebook.applyPlayerNameOnGame(otherNight, 'Ann', 'Bo', true);
  assert.equal(otherNight.totals.Bo, 100);
  assert.equal(otherNight.rounds[0].scores.Bo, 100);
  assert.equal(otherNight.rounds[0].handFootParts.Ann, undefined);
  assert.equal(otherNight.rounds[0].handFootParts.Bo.roundScore, 100);
});

test('a JSON backup round-trips a new Hand and Foot round and an older save', () => {
  const Backup = require('../public/assets/backup.js');
  const sides = HF.buildSides(['Ann', 'Bo'], 'singles');
  const fresh = HF.persistRound(1, { Ann: NEW_EXAMPLE, Bo: { cleanCanastas: 0, dirtyCanastas: 0, goingOut: 0, cardPoints: -40, cardsLeft: 10 } });
  const older = {
    round: 2,
    scores: { Ann: -30, Bo: 1255 },
    handFootParts: {
      Ann: { cardPoints: 20, bonuses: 0, cardsLeft: 50, legacy: true, roundScore: -30 },
      Bo: { canastas: 3, canastaPoints: 900, redThrees: 0, footPenalty: 95, cardPoints: 450, canastaEach: 500, redThreeEach: 100, roundScore: 1255 }
    }
  };
  const historyMatch = {
    id: 4801,
    game: 'Hand and Foot',
    handFoot: { format: 'singles', sides },
    totals: { Ann: 1925, Bo: 1205 },
    rounds: [fresh, older]
  };
  const live = {
    name: 'Hand and Foot',
    originalRoster: ['Ann', 'Bo'],
    currentRound: 2,
    handFoot: { format: 'singles', sides },
    totals: { Ann: 1955, Bo: -50 },
    rounds: [fresh]
  };
  const file = Backup.buildBackup({
    history: [historyMatch],
    allPlayers: ['Ann', 'Bo'],
    players: ['Ann', 'Bo'],
    currentGame: live
  });
  const parsed = Backup.parseBackup(JSON.stringify(file));
  const merged = Backup.mergeBackup({ history: [], allPlayers: [], players: [] }, parsed);
  const saved = merged.next.history[0];
  assert.equal(saved.rounds[0].handFootParts.Ann.cleanCanastas, 2);
  assert.equal(saved.rounds[0].handFootParts.Ann.dirtyCanastas, 1);
  assert.equal(saved.rounds[0].handFootParts.Ann.roundScore, 1955);
  assert.equal(saved.rounds[1].handFootParts.Ann.roundScore, -30);
  assert.equal(saved.rounds[1].handFootParts.Ann.legacy, true);
  assert.equal(Object.prototype.hasOwnProperty.call(saved.rounds[1].handFootParts.Ann, 'cleanCanastas'), false);
  assert.equal(saved.rounds[1].handFootParts.Bo.canastaPoints, 900);
  assert.equal(saved.rounds[1].scores.Bo, 1255);
  assert.equal(merged.next.currentGame.rounds[0].scores.Ann, 1955);
  assert.equal(merged.next.currentGame.handFoot.format, 'singles');
  const normalized = HF.normalizeMatch(saved);
  assert.equal(normalized.rounds[0].scores.Ann, 1955);
  assert.equal(normalized.rounds[1].scores.Ann, -30);
  assert.equal(HF.roundScore(normalized.rounds[1].handFootParts.Bo), 1255);
});

test('a new team save copies clean, dirty, going out, and cards left onto both players once', () => {
  const sides = HF.buildSides(['Ann', 'Bo', 'Cy', 'Dee'], 'teams');
  const round = HF.persistTeamRound(1, {
    'Ann & Bo': NEW_EXAMPLE,
    'Cy & Dee': { cleanCanastas: 0, dirtyCanastas: 1, redThrees: 0, goingOut: 0, cardPoints: 0, cardsLeft: 20 }
  }, sides);
  assert.equal(round.handFootParts.Ann.cleanCanastas, 2);
  assert.equal(round.handFootParts.Bo.dirtyCanastas, 1);
  assert.equal(round.handFootParts.Ann.goingOut, 1);
  assert.equal(round.handFootParts.Ann.cardsLeft, 95);
  assert.equal(round.scores.Ann, 1955);
  assert.equal(round.scores.Bo, 1955);
  assert.equal(round.scores.Cy, 280);
  assert.equal(Object.prototype.hasOwnProperty.call(round.scores, 'Ann & Bo'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(round.handFootParts.Ann, 'footPenalty'), false);
  const match = HF.normalizeMatch({
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    rounds: [round],
    totals: { Ann: 1955, Bo: 1955, Cy: 280, Dee: 280 }
  });
  assert.equal(HF.sumFieldForMatch(match, 'cleanCanastas').total, 2);
  assert.equal(HF.sumFieldForMatch(match, 'dirtyCanastas').total, 2);
  assert.equal(HF.sumFieldForPlayer([match], 'Ann', 'roundScore').total, 1955);
  assert.equal(HF.sumFieldForPlayer([match], 'Bo', 'roundScore').total, 1955);
  assert.equal(HF.sumFieldForMatch(match, 'roundScore').total, 1955 + 280);
});

test('house rules live in one CANASTA_RULES object', () => {
  assert.equal(HF.CANASTA_RULES.displayName, 'Canasta');
  assert.equal(HF.CANASTA_RULES.savedGameId, 'Hand and Foot');
  assert.equal(HF.CANASTA_RULES.cleanCanastaEach, 500);
  assert.equal(HF.CANASTA_RULES.dirtyCanastaEach, 300);
  assert.equal(HF.CANASTA_RULES.sevensCanastaEach, 1500);
  assert.equal(HF.CANASTA_RULES.allowAllWildCanasta, false);
  assert.equal(HF.CANASTA_RULES.redThreeEachLow, 100);
  assert.equal(HF.CANASTA_RULES.redThreeEachHigh, 200);
  assert.equal(HF.CANASTA_RULES.redThreeHighAt, 4);
  assert.equal(HF.CANASTA_RULES.goingOutBonus, 100);
  assert.equal(HF.CANASTA_RULES.redThreeLeftInFoot, 'manual');
  assert.deepEqual(HF.CANASTA_RULES.cardValues, {
    joker: 50,
    two: 20,
    ace: 20,
    faceAndTen: 10,
    nineAndBelow: 5
  });
  assert.equal(HF.CANASTA_RULES.rounds, 4);
  assert.deepEqual(HF.CANASTA_RULES.melds, [50, 90, 120, 150]);
});

test('a sevens canasta is 1500 instead of the clean 500, not on top', () => {
  assert.equal(HF.roundScore({
    cleanCanastas: 0,
    dirtyCanastas: 0,
    sevensCanastas: 1,
    redThrees: 0,
    goingOut: 0,
    cardPoints: 0,
    cardsLeft: 0
  }), 1500);
  assert.equal(HF.roundScore({
    cleanCanastas: 1,
    dirtyCanastas: 0,
    sevensCanastas: 1,
    redThrees: 0,
    goingOut: 0,
    cardPoints: 0,
    cardsLeft: 0
  }), 2000);
  assert.notEqual(HF.roundScore({
    cleanCanastas: 0,
    dirtyCanastas: 0,
    sevensCanastas: 1,
    redThrees: 0,
    goingOut: 0,
    cardPoints: 0,
    cardsLeft: 0
  }), 2000);
});

test('red 3s pay 100 each through 3 and 200 each from 4 on', () => {
  assert.equal(HF.redThreesScore(3, HF.CANASTA_RULES), 300);
  assert.equal(HF.redThreesScore(4, HF.CANASTA_RULES), 800);
  assert.equal(HF.redThreesScore(5, HF.CANASTA_RULES), 1000);
  assert.equal(HF.roundScore({
    cleanCanastas: 0,
    dirtyCanastas: 0,
    sevensCanastas: 0,
    redThrees: 3,
    goingOut: 0,
    cardPoints: 0,
    cardsLeft: 0
  }), 300);
  assert.equal(HF.roundScore({
    cleanCanastas: 0,
    dirtyCanastas: 0,
    sevensCanastas: 0,
    redThrees: 4,
    goingOut: 0,
    cardPoints: 0,
    cardsLeft: 0
  }), 800);
  assert.equal(HF.roundScore({
    cleanCanastas: 0,
    dirtyCanastas: 0,
    sevensCanastas: 0,
    redThrees: 5,
    goingOut: 0,
    cardPoints: 0,
    cardsLeft: 0
  }), 1000);
});

test('going out adds 100 once and card values stay in config', () => {
  assert.equal(HF.roundScore({
    cleanCanastas: 0,
    dirtyCanastas: 0,
    sevensCanastas: 0,
    redThrees: 0,
    goingOut: 1,
    cardPoints: 0,
    cardsLeft: 0
  }), 100);
  assert.equal(HF.CANASTA_RULES.cardValues.joker, 50);
  assert.equal(HF.CANASTA_RULES.cardValues.two, 20);
  assert.equal(HF.CANASTA_RULES.cardValues.ace, 20);
  assert.equal(HF.CANASTA_RULES.cardValues.faceAndTen, 10);
  assert.equal(HF.CANASTA_RULES.cardValues.nineAndBelow, 5);
});

test('basic count rounds add the five fields and keep old totals frozen', () => {
  assert.deepEqual(HF.CANASTA_RULES.melds, [50, 90, 120, 150]);
  assert.equal(HF.meldForRound(1), 50);
  assert.equal(HF.meldForRound(2), 90);
  assert.equal(HF.meldForRound(3), 120);
  assert.equal(HF.meldForRound(4), 150);
  const scored = HF.roundScore({basic: 1600, count: -40, got22: true, wentOut: true, cardsLeft: 95});
  assert.equal(scored, 1600 + -40 + 100 + 100 - 0);
  assert.equal(HF.roundScore({basic: 300, count: 0, got22: false, wentOut: false, cardsLeft: 20}), 280);
  assert.equal(HF.acceptCardsLeft(-8).ok, false);
  assert.equal(HF.acceptCardsLeft('-3').ok, false);
  assert.equal(HF.roundScore({basic: 10, count: 0, cardsLeft: -4}), 10);
  const settled = HF.settleBasicRound({
    'Ann & Bo': {basic: 10, count: 0, got22: false, wentOut: true, cardsLeft: 4},
    'Cy & Dee': {basic: 20, count: 0, got22: true, wentOut: true, cardsLeft: 12}
  });
  assert.equal(settled['Ann & Bo'].wentOut, true);
  assert.equal(settled['Ann & Bo'].cardsLeft, 4);
  assert.equal(settled['Cy & Dee'].wentOut, false);
  assert.equal(settled['Cy & Dee'].cardsLeft, 12);
  const settledSingles = HF.settleBasicRound({
    Ann: {basic: 10, count: 0, got22: false, wentOut: true, cardsLeft: 4},
    Bo: {basic: 20, count: 0, got22: true, wentOut: true, cardsLeft: 12}
  });
  assert.equal(settledSingles.Ann.wentOut, true);
  assert.equal(settledSingles.Ann.cardsLeft, 0);
  assert.equal(settledSingles.Bo.wentOut, false);
  assert.equal(settledSingles.Bo.cardsLeft, 12);
  const sides = [
    {key: 'Ann & Bo', members: ['Ann', 'Bo']},
    {key: 'Cy & Dee', members: ['Cy', 'Dee']}
  ];
  const round = HF.persistTeamRound(1, settled, sides);
  assert.equal(round.scores.Ann, round.scores.Bo);
  assert.equal(round.scores.Ann, 106);
  assert.equal(round.scores.Cy, 108);
  assert.equal(round.handFootParts.Ann.basic, 10);
  assert.equal(round.handFootParts.Bo.got22, false);
  assert.equal(round.handFootParts.Cy.got22, true);
  assert.equal(round.scores['Ann & Bo'], undefined);
  const legacy = HF.persistSideParts({
    cleanCanastas: 2,
    dirtyCanastas: 1,
    sevensCanastas: 0,
    redThrees: 2,
    goingOut: 1,
    cardPoints: 450,
    cardsLeft: 95
  });
  assert.equal(legacy.roundScore, 1955);
  assert.equal(legacy.basic, undefined);
  const frozen = HF.normalizeSideParts(legacy, 1955);
  assert.equal(frozen.roundScore, 1955);
  assert.equal(frozen.basic, undefined);
  const history = [{
    game: 'Hand and Foot',
    outcome: 'ended_early',
    completed: true,
    totals: {Ann: 210, Bo: 210, Cy: 120, Dee: 120},
    originalRoster: ['Ann', 'Bo', 'Cy', 'Dee'],
    rounds: [round, {
      round: 2,
      scores: {Ann: 100, Bo: 100},
      handFootParts: {
        Ann: {cleanCanastas: 0, dirtyCanastas: 0, goingOut: 1, cardPoints: 0, cardsLeft: 0, roundScore: 100},
        Bo: {cleanCanastas: 0, dirtyCanastas: 0, goingOut: 1, cardPoints: 0, cardsLeft: 0, roundScore: 100}
      }
    }]
  }];
  assert.equal(HF.playerEventTotals(history, 'Ann').got22, 0);
  assert.equal(HF.playerEventTotals(history, 'Bo').wentOut, 2);
  assert.equal(HF.playerEventTotals(history, 'Cy').got22, 1);
  assert.equal(HF.playerEventTotals(history, 'Cy').cardsLeft, 12);
  assert.equal(HF.playerEventTotals(history, 'Dee').cardsLeft, 12);
  const leaders = HF.eventLeaders(history);
  assert.equal(leaders.got22.value, 1);
  assert.equal(leaders.wentOut.value, 2);
});

test('an edited round total clears a breakdown that would no longer add up', () => {
  const cleared = HF.clearedBreakdownParts(640);
  assert.equal(cleared.roundScore, 640);
  assert.equal(cleared.breakdownCleared, true);
  assert.equal(cleared.cleanCanastas, undefined);
  assert.equal(cleared.cardsLeft, undefined);
  assert.equal(cleared.got22, undefined);
});

test('six-player Canasta uses two trios, swaps seat 3, and credits all three teammates', () => {
  const Scorebook = require('../public/assets/scorebook.js');
  const Records = require('../public/assets/records-logic.js');
  const roster = ['Ann', 'Bo', 'Cy', 'Dee', 'Eve', 'Fay'];

  const teams = [['Ann', 'Bo', 'Cy'], ['Dee', 'Eve', 'Fay']];
  const legacyPairs = [['Ann', 'Bo'], ['Cy', 'Dee'], ['Eve', 'Fay']];
  assert.equal(HF.teamsCover(roster, teams), true);
  assert.equal(HF.teamsCover(roster, legacyPairs), false);
  assert.equal(HF.teamsCover(roster, [['Ann', 'Bo', 'Cy', 'Dee'], ['Eve', 'Fay']]), false);

  const trios = HF.buildSides(roster, 'teams', legacyPairs);
  assert.deepEqual(trios.map(side => side.key), ['Ann, Bo & Cy', 'Dee, Eve & Fay']);
  assert.deepEqual(trios.map(side => side.members), teams);

  // Swapping seat index 2 (third player on Team 1) with a player on Team 2 works cleanly.
  const swapped = HF.swapPairMember([['Ann', 'Bo', 'Cy'], ['Dee', 'Eve', 'Fay']], 0, 2, 'Fay');
  assert.deepEqual(swapped, [['Ann', 'Bo', 'Fay'], ['Dee', 'Eve', 'Cy']]);
  const swappedSides = HF.buildSides(roster, 'teams', swapped);
  assert.deepEqual(swappedSides.map(side => side.key), ['Ann, Bo & Fay', 'Dee, Eve & Cy']);

  // Scoring fans out to all 3 teammates and never stores the composite team label as a player key.
  const round1 = HF.persistTeamRound(1, {
    'Ann, Bo & Fay': { basic: 1500, count: 450, got22: true, wentOut: true, cardsLeft: 0 },
    'Dee, Eve & Cy': { basic: 300, count: 120, got22: false, wentOut: false, cardsLeft: 20 }
  }, swappedSides);
  assert.equal(round1.scores.Ann, 2150);
  assert.equal(round1.scores.Bo, 2150);
  assert.equal(round1.scores.Fay, 2150);
  assert.equal(round1.scores.Dee, 400);
  assert.equal(round1.scores.Eve, 400);
  assert.equal(round1.scores.Cy, 400);
  assert.equal(round1.scores['Ann, Bo & Fay'], undefined);

  const match = {
    id: 'hf-trios-1',
    game: 'Hand and Foot',
    name: 'Hand and Foot',
    date: '2026-11-24T20:00:00.000Z',
    completed: true,
    outcome: 'completed',
    originalRoster: roster,
    handFoot: { format: 'teams', sides: swappedSides },
    rounds: [round1, round1, round1, round1],
    totals: { Ann: 8600, Bo: 8600, Fay: 8600, Dee: 1600, Eve: 1600, Cy: 1600 },
    winners: ['Ann', 'Bo', 'Fay']
  };

  assert.deepEqual(HF.recordedKeys(swappedSides).sort(), roster.slice().sort());
  assert.deepEqual(
    Scorebook.canastaTeamPlaces(match, ['Ann', 'Bo', 'Fay', 'Dee', 'Eve', 'Cy']).places,
    { 'Ann, Bo & Fay': 1, 'Dee, Eve & Cy': 2, Ann: 1, Bo: 1, Fay: 1, Dee: 2, Eve: 2, Cy: 2 }
  );
  // Even if stored winners only had one teammate, withCanastaPartners credits all 3 teammates.
  assert.deepEqual(
    Records.eligibleWinners({ ...match, winners: ['Ann'] }).sort(),
    ['Ann', 'Bo', 'Fay']
  );
  // Event totals and rename propagate across all 3 teammates.
  assert.equal(HF.playerEventTotals([match], 'Fay').wentOut, 4);
  assert.equal(HF.playerEventTotals([match], 'Fay').got22, 4);
  const renamed = HF.renameMember(match.handFoot, 'Fay', 'Faith').config.sides;
  assert.deepEqual(renamed[0].members, ['Ann', 'Bo', 'Faith']);
  assert.equal(renamed[0].key, 'Ann, Bo & Faith');
});

test('per-player got22Players multiplies by 100, credits only those teammates, and stays backward compatible with legacy got22 boolean', () => {
  const sides = HF.buildSides(['Nora', 'Theo', 'Ruby', 'Priya', 'Felix', 'June'], 'teams');
  assert.equal(HF.roundScore({ basic: 500, count: 100, got22Players: [], wentOut: false, cardsLeft: 20 }), 580);
  assert.equal(HF.roundScore({ basic: 500, count: 100, got22Players: ['Nora'], wentOut: false, cardsLeft: 20 }), 680);
  assert.equal(HF.roundScore({ basic: 500, count: 100, got22Players: ['Nora', 'Ruby'], wentOut: false, cardsLeft: 20 }), 780);
  assert.equal(HF.roundScore({ basic: 500, count: 100, got22Players: ['Nora', 'Theo', 'Ruby'], wentOut: true, cardsLeft: 0 }), 1000);
  // Legacy boolean without got22Players still adds +100.
  assert.equal(HF.roundScore({ basic: 500, count: 100, got22: true, wentOut: false, cardsLeft: 20 }), 680);

  const settled = HF.settleBasicRound({
    [sides[0].key]: { basic: 500, count: 100, got22Players: ['Nora', 'Ruby'], wentOut: true, cardsLeft: 30 },
    [sides[1].key]: { basic: 300, count: 50, got22Players: [], wentOut: false, cardsLeft: 20 }
  });
  const round = HF.persistTeamRound(1, settled, sides);
  assert.equal(round.scores.Nora, 870);
  assert.equal(round.scores.Theo, 870);
  assert.equal(round.scores.Ruby, 870);
  assert.equal(round.handFootParts.Nora.got22, true);
  assert.deepEqual(round.handFootParts.Nora.got22Players, ['Nora', 'Ruby']);
  assert.equal(round.handFootParts.Priya.got22, false);
  assert.deepEqual(round.handFootParts.Priya.got22Players, []);

  const match = {
    game: 'Hand and Foot',
    handFoot: { format: 'teams', sides },
    originalRoster: ['Nora', 'Theo', 'Ruby', 'Priya', 'Felix', 'June'],
    rounds: [round],
    totals: { Nora: 900, Theo: 900, Ruby: 900, Priya: 330, Felix: 330, June: 330 }
  };
  assert.equal(HF.playerEventTotals([match], 'Nora').got22, 1);
  assert.equal(HF.playerEventTotals([match], 'Ruby').got22, 1);
  assert.equal(HF.playerEventTotals([match], 'Theo').got22, 0);
  assert.equal(HF.playerEventTotals([match], 'Priya').got22, 0);
});

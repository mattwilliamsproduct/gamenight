(function (root) {
  'use strict';

  const SUPPORTED_GAMES = Object.freeze(['818', 'Wizard', 'Five Crowns', 'Flip 7 Vengeance']);
  // User-facing feature name. Swap this object to rename the wheel. Do not scatter the name.
  const BACK_PORCH_WHEEL = Object.freeze({
    name: 'Back Porch Wheel',
    ready: 'Spin ready',
    used: 'Spin used'
  });
  const EIGHT18_ROUND_TRICKS = Object.freeze([8, 7, 6, 5, 4, 3, 2, 1, 2, 3, 4, 5, 6, 7, 8]);
  const RECOVERY_LOAD_THRESHOLD = 0.4;
  const EIGHT18_BID_BONUS = 10;
  const FLIP7_STRONG_ROUNDS = 2.5;
  const VOLATILITY_MIN_ROUNDS = 3;
  const VOLATILITY_WINDOW = 4;
  const FACTOR_MIN = 0.5;
  const FACTOR_MAX = 1.5;

  const GAME_CONFIG = {
    '818': {
      winLow: false,
      maxRounds: 15,
      increment: 1,
      rescueMin: 8,
      rescueMax: 20,
      minScoringRounds: 4,
      fallback: 22,
      // Made bids are +10. Two made bids (+20) is a real lift. Closing all the way
      // to 1st-minus-1 is too much — they still have to play their way in.
      recoveryLoad: 0.55
    },
    Wizard: {
      winLow: false,
      increment: 5,
      rescueMin: 25,
      rescueMax: 60,
      minScoringRounds: null,
      fallback: 40,
      // A made round can be 50–90, so 20–50 down is still ordinary.
      recoveryLoad: 0.4
    },
    'Five Crowns': {
      winLow: true,
      maxRounds: 11,
      increment: 5,
      rescueMin: 10,
      rescueMax: 75,
      minScoringRounds: 4,
      fallback: 24,
      recoveryLoad: 0.4
    },
    'Flip 7 Vengeance': {
      winLow: false,
      maxRounds: 999,
      increment: 5,
      rescueMin: 15,
      rescueMax: 40,
      minScoringRounds: 4,
      fallback: 22,
      recoveryLoad: null
    }
  };

  const COLORS = {
    badStrong: '#b85a4c',
    badSoft: '#d07a68',
    goodStrong: '#0a5c54',
    goodMid: '#0e7468',
    goodSoft: '#1a8a7a',
    zero: '#8a8278'
  };

  // One tunable wheel. Odds stay here. Amounts are derived from each game's increment
  // and then clamped by max helpful / max setback. Do not change eligibility here.
  // Previous known-good draw, kept for comparison. 40 pockets were 18/12/2/5/3
  // (32 help, 5 no-change, 3 setback). Setback was 8% of the draw and 3 of 40 slices.
  const PREVIOUS_OUTCOME_TABLE = Object.freeze({
    smallHelp: 0.45,
    mediumHelp: 0.30,
    bigHelp: 0.05,
    noChange: 0.12,
    smallSetback: 0.08
  });
  const PREVIOUS_POCKET_COUNTS = Object.freeze({
    pockets: 40,
    smallHelp: 18,
    mediumHelp: 12,
    bigHelp: 2,
    noChange: 5,
    smallSetback: 3
  });
  // Live draw. 3 modestly good pockets shifted to modest setbacks (40 pockets: 15/12/2/3/8).
  // Total help is 29/40 (72.5%), no-change 3/40 (7.5%), and setback 8/40 (20% — 1 in 5 spins).
  const OUTCOME_TABLE = Object.freeze({
    smallHelp: 0.375,
    mediumHelp: 0.30,
    bigHelp: 0.05,
    noChange: 0.075,
    smallSetback: 0.20
  });

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function isScoringRound(round) {
    return !!(round && !round.hailMaryBonus);
  }

  function scoringRounds(game) {
    return (game?.rounds || []).filter(isScoringRound);
  }

  function median(values) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function getMaxRounds(game, activePlayers) {
    if (Number.isFinite(game?.maxRounds) && game.maxRounds > 0) return game.maxRounds;
    const name = game?.name;
    if (name === 'Wizard') {
      const roster = (game?.originalRoster || []).filter(Boolean);
      const n = Math.max(roster.length || (activePlayers || []).length, 1);
      return Math.floor(60 / n);
    }
    return GAME_CONFIG[name]?.maxRounds || 0;
  }

  function ruleUnitForRound(gameName, roundNumber) {
    if (gameName === '818') return 10 + (EIGHT18_ROUND_TRICKS[roundNumber - 1] || 0);
    if (gameName === 'Wizard') return 20 + (10 * roundNumber);
    if (gameName === 'Five Crowns') return 4 * (roundNumber + 2);
    if (gameName === 'Flip 7 Vengeance') return 22;
    return 0;
  }

  function roundSpread(round, activePlayers) {
    const scores = activePlayers
      .map(player => Number(round?.scores?.[player]))
      .filter(score => Number.isFinite(score));
    if (scores.length < 2) return 0;
    return Math.max(...scores) - Math.min(...scores);
  }

  function volatilityFactor(game, activePlayers) {
    const completed = scoringRounds(game);
    if (completed.length < VOLATILITY_MIN_ROUNDS) return 1;
    const recent = completed.slice(-VOLATILITY_WINDOW);
    const recentMedian = median(recent.map(round => roundSpread(round, activePlayers)));
    const lastRoundNumber = completed[completed.length - 1]?.round || completed.length;
    const baseline = ruleUnitForRound(game.name, lastRoundNumber);
    if (!baseline) return 1;
    return clamp(recentMedian / baseline, FACTOR_MIN, FACTOR_MAX);
  }

  function unitForRound(game, activePlayers, roundNumber, factor) {
    return ruleUnitForRound(game.name, roundNumber) * factor;
  }

  // How far you can realistically gain on the pack in one round of ordinary play.
  // 818 trick points are shared; the swing that actually separates people is making
  // the bid. Wizard/Five Crowns keep their full round units because those games really
  // do move by that much.
  function catchUpUnitForRound(game, activePlayers, roundNumber, factor) {
    if (game.name === '818') {
      const tricks = EIGHT18_ROUND_TRICKS[roundNumber - 1] || 0;
      const extra = Math.max(0, Math.round(tricks / Math.max(activePlayers.length, 2)) - 1);
      return (EIGHT18_BID_BONUS + extra) * factor;
    }
    return unitForRound(game, activePlayers, roundNumber, factor);
  }

  function remainingRoundNumbers(completedCount, maxRounds) {
    const rounds = [];
    for (let round = completedCount + 1; round <= maxRounds; round++) rounds.push(round);
    return rounds;
  }

  function floorToIncrement(value, increment) {
    if (increment <= 0) return Math.floor(value);
    return Math.floor(value / increment) * increment;
  }

  function sortPlayers(players, totals, winLow) {
    return [...players].sort((a, b) => {
      const av = Number(totals[a]) || 0;
      const bv = Number(totals[b]) || 0;
      if (av !== bv) return winLow ? av - bv : bv - av;
      return String(a).localeCompare(String(b));
    });
  }

  function rankWithScore(player, newScore, players, totals, winLow) {
    const hypothetical = Object.assign({}, totals, { [player]: newScore });
    return sortPlayers(players, hypothetical, winLow).indexOf(player) + 1;
  }

  function packGapFor(playerScore, packScore, winLow) {
    return winLow ? playerScore - packScore : packScore - playerScore;
  }

  function helpfulSign(winLow) {
    return winLow ? -1 : 1;
  }

  function formatSignedPoints(adjustment) {
    if (!adjustment) return '0';
    return `${adjustment > 0 ? '+' : '−'}${Math.abs(adjustment)}`;
  }

  function formatPointLabel(adjustment) {
    if (!adjustment) return '0 pts';
    return `${formatSignedPoints(adjustment)} pts`;
  }

  function formatWheelLabel(adjustment, kind) {
    const signed = formatSignedPoints(adjustment);
    if (kind === 'zero' || !adjustment) return `${signed} · No change`;
    if (kind === 'bad') return `${signed} · Setback`;
    return `${signed} · Help`;
  }

  function ordinal(value) {
    const num = Number(value) || 0;
    const mod100 = num % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
    switch (num % 10) {
      case 1: return `${num}st`;
      case 2: return `${num}nd`;
      case 3: return `${num}rd`;
      default: return `${num}th`;
    }
  }

  function displayGameName(name) {
    if (name === 'Flip 7 Vengeance') return 'Flip 7';
    return name || 'this game';
  }

  function roundNoun(gameName, count) {
    if (gameName === 'Five Crowns') return count === 1 ? 'hand' : 'hands';
    return count === 1 ? 'round' : 'rounds';
  }

  function joinEnglish(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0];
    if (items.length === 2) return `${items[0]} and ${items[1]}`;
    return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
  }

  function resolveBindingLimit(offer) {
    const desired = Math.max(Number(offer.oneStrongRound) || 0, Number(offer.rescueNeeded) || 0);
    const maxSafe = Number(offer.maxSafeAdjustment) || 0;
    const rankCap = Number(offer.rankCap);
    const gameCap = Number(offer.gameSafetyCap);
    if (Number.isFinite(rankCap) && maxSafe === rankCap && rankCap < desired && rankCap < gameCap) return 'rank';
    if (Number.isFinite(gameCap) && maxSafe === gameCap && gameCap < desired) return 'game-cap';
    if ((Number(offer.rescueNeeded) || 0) > (Number(offer.oneStrongRound) || 0)) return 'rescue';
    return 'one-round';
  }

  function explainLifePreserverOffer(offer) {
    if (!offer || !offer.eligible) {
      return { summary: '', wheelLine: '', bullets: [], bindingLimit: null };
    }
    const player = String(offer.player || 'This player');
    const gameName = displayGameName(offer.gameName);
    const leaderGap = Math.round(Number(offer.leaderGap) || 0);
    const winLow = !!offer.winLow;
    const sign = helpfulSign(winLow);
    const maxSafe = Number(offer.maxSafeAdjustment) || 0;
    const bestShort = formatSignedPoints(sign * maxSafe);
    const setbackShort = formatSignedPoints((-sign) * (Number(offer.maxSetback) || 0));
    const remaining = offer.remainingRounds;
    const binding = offer.bindingLimit || resolveBindingLimit(offer);
    const place = (Number.isFinite(offer.rank) && Number.isFinite(offer.playerCount))
      ? `${ordinal(offer.rank)} of ${offer.playerCount}`
      : '';
    const leaderBit = offer.leaderPlayer
      ? `${leaderGap} points behind 1st (${offer.leaderPlayer})`
      : `${leaderGap} points behind 1st`;
    const summary = place
      ? `${player} is ${place}, ${leaderBit}.`
      : `${player} is ${leaderBit}.`;
    const adjustments = (offer.slices || []).map(slice => Number(slice.adjustment) || 0);
    const bestAdj = sign * maxSafe;
    const worstShown = adjustments.length
      ? (sign > 0 ? Math.min(...adjustments) : Math.max(...adjustments))
      : (-sign) * (Number(offer.maxSetback) || 0);
    const playerScore = Number.isFinite(offer.playerScore) ? offer.playerScore : null;
    const gameLine = winLow
      ? `${gameName}: lower scores win. Helpful spins subtract points.`
      : `${gameName}: higher scores win. Helpful spins add points.`;
    const pointWord = (n) => (Math.abs(Number(n) || 0) === 1 ? 'point' : 'points');
    const rangeLine = `Best help: ${formatSignedPoints(bestAdj)} ${pointWord(bestAdj)} · Largest setback: ${formatSignedPoints(worstShown)} ${pointWord(worstShown)}`;
    const standingBit = playerScore == null
      ? `${leaderGap} behind 1st`
      : `total ${playerScore} · ${leaderGap} behind 1st`;
    const wheelLine = `${player} ${standingBit}. ${rangeLine}`;
    let bestPlaceLine = '';
    if (Number.isFinite(offer.bestPlaceAfter) && Number.isFinite(offer.rank)) {
      if (offer.bestPlaceAfter !== offer.rank) {
        bestPlaceLine = `Best outcome would move you to ${ordinal(offer.bestPlaceAfter)}`;
      }
    }
    const bullets = [];

    bullets.push(`${gameLine} ${rangeLine}`);

    if (offer.gameName === 'Flip 7 Vengeance') {
      bullets.push(`Flip 7 plays to 200, so the wheel is sized off a couple of strong hands and this ${leaderGap}-point hole behind 1st.`);
    } else if (Number.isFinite(remaining) && remaining > 0) {
      bullets.push(`There ${remaining === 1 ? 'is' : 'are'} ${remaining} ${roundNoun(offer.gameName, remaining)} left, and ordinary play is unlikely to catch 1st from ${leaderGap} back.`);
    } else {
      bullets.push(`Ordinary play is unlikely to catch 1st from ${leaderGap} back.`);
    }

    if (binding === 'rank') {
      bullets.push(`Best is ${bestShort} because that is as far as ${player} can go without matching 1st. The spin always stays at least one step behind the lead.`);
    } else if (binding === 'game-cap') {
      bullets.push(`Best is ${bestShort}. ${gameName} will not give more than that in one spin. Cannot tie or pass the leader.`);
    } else if (binding === 'rescue') {
      bullets.push(`Best is ${bestShort}. That is enough to get back in the hunt after counting on a strong stretch of ordinary play, without matching 1st.`);
    } else {
      bullets.push(`Best is ${bestShort}. That is about one strong remaining ${roundNoun(offer.gameName, 1)} in ${gameName}. It cannot match or pass 1st.`);
    }

    const lesser = [...new Set((offer.slices || [])
      .filter(slice => (Number(slice.adjustment) || 0) * sign > 0)
      .map(slice => Math.abs(slice.adjustment))
    )]
      .sort((a, b) => a - b)
      .filter(magnitude => magnitude !== maxSafe)
      .map(magnitude => formatSignedPoints(sign * magnitude));
    if (lesser.length) {
      bullets.push(`Most helpful slices are small (${joinEnglish(lesser.slice(0, 2))}); a few are larger shares of the same best.`);
    }
    const setbacks = [...new Set((offer.slices || [])
      .filter(slice => (Number(slice.adjustment) || 0) * sign < 0)
      .map(slice => Math.abs(slice.adjustment))
    )]
      .sort((a, b) => a - b)
      .map(magnitude => formatSignedPoints((-sign) * magnitude));
    if (setbacks.length === 1) {
      bullets.push(`The red slice is a modest setback of ${setbacks[0]}.`);
    } else if (setbacks.length > 1) {
      bullets.push(`The red slices are modest setbacks of ${joinEnglish(setbacks)}.`);
    } else if (offer.maxSetback) {
      bullets.push(`The red slice is a modest setback of ${setbackShort}.`);
    }

    return { summary, wheelLine, gameLine, rangeLine, bestPlaceLine, bullets, bindingLimit: binding };
  }

  function minScoringRoundsFor(game, players) {
    const cfg = GAME_CONFIG[game?.name];
    if (!cfg) return null;
    if (game.name === 'Wizard') {
      return Math.max(3, Math.ceil(0.25 * getMaxRounds(game, players || [])));
    }
    return cfg.minScoringRounds;
  }

  function formatOutcomePercent(weight) {
    const pct = Math.round((Number(weight) || 0) * 1000) / 10;
    return `${pct}%`;
  }

  function explainLifePreserverRules(gameName) {
    const display = displayGameName(gameName);
    if (!SUPPORTED_GAMES.includes(gameName)) {
      return {
        supported: false,
        gameName: display,
        lead: `${display} does not use the ${BACK_PORCH_WHEEL.name}.`,
        how: ['Keep playing this one without a comeback spin.'],
        wheel: []
      };
    }
    const cfg = GAME_CONFIG[gameName];
    const unit = roundNoun(gameName, 2);
    const helpPct = formatOutcomePercent(
      (OUTCOME_TABLE.smallHelp || 0) + (OUTCOME_TABLE.mediumHelp || 0) + (OUTCOME_TABLE.bigHelp || 0)
    );
    const zeroPct = formatOutcomePercent(OUTCOME_TABLE.noChange || 0);
    const setbackPct = formatOutcomePercent(OUTCOME_TABLE.smallSetback || 0);

    let gate = `Table gate: 4+ players and 4+ ${unit} scored.`;
    let gap = 'Way behind 1st: Far enough back that normal play won’t catch up (2nd can qualify if 1st is running away).';

    if (gameName === '818') {
      gate = 'Table gate: 4+ players and 4+ rounds scored.';
      gap = 'Way behind 1st: Far enough back that a couple of made bids won’t close it (2nd can qualify if 1st is running away).';
    } else if (gameName === 'Wizard') {
      gate = 'Table gate: 4+ players and about a quarter of the rounds scored.';
      gap = 'Way behind 1st: Deeper than a big 50–90 pt Wizard swing (2nd can qualify if 1st is running away).';
    } else if (gameName === 'Five Crowns') {
      gate = 'Table gate: 4+ players and 4+ hands scored.';
      gap = 'Way behind 1st: Far enough back that a couple of good hands won’t catch up (2nd can qualify if 1st is running away).';
    } else if (gameName === 'Flip 7 Vengeance') {
      gate = 'Table gate: 4+ players and 4+ rounds scored.';
      gap = 'Way behind 1st: About 2.5 strong banks behind 1st (2nd can qualify if 1st is running away).';
    }

    const how = [
      gate,
      gap,
      'One per match: Once unlocked, it stays available through the current scoring round.'
    ];
    const wheel = [
      cfg && cfg.winLow
        ? 'Low score wins: Good spins subtract points.'
        : 'High score wins: Good spins add points.',
      `Weighted odds: Slices look even, but ${helpPct} help, ${zeroPct} do nothing, and ${setbackPct} hurt slightly.`,
      'No cheap wins: Cannot tie or pass the leader.'
    ];
    return {
      supported: true,
      gameName: display,
      lead: 'A one-time comeback spin when you’re truly out of the hunt. Can never tie or pass 1st.',
      how,
      wheel
    };
  }

  function statusLabelForReason(reason) {
    if (reason === 'used') return 'already used';
    if (reason === 'retired') return 'headed back to shore';
    if (reason === 'too-early') return 'too early';
    if (reason === 'leading') return 'already in 1st';
    if (reason === 'not-bottom-half') return 'still close enough to catch 1st';
    if (reason === 'leader-gap' || reason === 'pack-gap') return 'behind, but still close enough to catch 1st';
    if (reason === 'recovery-load') return 'behind, but enough rounds left to catch 1st';
    if (reason === 'too-few-players') return 'need 4 players';
    if (reason === 'game-over') return 'game over';
    if (reason === 'no-legal-help') return 'no safe rescue right now';
    return 'not yet';
  }

  function summarizeLifePreserverTable(game, activePlayers, options) {
    const rules = explainLifePreserverRules(game?.name);
    if (!game || !rules.supported) {
      return { rules, live: null };
    }
    const opts = options || {};
    const players = (activePlayers || []).filter(name => name && !(game.retired || []).includes(name));
    const cfg = GAME_CONFIG[game.name];
    const completed = scoringRounds(game).length;
    const maxRounds = getMaxRounds(game, players);
    const minRounds = minScoringRoundsFor(game, players);
    const unit = roundNoun(game.name, minRounds || 2);
    const totals = {};
    players.forEach(name => { totals[name] = Number(game.totals?.[name]) || 0; });
    const sorted = sortPlayers(players, totals, cfg.winLow);
    const leaderPlayer = sorted[0] || null;
    const leaderScore = leaderPlayer != null ? totals[leaderPlayer] : 0;
    const packRank = Math.max(1, Math.ceil(players.length / 2));
    const packPlayer = sorted[packRank - 1] || null;
    const packScore = packPlayer != null ? totals[packPlayer] : 0;
    const factor = volatilityFactor(game, players);
    const remaining = remainingRoundNumbers(completed, maxRounds);
    let upcomingOpportunity = 0;
    let totalRemainingOpportunity = 0;
    if (game.name === 'Flip 7 Vengeance') {
      const comebackUnit = clamp(22 * factor, 10, 40);
      upcomingOpportunity = comebackUnit;
      totalRemainingOpportunity = comebackUnit * FLIP7_STRONG_ROUNDS;
    } else if (remaining[0]) {
      upcomingOpportunity = catchUpUnitForRound(game, players, remaining[0], factor);
      totalRemainingOpportunity = remaining.reduce((sum, roundNumber) => (
        sum + catchUpUnitForRound(game, players, roundNumber, factor)
      ), 0);
    }
    const recoveryThreshold = Number.isFinite(cfg.recoveryLoad) ? cfg.recoveryLoad : RECOVERY_LOAD_THRESHOLD;
    const rawQualifyGap = game.name === 'Flip 7 Vengeance'
      ? totalRemainingOpportunity
      : Math.max(upcomingOpportunity, recoveryThreshold * totalRemainingOpportunity);
    const qualifyGap = rawQualifyGap > 0 ? Math.ceil(rawQualifyGap - 1e-9) : 0;
    const statuses = players.map(player => {
      const offer = getLifePreserverOffer(game, player, activePlayers, opts);
      const rank = sorted.indexOf(player) + 1;
      const packGap = packGapFor(totals[player], packScore, cfg.winLow);
      const leaderGap = packGapFor(totals[player], leaderScore, cfg.winLow);
      const resolvedLeaderGap = Number.isFinite(offer.leaderGap) ? offer.leaderGap : leaderGap;
      const pointsNeeded = offer.eligible
        ? 0
        : (qualifyGap > 0 ? Math.max(0, qualifyGap - Math.round(resolvedLeaderGap)) : null);
      return {
        player,
        score: totals[player],
        eligible: !!offer.eligible,
        reason: offer.reason || 'not-yet',
        rank: offer.rank || rank,
        packGap: Number.isFinite(offer.packGap) ? offer.packGap : packGap,
        leaderGap: resolvedLeaderGap,
        pointsNeeded,
        label: offer.eligible ? 'ready to spin' : statusLabelForReason(offer.reason)
      };
    });
    const ready = statuses.filter(entry => entry.eligible).map(entry => entry.player);
    const readyEntries = statuses.filter(entry => entry.eligible);
    const used = statuses.filter(entry => entry.reason === 'used').map(entry => entry.player);
    const notYet = statuses.filter(entry => !entry.eligible && entry.reason !== 'used' && entry.reason !== 'retired');
    const roundLine = game.name === 'Flip 7 Vengeance'
      ? `${completed} ${roundNoun(game.name, completed)} scored`
      : `${completed} of ${maxRounds} ${roundNoun(game.name, maxRounds)} scored`;
    return {
      rules,
      live: {
        playerCount: players.length,
        winLow: !!(cfg && cfg.winLow),
        completed,
        maxRounds: game.name === 'Flip 7 Vengeance' ? null : maxRounds,
        minRounds,
        unit,
        timingOpen: completed >= minRounds,
        roundLine,
        packRank,
        packPlayer,
        packScore,
        leaderPlayer,
        leaderScore,
        catchUp: qualifyGap,
        qualifyGap,
        remainingRounds: game.name === 'Flip 7 Vengeance' ? null : remaining.length,
        ready,
        readyEntries,
        used,
        notYet
      }
    };
  }

  function wheelSliceKind(slice) {
    if (slice.kind === 'good' || slice.kind === 'bad' || slice.kind === 'zero') return slice.kind;
    if (slice._wheelKind) return slice._wheelKind;
    if (!slice.adjustment) return 'zero';
    return slice._wheelBad ? 'bad' : 'good';
  }

  function stripWheelMeta(slice) {
    const { _wheelBad, _wheelKind, ...rest } = slice;
    return {
      ...rest,
      kind: slice.kind || _wheelKind || wheelSliceKind(slice)
    };
  }

  function sliceDisplayWeight(slice) {
    const display = Number(slice?.displayWeight);
    if (Number.isFinite(display) && display > 0) return display;
    return Number(slice?.weight) || 0;
  }

  function sliceArcs(slices) {
    const total = (slices || []).reduce((sum, slice) => sum + sliceDisplayWeight(slice), 0) || 1;
    let angle = -Math.PI / 2;
    return (slices || []).map((slice) => {
      const fraction = sliceDisplayWeight(slice) / total;
      const arc = fraction * Math.PI * 2;
      const start = angle;
      const end = angle + arc;
      angle = end;
      return {
        adjustment: Number(slice.adjustment) || 0,
        weight: Number(slice.weight) || 0,
        displayWeight: sliceDisplayWeight(slice),
        kind: wheelSliceKind(slice),
        fraction,
        start,
        end,
        arc
      };
    });
  }

  const ROULETTE_UNIT = 0.025;
  const TARGET_POCKETS = 40;
  const MIN_POCKETS = 20;
  const MAX_POCKETS = 40;
  const POCKET_WIDTH_SLOP = 0.25;
  const VISUAL_SHARE_TOLERANCE = 0.03;
  const MIN_SEGMENT_FRAC = ROULETTE_UNIT * (1 - POCKET_WIDTH_SLOP);
  const WHEEL_BOWL_FRAC = 1;
  const WHEEL_TRACK_FRAC = 0.93;
  const WHEEL_OUTER_FRAC = 0.88;
  const WHEEL_INNER_FRAC = 0.62;
  const WHEEL_FRET_INNER_FRAC = 0.38;
  const WHEEL_HUB_FRAC = 0.23;
  const PROPOSED_OUTCOME_TABLE = Object.freeze({
    reallyGood: 0.30,
    good: 0.45,
    noChange: 0.10,
    smallSetback: 0.15
  });
  const PROPOSED_HELP_FRACTIONS = Object.freeze({
    reallyGood: Object.freeze([0.45, 0.55, 0.65]),
    good: Object.freeze([0.20, 0.30, 0.40])
  });
  const PROPOSED_SETBACK_MAX = Object.freeze({
    '818': 4,
    Wizard: 15,
    'Five Crowns': 10,
    'Flip 7 Vengeance': 5
  });
  const EQUAL_POCKET_OPTION = Object.freeze({
    pockets: 40,
    unit: 0.025,
    counts: Object.freeze({
      smallHelp: 15,
      mediumHelp: 12,
      bigHelp: 2,
      noChange: 3,
      smallSetback: 8
    }),
    implied: Object.freeze({
      smallHelp: 0.375,
      mediumHelp: 0.30,
      bigHelp: 0.05,
      noChange: 0.075,
      smallSetback: 0.20
    }),
    live: OUTCOME_TABLE,
    note: 'Default visual plan. 8 setback slices of 40 (20%, evenly spaced every 5 pockets). Help is 29 of 40 (72.5%). No-change is 3 (7.5%). Draw matches those shares: 37.5/30/5/7.5/20.'
  });

  function outcomeKey(slice) {
    return `${wheelSliceKind(slice)}:${Number(slice.adjustment) || 0}`;
  }

  function choosePocketCount(options) {
    const explicit = Number(options?.pocketCount);
    if (Number.isFinite(explicit) && explicit >= MIN_POCKETS && explicit <= MAX_POCKETS) {
      return Math.round(explicit);
    }
    const css = Number(options?.cssWidth);
    if (Number.isFinite(css) && css > 0 && css < 340) return 24;
    return TARGET_POCKETS;
  }

  function pocketCountFor(weight, target) {
    const goal = Number(target) || TARGET_POCKETS;
    const value = Number(weight) || 0;
    if (value <= 0) return 0;
    return Math.max(1, Math.round(value * goal));
  }

  function segmentCountFor(weight) {
    return pocketCountFor(weight, TARGET_POCKETS);
  }

  function largestRemainderCounts(weights, total, minEach) {
    const values = (weights || []).map((value) => Math.max(0, Number(value) || 0));
    const sum = values.reduce((acc, value) => acc + value, 0) || 1;
    const mins = values.map((value) => (value > 0 ? Math.max(1, Number(minEach) || 1) : 0));
    let counts = values.map((value, index) => {
      if (value <= 0) return 0;
      return Math.max(mins[index], Math.floor((value / sum) * total));
    });
    let used = counts.reduce((acc, value) => acc + value, 0);
    const remainders = values.map((value, index) => ({
      index,
      rem: value > 0 ? ((value / sum) * total) - counts[index] : -1
    })).sort((a, b) => b.rem - a.rem);
    let guard = 0;
    while (used < total && remainders.length && guard < 80) {
      const next = remainders[guard % remainders.length];
      if (values[next.index] > 0) {
        counts[next.index] += 1;
        used += 1;
      }
      guard += 1;
    }
    values.forEach((value, index) => {
      if (value > 0 && counts[index] < 1) counts[index] = 1;
    });
    return counts;
  }

  function outcomeSpec(options) {
    if (options?.table === 'proposed') {
      return {
        id: 'proposed',
        oddsLine: '75% help · 10% no change · 15% small setback',
        table: PROPOSED_OUTCOME_TABLE,
        bands: [
          { key: 'reallyGood', weight: PROPOSED_OUTCOME_TABLE.reallyGood, kind: 'good', role: 'reallyGood' },
          { key: 'good', weight: PROPOSED_OUTCOME_TABLE.good, kind: 'good', role: 'good' },
          { key: 'noChange', weight: PROPOSED_OUTCOME_TABLE.noChange, kind: 'zero', role: 'zero' },
          { key: 'smallSetback', weight: PROPOSED_OUTCOME_TABLE.smallSetback, kind: 'bad', role: 'setback' }
        ]
      };
    }
    return {
      id: 'current',
      oddsLine: 'Most slices help. Some do nothing. A few hurt a little.',
      table: OUTCOME_TABLE,
      bands: [
        { key: 'smallHelp', weight: OUTCOME_TABLE.smallHelp, kind: 'good', role: 'small' },
        { key: 'mediumHelp', weight: OUTCOME_TABLE.mediumHelp, kind: 'good', role: 'medium' },
        { key: 'bigHelp', weight: OUTCOME_TABLE.bigHelp, kind: 'good', role: 'big' },
        { key: 'noChange', weight: OUTCOME_TABLE.noChange, kind: 'zero', role: 'zero' },
        { key: 'smallSetback', weight: OUTCOME_TABLE.smallSetback, kind: 'bad', role: 'setback' }
      ]
    };
  }

  function layoutRoulettePockets(outcomes, options) {
    const target = choosePocketCount(options);
    const list = (outcomes || []).filter((item) => (Number(item.weight) || 0) > 0);
    const groups = new Map();
    list.forEach((item) => {
      const band = item.band || wheelSliceKind(item);
      if (!groups.has(band)) groups.set(band, { band, weight: 0, items: [] });
      const group = groups.get(band);
      group.weight += Number(item.weight) || 0;
      group.items.push(item);
    });
    const bands = [...groups.values()];
    const bandCounts = largestRemainderCounts(bands.map((band) => band.weight), target, 0);
    bands.forEach((band, index) => {
      band.pocketCount = Math.max(band.items.length, bandCounts[index] || 0);
    });
    return bands.flatMap((band) => {
      const amountCounts = largestRemainderCounts(
        band.items.map((item) => item.weight),
        band.pocketCount,
        1
      );
      const used = amountCounts.reduce((sum, value) => sum + value, 0) || 1;
      return band.items.map((item, index) => {
        const pockets = Math.max(1, amountCounts[index] || 1);
        return {
          ...item,
          pocketCount: pockets,
          displayWeight: (pockets / used) * band.weight,
          band: band.band
        };
      });
    });
  }

  function mergeEqualOutcomes(slices) {
    const map = new Map();
    (slices || []).forEach((slice) => {
      const key = outcomeKey(slice);
      if (!map.has(key)) {
        map.set(key, {
          ...stripWheelMeta(slice),
          weight: 0,
          outcomeKey: key
        });
      }
      map.get(key).weight += Number(slice.weight) || 0;
    });
    return [...map.values()].filter((slice) => slice.weight > 0);
  }

  function assignOutcomeColors(outcomes) {
    const goods = outcomes.filter((slice) => wheelSliceKind(slice) === 'good')
      .sort((a, b) => Math.abs(a.adjustment) - Math.abs(b.adjustment));
    const bads = outcomes.filter((slice) => wheelSliceKind(slice) === 'bad')
      .sort((a, b) => Math.abs(a.adjustment) - Math.abs(b.adjustment));
    const goodColors = [COLORS.goodSoft, COLORS.goodMid, COLORS.goodStrong];
    const badColors = [COLORS.badSoft, COLORS.badStrong];
    goods.forEach((slice, index) => {
      slice.color = goodColors[Math.min(index, goodColors.length - 1)];
    });
    bads.forEach((slice, index) => {
      slice.color = badColors[Math.min(index, badColors.length - 1)];
    });
    outcomes.forEach((slice) => {
      if (wheelSliceKind(slice) === 'zero') slice.color = COLORS.zero;
    });
    return outcomes;
  }

  function summarizeWheelOutcomes(slices) {
    const merged = mergeEqualOutcomes(slices);
    const total = merged.reduce((sum, slice) => sum + (Number(slice.weight) || 0), 0) || 1;
    const visualTotal = (slices || []).reduce((sum, slice) => sum + sliceDisplayWeight(slice), 0) || 1;
    return merged.map((slice) => {
      const matching = (slices || []).filter((item) => outcomeKey(item) === slice.outcomeKey);
      const segments = matching.length || Number(slice.pocketCount) || segmentCountFor(slice.weight);
      const visual = matching.reduce((sum, item) => sum + sliceDisplayWeight(item), 0);
      const probability = (Number(slice.weight) || 0) / total;
      const visualShare = visual / visualTotal;
      return {
        outcomeKey: slice.outcomeKey,
        adjustment: Number(slice.adjustment) || 0,
        kind: wheelSliceKind(slice),
        band: slice.band || matching[0]?.band || null,
        label: formatSignedPoints(slice.adjustment),
        probability,
        visualShare,
        visualDelta: visualShare - probability,
        weight: Number(slice.weight) || 0,
        segments,
        pocketWidth: segments ? visualShare / segments : 0,
        arcDegrees: visualShare * 360
      };
    }).sort((a, b) => a.adjustment - b.adjustment || a.kind.localeCompare(b.kind));
  }

  function describePocketTable(slices) {
    const outcomes = summarizeWheelOutcomes(slices);
    const totalPockets = outcomes.reduce((sum, outcome) => sum + outcome.segments, 0);
    const avg = totalPockets ? 1 / totalPockets : 0;
    const bands = new Map();
    outcomes.forEach((outcome) => {
      const key = outcome.band || outcome.kind;
      if (!bands.has(key)) bands.set(key, { band: key, probability: 0, visualShare: 0, pockets: 0 });
      const row = bands.get(key);
      row.probability += outcome.probability;
      row.visualShare += outcome.visualShare;
      row.pockets += outcome.segments;
    });
    return {
      pockets: totalPockets,
      averageWidth: avg,
      equalOption: EQUAL_POCKET_OPTION,
      bands: [...bands.values()],
      outcomes: outcomes.map((outcome) => ({
        ...outcome,
        widthEach: outcome.pocketWidth,
        widthVsAverage: avg ? outcome.pocketWidth / avg - 1 : 0
      }))
    };
  }

  function arrangeRouletteSegments(outcomes) {
    const bags = (outcomes || []).map((outcome) => {
      const n = Math.max(1, Number(outcome.pocketCount) || segmentCountFor(outcome.weight));
      return {
        outcome,
        key: outcome.outcomeKey || outcomeKey(outcome),
        kind: wheelSliceKind(outcome),
        band: outcome.band || wheelSliceKind(outcome),
        color: outcome.color,
        n,
        each: n ? (Number(outcome.weight) || 0) / n : 0,
        eachDisplay: n ? (Number(outcome.displayWeight) || Number(outcome.weight) || 0) / n : 0
      };
    }).filter((bag) => bag.n > 0);
    const total = bags.reduce((sum, bag) => sum + bag.n, 0);
    if (!total) return [];

    // Expand a group of bags into an interleaved sequence of slice objects so
    // distinct magnitudes alternate cleanly (e.g. -1, -2, -1, -2...).
    const expandInterleaved = (groupBags) => {
      const queues = groupBags
        .slice()
        .sort((a, b) => b.n - a.n || Math.abs(b.outcome.adjustment) - Math.abs(a.outcome.adjustment))
        .map((bag) => {
          const items = [];
          for (let i = 0; i < bag.n; i++) {
            const slice = makeSlice(bag.outcome.adjustment, bag.kind, bag.color, bag.each);
            slice.displayWeight = bag.eachDisplay;
            slice.band = bag.outcome.band || null;
            slice.outcomeKey = bag.key;
            slice.segmentIndex = i;
            slice.segmentCount = bag.n;
            items.push(slice);
          }
          return items;
        });
      const result = [];
      let more = true;
      while (more) {
        more = false;
        queues.forEach((q) => {
          if (q.length) {
            result.push(q.shift());
            more = true;
          }
        });
      }
      return result;
    };

    const badBags = bags.filter((b) => b.kind === 'bad');
    const zeroBags = bags.filter((b) => b.kind === 'zero');
    const bigBags = bags.filter((b) => b.kind === 'good' && (b.band === 'bigHelp' || b.band === 'reallyGood'));
    const mediumBags = bags.filter((b) => b.kind === 'good' && b.band === 'mediumHelp');
    const smallBags = bags.filter((b) => b.kind === 'good' && !bigBags.includes(b) && !mediumBags.includes(b));

    const slots = new Array(total).fill(null);

    // Place a category at evenly spaced ring angles, snapping to the nearest open slot.
    const placeOnRing = (items, offsetFrac) => {
      if (!items.length) return;
      const step = total / items.length;
      items.forEach((item, k) => {
        const ideal = Math.floor((k + offsetFrac) * step) % total;
        let chosen = -1;
        for (let d = 0; d < total; d++) {
          const fwd = (ideal + d) % total;
          if (!slots[fwd]) { chosen = fwd; break; }
          const bwd = (ideal - d + total) % total;
          if (!slots[bwd]) { chosen = bwd; break; }
        }
        if (chosen >= 0) slots[chosen] = item;
      });
    };

    // Place a category evenly across whatever open slots remain.
    const placeInOpen = (items) => {
      if (!items.length) return;
      const open = [];
      for (let i = 0; i < total; i++) if (!slots[i]) open.push(i);
      const step = open.length / items.length;
      items.forEach((item, k) => {
        const targetPos = Math.min(open.length - 1, Math.floor((k + 0.5) * step));
        let chosen = -1;
        for (let d = 0; d < open.length; d++) {
          const fwd = targetPos + d;
          if (fwd < open.length && !slots[open[fwd]]) { chosen = open[fwd]; break; }
          const bwd = targetPos - d;
          if (bwd >= 0 && !slots[open[bwd]]) { chosen = open[bwd]; break; }
        }
        if (chosen >= 0) slots[chosen] = item;
      });
    };

    // 1. Space setbacks evenly around the entire wheel (for 8/40: exact every 5 pockets).
    placeOnRing(expandInterleaved(badBags), 0.5);
    // 2. Space no-change pockets evenly (~120° apart for 3/40).
    placeOnRing(expandInterleaved(zeroBags), 0.0);
    // 3. Space big-help jackpots opposite each other (~180° apart for 2/40).
    placeOnRing(expandInterleaved(bigBags), 0.25);
    // 4. Space medium-help pockets evenly through the remaining open slots.
    placeInOpen(expandInterleaved(mediumBags));
    // 5. Fill remaining open slots with interleaved small-help pockets.
    const smalls = expandInterleaved(smallBags);
    for (let i = 0; i < total && smalls.length; i++) {
      if (!slots[i]) slots[i] = smalls.shift();
    }
    return slots.filter(Boolean);
  }

  function attachSliceArcs(slices) {
    const arcs = sliceArcs(slices);
    (slices || []).forEach((slice, index) => {
      slice._start = arcs[index].start;
      slice._end = arcs[index].end;
    });
    return slices || [];
  }

  function landingDegreesForSlice(slice, random) {
    if (!slice || !Number.isFinite(slice._start) || !Number.isFinite(slice._end)) return 0;
    const span = slice._end - slice._start;
    if (span <= 0) return rotationDegreesForSlice(slice);
    const inset = Math.min(Math.max(span * 0.18, span * 0.08), span * 0.35);
    const lo = slice._start + inset;
    const hi = slice._end - inset;
    const draw = typeof random === 'function' ? Number(random()) : 0.5;
    const t = Number.isFinite(draw) ? Math.min(Math.max(draw, 0), 1) : 0.5;
    const angle = lo + (hi - lo) * t;
    return ((angle + Math.PI / 2) * 180) / Math.PI;
  }

  function wheelAngleFromDegrees(degrees) {
    return ((Number(degrees) || 0) * Math.PI) / 180 - Math.PI / 2;
  }

  function angleInArc(angle, start, end) {
    const twoPi = Math.PI * 2;
    let a = angle;
    let s = start;
    let e = end;
    while (s < 0) {
      s += twoPi;
      a += twoPi;
      e += twoPi;
    }
    while (a < s) a += twoPi;
    return a <= e + 1e-6;
  }

  function pointInSlice(x, y, cx, cy, inner, outer, start, end, pad) {
    const dx = x - cx;
    const dy = y - cy;
    const radius = Math.hypot(dx, dy);
    const slack = Number.isFinite(pad) ? pad : 1.5;
    if (radius < inner - slack || radius > outer + slack) return false;
    return angleInArc(Math.atan2(dy, dx), start, end);
  }

  function labelLayout(slice, geometry) {
    const geo = geometry || {};
    const cx = Number(geo.cx) || 0;
    const cy = Number(geo.cy) || 0;
    const outer = Number(geo.outer) || 0;
    const inner = Number(geo.inner) || 0;
    const cssWidth = Number(geo.cssWidth) || outer * 2 || 1;
    const canvasWidth = Number(geo.canvasWidth) || cssWidth;
    const start = Number.isFinite(slice?._start) ? slice._start : -Math.PI / 2;
    const end = Number.isFinite(slice?._end) ? slice._end : start;
    const arc = Math.max(end - start, 0);
    const mid = start + arc / 2;
    const midR = inner + (outer - inner) * 0.56;
    const signed = formatSignedPoints(slice?.adjustment);
    const scale = canvasWidth / cssWidth;
    const chord = 2 * Math.sin(arc / 2) * midR;
    const radial = Math.max(outer - inner, 1);
    const radialMode = false;
    const tangentialMode = true;
    const chordCss = chord / scale;
    const radialCss = radial / scale;
    const targetCss = Math.max(8, Math.min(
      cssWidth * 0.044,
      radialCss * 0.56,
      chordCss * (signed.length > 2 ? 0.49 : 0.63)
    ));
    const cssFont = Math.max(8, Math.min(targetCss, chordCss * 0.7));
    const canvasFont = cssFont * scale;
    const textW = signed.length * canvasFont * 0.52;
    const textH = canvasFont * 0.86;
    const x = cx + Math.cos(mid) * midR;
    const y = cy + Math.sin(mid) * midR;
    const rotation = mid + Math.PI / 2;
    const hw = textW / 2;
    const hh = textH / 2;
    const corners = [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh }
    ].map((point) => {
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      return {
        x: x + point.x * cos - point.y * sin,
        y: y + point.x * sin + point.y * cos
      };
    });
    const pad = Math.max(1.25 * scale, 1);
    const insideSegment = corners.every((point) => (
      pointInSlice(point.x, point.y, cx, cy, inner, outer, start, end, pad)
    ));
    const insidePie = corners.every((point) => {
      const radius = Math.hypot(point.x - cx, point.y - cy);
      return radius <= outer + pad && radius >= Math.max(0, inner - pad);
    });
    return {
      text: signed,
      x,
      y,
      mid,
      midR,
      arc,
      rotation,
      radialMode,
      tangentialMode,
      canvasFont,
      cssFont,
      textW,
      textH,
      corners,
      insideSegment,
      insidePie,
      kind: wheelSliceKind(slice || {})
    };
  }

  function bestAllowedRankFor(_playerCount, _currentRank) {
    // A spin can put you in 2nd. It cannot match or pass 1st.
    return 2;
  }

  function firstPlaceScore(players, totals, winLow) {
    const sorted = sortPlayers(players, totals, winLow);
    if (!sorted.length) return null;
    return Number(totals[sorted[0]]) || 0;
  }

  function staysBehindFirst(player, nextScore, players, totals, winLow) {
    const first = firstPlaceScore(players, totals, winLow);
    if (!Number.isFinite(first)) return false;
    return winLow ? nextScore > first : nextScore < first;
  }

  function maxLegalHelpfulMagnitude(player, players, totals, winLow, increment, allowedRank) {
    const current = Number(totals[player]) || 0;
    const sign = helpfulSign(winLow);
    let best = 0;
    for (let magnitude = increment; magnitude <= 800; magnitude += increment) {
      const nextScore = current + (sign * magnitude);
      const rank = rankWithScore(player, nextScore, players, totals, winLow);
      if (rank >= allowedRank && rank > 1 && staysBehindFirst(player, nextScore, players, totals, winLow)) {
        best = magnitude;
      } else {
        break;
      }
    }
    return best;
  }

  function percentMagnitude(maxHelpful, percent, increment) {
    const raw = floorToIncrement(maxHelpful * percent, increment);
    if (maxHelpful < increment) return 0;
    return Math.max(increment, raw);
  }

  function uniquePositive(values) {
    return [...new Set(values.filter((value) => Number.isFinite(value) && value > 0))];
  }

  function makeSlice(adjustment, kind, color, weight) {
    return {
      label: formatWheelLabel(adjustment, kind),
      color,
      adjustment,
      weight: Number.isFinite(weight) ? weight : 1,
      kind
    };
  }

  function pickWeightedSlice(slices, random) {
    const list = slices || [];
    const total = list.reduce((sum, slice) => sum + (Number(slice.weight) || 0), 0);
    if (!list.length || total <= 0) return null;
    const draw = typeof random === 'function' ? Number(random()) : Math.random();
    let roll = (Number.isFinite(draw) ? Math.min(Math.max(draw, 0), 0.999999) : 0) * total;
    for (const slice of list) {
      roll -= Number(slice.weight) || 0;
      if (roll < 0) return slice;
    }
    return list[list.length - 1];
  }

  function packGapAfter(nextScore, leaderScore, winLow) {
    return winLow ? nextScore - leaderScore : leaderScore - nextScore;
  }

  function buildLockedOutcome(offer, slice, totals, players) {
    if (!offer || !slice) return null;
    const player = offer.player;
    const winLow = !!offer.winLow;
    const adj = capLifePreserverAdjustment(slice.adjustment, offer);
    const beforeTotal = Number(totals?.[player]) || 0;
    const afterTotal = beforeTotal + adj;
    const beforeRank = Number(offer.rank) || 0;
    const afterRank = rankWithScore(player, afterTotal, players || [], totals || {}, winLow);
    const leaderScore = Number.isFinite(offer.leaderScore)
      ? offer.leaderScore
      : (winLow
        ? Math.min(...(players || []).map((name) => Number(totals?.[name]) || 0))
        : Math.max(...(players || []).map((name) => Number(totals?.[name]) || 0)));
    const leaderGapBefore = Number(offer.leaderGap) || 0;
    const leaderGapAfter = packGapAfter(afterTotal, leaderScore, winLow);
    return {
      player,
      adjustment: adj,
      label: formatWheelLabel(adj, wheelSliceKind({ ...slice, adjustment: adj })),
      beforeTotal,
      afterTotal,
      beforeRank,
      afterRank,
      leaderGapBefore,
      leaderGapAfter,
      winLow
    };
  }

  function describeLifePreserverResult(detail) {
    if (!detail) return { headline: '', totals: '', standing: '' };
    const adj = Number(detail.adjustment) || 0;
    const winLow = !!detail.winLow;
    const helpful = adj * helpfulSign(winLow) > 0;
    const abs = Math.abs(adj);
    const unit = abs === 1 ? 'point' : 'points';
    let headline = 'No change';
    if (adj && helpful) headline = winLow ? `${abs} ${unit} off` : `+${abs} ${unit}`;
    else if (adj) headline = `${abs} point setback`;
    const totals = `${detail.beforeTotal} → ${detail.afterTotal}`;
    const beforeRank = Number(detail.beforeRank) || 0;
    const afterRank = Number(detail.afterRank) || 0;
    let standing = '';
    if (beforeRank && afterRank && beforeRank === afterRank) {
      const gap = Number(detail.leaderGapAfter);
      standing = Number.isFinite(gap)
        ? `Stays ${ordinal(beforeRank)} · gap to leader ${gap >= (Number(detail.leaderGapBefore) || gap) ? 'is' : 'reduced to'} ${gap}`
        : `Stays ${ordinal(beforeRank)}`;
    } else if (beforeRank && afterRank) {
      standing = `${ordinal(beforeRank)} → ${ordinal(afterRank)} place`;
    }
    return { headline, totals, standing };
  }

  function rotationDegreesForSlice(slice) {
    if (!slice || !Number.isFinite(slice._start) || !Number.isFinite(slice._end)) return 0;
    const mid = (slice._start + slice._end) / 2;
    return ((mid + Math.PI / 2) * 180) / Math.PI;
  }

  function rewardStretch(options) {
    const opts = options || {};
    const remaining = Number(opts.remainingRounds);
    if (remaining === 1) return 0;
    const unit = Math.max(Number(opts.oneStrongRound) || 0, Number(opts.increment) || 1);
    const gap = Math.max(0, Number(opts.leaderGap) || 0);
    let stretch = clamp(gap / Math.max(unit * 4, 1) - 1, 0, 0.25);
    if (remaining > 1 && remaining <= 3) stretch = Math.min(0.25, stretch + 0.08);
    return stretch;
  }

  function bandMagnitudes(band, increment, maxHelpful, maxSetback, stretch) {
    const step = Math.max(1, increment);
    if (band === 'small') {
      return uniquePositive([step, step * 2]).filter((value) => value <= maxHelpful);
    }
    if (band === 'medium') {
      const values = [step * 6, step * 8].map((value) => (
        floorToIncrement(value * (1 + stretch * 0.4), step)
      ));
      return uniquePositive(values).filter((value) => value > step * 2 && value < maxHelpful);
    }
    if (band === 'big') {
      const base = floorToIncrement(Math.max(step * 12, maxHelpful * 0.8), step);
      return uniquePositive([base, maxHelpful]).filter((value) => value > step * 2 && value <= maxHelpful);
    }
    if (band === 'setback') {
      return uniquePositive([step, Math.min(maxSetback, step * 2)]).filter((value) => value <= maxSetback);
    }
    return [0];
  }

  function proposedHelpMagnitudes(role, increment, maxHelpful, leaderGap) {
    const step = Math.max(1, increment);
    const gap = Math.max(0, Number(leaderGap) || 0);
    const modest = uniquePositive([step, step * 2]).filter((value) => value <= maxHelpful);
    if (role === 'setback') return [];
    if (gap < step) return modest.slice(0, 1);
    const fractions = PROPOSED_HELP_FRACTIONS[role] || PROPOSED_HELP_FRACTIONS.good;
    const capFrac = role === 'reallyGood' ? 0.65 : 0.40;
    // Discrete pockets, equally likely inside the band, floored to the game increment.
    const values = uniquePositive(fractions.map((frac) => (
      floorToIncrement(Math.min(gap * frac, gap * capFrac, maxHelpful), step)
    ))).filter((value) => value >= step && value <= maxHelpful && value < gap);
    return values.length ? values : modest.filter((value) => value < gap || gap < step);
  }

  function slicesForBand(values, weight, kind, sign, colorFn, band) {
    if (!values.length || weight <= 0) return [];
    const each = weight / values.length;
    return values.map((magnitude, index) => {
      const adjustment = kind === 'zero' ? 0 : (kind === 'bad' ? -sign * magnitude : sign * magnitude);
      const slice = makeSlice(adjustment, kind, colorFn(index), each);
      slice.band = band;
      return slice;
    });
  }

  function buildSlices(maxHelpful, maxSetback, winLow, increment, options) {
    const opts = options || {};
    const spec = outcomeSpec(opts);
    const sign = helpfulSign(winLow);
    const maxH = Math.max(increment, floorToIncrement(maxHelpful, increment));
    const maxB = Math.max(increment, floorToIncrement(maxSetback, increment));
    const stretch = rewardStretch({ ...opts, increment });
    const gap = Number(opts.leaderGap);
    const magnitudes = {};
    spec.bands.forEach((band) => {
      if (band.role === 'zero') {
        magnitudes[band.key] = [0];
        return;
      }
      if (spec.id === 'proposed' && (band.role === 'good' || band.role === 'reallyGood')) {
        magnitudes[band.key] = proposedHelpMagnitudes(band.role, increment, maxH, gap);
        return;
      }
      if (band.role === 'setback') {
        magnitudes[band.key] = bandMagnitudes('setback', increment, maxH, maxB, stretch);
        return;
      }
      magnitudes[band.key] = bandMagnitudes(band.role, increment, maxH, maxB, stretch);
    });

    const bands = spec.bands.map((band) => ({ ...band }));
    const helpBands = bands.filter((band) => band.kind === 'good');
    for (let i = helpBands.length - 1; i >= 0; i--) {
      if ((magnitudes[helpBands[i].key] || []).length) continue;
      const foldInto = [...helpBands.slice(0, i)].reverse()
        .find((band) => (magnitudes[band.key] || []).length);
      if (foldInto) {
        foldInto.weight += helpBands[i].weight;
        helpBands[i].weight = 0;
      }
    }

    const colorFor = (band, index) => {
      if (band.kind === 'zero') return COLORS.zero;
      if (band.kind === 'bad') return index ? COLORS.badStrong : COLORS.badSoft;
      if (band.role === 'reallyGood' || band.role === 'big') return index ? COLORS.goodStrong : COLORS.goodMid;
      if (band.role === 'medium' || band.role === 'good') return COLORS.goodMid;
      return COLORS.goodSoft;
    };

    const raw = bands.flatMap((band) => slicesForBand(
      magnitudes[band.key] || [],
      band.weight,
      band.kind,
      sign,
      (index) => colorFor(band, index),
      band.key
    ));
    const merged = assignOutcomeColors(mergeEqualOutcomes(raw));
    const laid = layoutRoulettePockets(merged, opts);
    return arrangeRouletteSegments(laid);
  }

  function ineligible(reason, extras) {
    return Object.assign({
      eligible: false,
      reason,
      rank: null,
      leaderGap: 0,
      packGap: 0,
      comebackUnit: 0,
      upcomingOpportunity: 0,
      totalRemainingOpportunity: 0,
      estimatedRoundsToRecover: null,
      recoveryLoad: null,
      bestAllowedRank: null,
      maxSafeAdjustment: 0,
      maxSetback: 0,
      scoreIncrement: 1,
      winLow: false,
      slices: []
    }, extras);
  }

  function isHeldForCurrentRound(game, player) {
    if (!game || !player) return false;
    const round = Number(game.currentRound) || 0;
    if ((Number(game.lifePreserverHeldRound) || 0) !== round) return false;
    return Array.isArray(game.lifePreserverHeld) && game.lifePreserverHeld.includes(player);
  }

  // Once a Life Preserver unlocks, it stays for the current scoring period even if
  // someone else takes theirs first. A new submitted scoring round rebuilds the list.
  // Unused holds can drop or come back on later rounds until that player actually spins.
  function syncLifePreserverHolds(game, players, options) {
    const opts = options || {};
    if (!game) return [];
    const round = Number(game.currentRound) || 0;
    if (!SUPPORTED_GAMES.includes(game.name)) {
      game.lifePreserverHeld = [];
      game.lifePreserverHeldRound = round;
      return [];
    }
    const used = new Set(game.hailMaryUsed || []);
    const retired = new Set(game.retired || []);
    const sameRound = !opts.reset
      && (Number(game.lifePreserverHeldRound) || 0) === round
      && Array.isArray(game.lifePreserverHeld);
    const kept = sameRound
      ? game.lifePreserverHeld.filter(name => name && !used.has(name) && !retired.has(name))
      : [];
    const held = new Set(kept);
    (players || []).forEach(player => {
      if (!player || used.has(player) || retired.has(player)) return;
      const offer = getLifePreserverOffer(game, player, players, {
        gameOver: opts.gameOver,
        honorHold: false
      });
      if (offer.eligible) held.add(player);
    });
    game.lifePreserverHeld = [...held];
    game.lifePreserverHeldRound = round;
    return game.lifePreserverHeld;
  }

  function markLifePreserverUsed(game, player) {
    if (!game || !player) return;
    if (!Array.isArray(game.hailMaryUsed)) game.hailMaryUsed = [];
    if (!game.hailMaryUsed.includes(player)) game.hailMaryUsed.push(player);
    if (Array.isArray(game.lifePreserverHeld)) {
      game.lifePreserverHeld = game.lifePreserverHeld.filter(name => name !== player);
    }
  }

  function getLifePreserverOffer(game, player, activePlayers, options) {
    const opts = options || {};
    if (!game || !player || !Array.isArray(activePlayers) || !activePlayers.includes(player)) {
      return ineligible('inactive');
    }
    if (opts.gameOver) return ineligible('game-over');
    if (!SUPPORTED_GAMES.includes(game.name)) return ineligible('unsupported-game');
    if ((game.retired || []).includes(player)) return ineligible('retired');
    if ((game.hailMaryUsed || []).includes(player)) return ineligible('used');

    const cfg = GAME_CONFIG[game.name];
    const players = activePlayers.filter(name => name && !(game.retired || []).includes(name));
    if (players.length < 4) return ineligible('too-few-players', { winLow: cfg.winLow, scoreIncrement: cfg.increment });

    const totals = {};
    players.forEach(name => { totals[name] = Number(game.totals?.[name]) || 0; });
    const maxRounds = getMaxRounds(game, players);
    const completed = scoringRounds(game);
    const completedCount = completed.length;
    if (completedCount >= maxRounds || (Number(game.currentRound) || 0) > maxRounds) {
      return ineligible('game-over', { winLow: cfg.winLow, scoreIncrement: cfg.increment });
    }

    const wizardMinRounds = Math.max(3, Math.ceil(0.25 * maxRounds));
    const minRounds = game.name === 'Wizard' ? wizardMinRounds : cfg.minScoringRounds;
    if (completedCount < minRounds) {
      return ineligible('too-early', { winLow: cfg.winLow, scoreIncrement: cfg.increment });
    }

    const sorted = sortPlayers(players, totals, cfg.winLow);
    const rank = sorted.indexOf(player) + 1;
    const packRank = Math.ceil(players.length / 2);
    if (rank === 1) {
      return ineligible('leading', {
        rank,
        winLow: cfg.winLow,
        scoreIncrement: cfg.increment
      });
    }

    const playerScore = totals[player];
    const packScore = totals[sorted[packRank - 1]];
    const leaderScore = totals[sorted[0]];
    const packGap = packGapFor(playerScore, packScore, cfg.winLow);
    const leaderGap = packGapFor(playerScore, leaderScore, cfg.winLow);
    const factor = volatilityFactor(game, players);
    const remaining = remainingRoundNumbers(completedCount, maxRounds);
    const upcomingRound = remaining[0];
    let upcomingOpportunity = 0;
    let totalRemainingOpportunity = 0;
    let comebackUnit = 0;

    if (game.name === 'Flip 7 Vengeance') {
      comebackUnit = clamp(22 * factor, 10, 40);
      upcomingOpportunity = comebackUnit;
      totalRemainingOpportunity = comebackUnit * FLIP7_STRONG_ROUNDS;
    } else {
      if (!remaining.length) return ineligible('game-over', { rank, winLow: cfg.winLow, scoreIncrement: cfg.increment });
      upcomingOpportunity = catchUpUnitForRound(game, players, upcomingRound, factor);
      totalRemainingOpportunity = remaining.reduce((sum, roundNumber) => (
        sum + catchUpUnitForRound(game, players, roundNumber, factor)
      ), 0);
      comebackUnit = upcomingOpportunity;
    }

    const honorHold = opts.honorHold !== false;
    const held = honorHold && isHeldForCurrentRound(game, player);
    const recoveryLoad = totalRemainingOpportunity > 0 ? leaderGap / totalRemainingOpportunity : Infinity;
    const recoveryThreshold = Number.isFinite(cfg.recoveryLoad) ? cfg.recoveryLoad : RECOVERY_LOAD_THRESHOLD;
    const loadOk = game.name === 'Flip 7 Vengeance'
      ? leaderGap / comebackUnit >= FLIP7_STRONG_ROUNDS
      : recoveryLoad >= recoveryThreshold;

    if (!held) {
      if (!(leaderGap >= upcomingOpportunity)) {
        return ineligible('leader-gap', {
          rank,
          leaderGap,
          packGap,
          comebackUnit,
          upcomingOpportunity,
          totalRemainingOpportunity,
          winLow: cfg.winLow,
          scoreIncrement: cfg.increment
        });
      }
      if (!loadOk) {
        return ineligible('recovery-load', {
          rank,
          leaderGap,
          packGap,
          comebackUnit,
          upcomingOpportunity,
          totalRemainingOpportunity,
          recoveryLoad,
          winLow: cfg.winLow,
          scoreIncrement: cfg.increment
        });
      }
    }

    const allowedRank = bestAllowedRankFor(players.length, rank);
    const rankCap = maxLegalHelpfulMagnitude(player, players, totals, cfg.winLow, cfg.increment, allowedRank);
    const payoutRound = game.name === 'Flip 7 Vengeance'
      ? upcomingOpportunity
      : unitForRound(game, players, upcomingRound, factor);
    const oneStrongRound = Math.max(
      cfg.increment,
      floorToIncrement(clamp(payoutRound, cfg.rescueMin, cfg.rescueMax), cfg.increment)
    );
    const ordinaryRecoveryLimit = game.name === 'Flip 7 Vengeance'
      ? comebackUnit * FLIP7_STRONG_ROUNDS
      : Math.max(upcomingOpportunity, recoveryThreshold * totalRemainingOpportunity);
    const twoMadeBids = 2 * EIGHT18_BID_BONUS;
    const rescueNeeded = game.name === '818'
      ? twoMadeBids
      : Math.max(0, leaderGap - ordinaryRecoveryLimit);
    const maxSafeAdjustment = floorToIncrement(
      Math.min(rankCap, cfg.rescueMax, Math.max(oneStrongRound, rescueNeeded)),
      cfg.increment
    );
    if (maxSafeAdjustment < cfg.increment && !held) {
      return ineligible('no-legal-help', {
        rank,
        leaderGap,
        packGap,
        comebackUnit,
        upcomingOpportunity,
        totalRemainingOpportunity,
        recoveryLoad,
        bestAllowedRank: allowedRank,
        winLow: cfg.winLow,
        scoreIncrement: cfg.increment
      });
    }

    let maxSetback = Math.max(cfg.increment, floorToIncrement(oneStrongRound / 2, cfg.increment));
    if (opts.table === 'proposed') {
      const proposedSetback = PROPOSED_SETBACK_MAX[game.name] || (cfg.increment * 2);
      maxSetback = Math.max(cfg.increment, floorToIncrement(proposedSetback, cfg.increment));
    }
    let wheelHelp = Math.max(maxSafeAdjustment, held ? cfg.increment : 0);
    if (wheelHelp < cfg.increment) {
      return ineligible('no-legal-help', {
        rank,
        leaderGap,
        packGap,
        comebackUnit,
        upcomingOpportunity,
        totalRemainingOpportunity,
        recoveryLoad,
        bestAllowedRank: allowedRank,
        winLow: cfg.winLow,
        scoreIncrement: cfg.increment
      });
    }
    const remainingRounds = game.name === 'Flip 7 Vengeance' ? null : remaining.length;
    const spec = outcomeSpec(opts);
    if (opts.table === 'proposed') {
      const gapHelp = floorToIncrement(Math.min((Number(leaderGap) || 0) * 0.65, cfg.rescueMax, rankCap), cfg.increment);
      wheelHelp = Math.max(cfg.increment, Math.min(gapHelp || cfg.increment, rankCap || gapHelp || cfg.increment));
    }
    const slices = buildSlices(wheelHelp, maxSetback, cfg.winLow, cfg.increment, {
      recoveryLoad,
      leaderGap,
      remainingRounds,
      oneStrongRound,
      table: opts.table,
      pocketCount: opts.pocketCount,
      cssWidth: opts.cssWidth
    });
    const bestPlaceAfter = rankWithScore(
      player,
      playerScore + (helpfulSign(cfg.winLow) * wheelHelp),
      players,
      totals,
      cfg.winLow
    );
    const offer = {
      eligible: true,
      reason: 'ok',
      held: !!held,
      player,
      gameName: game.name,
      playerCount: players.length,
      packPlayer: sorted[packRank - 1],
      leaderPlayer: sorted[0],
      leaderScore,
      playerScore,
      rank,
      bestPlaceAfter,
      leaderGap,
      packGap,
      comebackUnit,
      upcomingOpportunity,
      totalRemainingOpportunity,
      ordinaryRecoveryLimit,
      rescueNeeded,
      oneStrongRound,
      rankCap,
      gameSafetyCap: cfg.rescueMax,
      remainingRounds,
      estimatedRoundsToRecover: comebackUnit ? leaderGap / comebackUnit : null,
      recoveryLoad,
      bestAllowedRank: allowedRank,
      maxSafeAdjustment,
      maxSetback,
      scoreIncrement: cfg.increment,
      winLow: cfg.winLow,
      slices
    };
    offer.bindingLimit = resolveBindingLimit(offer);
    offer.table = spec.id;
    offer.oddsLine = spec.oddsLine;
    if (opts.table === 'proposed') {
      offer.maxSafeAdjustment = wheelHelp;
      offer.proposed = true;
    }
    return offer;
  }

  function releaseRemovedLifePreservers(used, removedRounds) {
    const removedPlayers = new Set();
    (removedRounds || []).forEach(round => {
      if (!round?.hailMaryBonus) return;
      Object.keys(round.scores || {}).forEach(player => {
        if (player) removedPlayers.add(player);
      });
    });
    if (!removedPlayers.size) return Array.isArray(used) ? used.slice() : [];
    return (used || []).filter(player => !removedPlayers.has(player));
  }

  function capLifePreserverAdjustment(adjustment, offer) {
    if (!offer) return 0;
    const increment = offer.scoreIncrement || 1;
    const winLow = !!offer.winLow;
    const sign = helpfulSign(winLow);
    let adj = Number(adjustment) || 0;
    if (adj * sign > 0) {
      const magnitude = Math.min(Math.abs(adj), offer.maxSafeAdjustment || 0);
      adj = sign * floorToIncrement(magnitude, increment);
    } else if (adj * sign < 0) {
      const magnitude = Math.min(Math.abs(adj), offer.maxSetback || 0);
      adj = -sign * floorToIncrement(magnitude, increment);
    } else {
      adj = 0;
    }
    return adj;
  }

  const api = {
    SUPPORTED_GAMES,
    BACK_PORCH_WHEEL,
    EIGHT18_ROUND_TRICKS,
    EIGHT18_BID_BONUS,
    RECOVERY_LOAD_THRESHOLD,
    FLIP7_STRONG_ROUNDS,
    GAME_CONFIG,
    ruleUnitForRound,
    getMaxRounds,
    getLifePreserverOffer,
    isHeldForCurrentRound,
    syncLifePreserverHolds,
    markLifePreserverUsed,
    explainLifePreserverOffer,
    explainLifePreserverRules,
    summarizeLifePreserverTable,
    releaseRemovedLifePreservers,
    capLifePreserverAdjustment,
    rankWithScore,
    bestAllowedRankFor,
    scoringRounds,
    PREVIOUS_OUTCOME_TABLE,
    PREVIOUS_POCKET_COUNTS,
    OUTCOME_TABLE,
    PROPOSED_OUTCOME_TABLE,
    PROPOSED_HELP_FRACTIONS,
    PROPOSED_SETBACK_MAX,
    COLORS,
    ROULETTE_UNIT,
    TARGET_POCKETS,
    MIN_POCKETS,
    MAX_POCKETS,
    POCKET_WIDTH_SLOP,
    VISUAL_SHARE_TOLERANCE,
    MIN_SEGMENT_FRAC,
    EQUAL_POCKET_OPTION,
    WHEEL_BOWL_FRAC,
    WHEEL_TRACK_FRAC,
    WHEEL_OUTER_FRAC,
    WHEEL_INNER_FRAC,
    WHEEL_FRET_INNER_FRAC,
    WHEEL_HUB_FRAC,
    sliceArcs,
    sliceDisplayWeight,
    attachSliceArcs,
    wheelSliceKind,
    outcomeKey,
    choosePocketCount,
    pocketCountFor,
    segmentCountFor,
    largestRemainderCounts,
    outcomeSpec,
    layoutRoulettePockets,
    proposedHelpMagnitudes,
    mergeEqualOutcomes,
    summarizeWheelOutcomes,
    describePocketTable,
    pickWeightedSlice,
    buildLockedOutcome,
    describeLifePreserverResult,
    rotationDegreesForSlice,
    landingDegreesForSlice,
    wheelAngleFromDegrees,
    angleInArc,
    pointInSlice,
    labelLayout,
    buildSlices,
    formatWheelLabel,
    formatSignedPoints
  };

  root.BPGLifePreserver = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

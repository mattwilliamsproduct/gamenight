/* Records book helpers. Presentation plus the definitions tests lock. */
(function (root) {
  'use strict';

  // Win rate leaders need this many completed matches. Career rows still print
  // the raw fraction. Matt can move this threshold; keep the denominator.
  const WIN_RATE_MIN_GAMES = 5;

  // Saved Canasta nights keep the Hand and Foot game id.
  const GAMES = [
    { id: 'Five Crowns', title: 'Five Crowns', unit: 'pts', winLow: true, art: 'five' },
    { id: '818', title: '818', unit: 'pts', winLow: false, art: '818' },
    { id: 'Wizard', title: 'Wizard', unit: 'pts', winLow: false, art: 'wizard' },
    { id: 'Flip 7 Vengeance', title: 'Flip 7', unit: 'pts', winLow: false, art: 'flip7' },
    { id: 'Beat the Heat', title: 'Beat the Heat', unit: 'heat', winLow: true, art: 'heat' },
    { id: 'Hand and Foot', title: 'Canasta', unit: 'pts', winLow: false, art: 'canasta' },
    { id: 'Rook', title: 'Rook', unit: 'pts', winLow: false, art: 'rook', hidden: true }
  ];

  // Single-match exact-bid rate needs this many classified bids. Career Wizard
  // exact rate still uses 10. No older floor existed on the one-match rows.
  const SINGLE_MATCH_BID_RATE_MIN = 5;

  function singleMatchBidRateEligible(bidTotal) {
    return (Number(bidTotal) || 0) >= SINGLE_MATCH_BID_RATE_MIN;
  }

  const WIZARD_PLAYER_COUNTS = [4, 5, 6, 7, 8];

  // Primary labels are the claim. Fun subtitles stay on a few Shame rows only.
  const SHAME_CATALOG = [
    { id: 'fc-worst-final', name: 'Worst final score · Five Crowns', subtitle: '', oldName: 'The Disaster Award' },
    { id: 'fc-worst-round', name: 'Highest single-round score · Five Crowns', subtitle: 'Crash and burn', oldName: 'The Crash and Burn' },
    { id: 'e818-worst-final', name: 'Worst final score · 818', subtitle: '', oldName: 'The 818 Brick' },
    { id: 'heat-worst-final', name: 'Worst final score · Beat the Heat', subtitle: 'Meltdown', oldName: 'The Meltdown' },
    { id: 'wizard-missed', name: 'Most missed bids · Wizard', subtitle: '', oldName: 'The Overconfident' },
    { id: 'no-wins', name: 'Most games without a win', subtitle: '', oldName: 'The Invisible Man' },
    { id: 'last-streak', name: 'Most consecutive last-place finishes', subtitle: '', oldName: 'The Slow Learner' },
    { id: 'wizard-exact', name: 'Best career exact-bid rate · Wizard', subtitle: '', oldName: 'The Sharp Shooter' },
    { id: 'comeback-wins', name: 'Wins from a stored-halftime deficit', subtitle: '', oldName: 'The Comeback Kid' },
    { id: 'win-streak', name: 'Longest winning streak', subtitle: '', oldName: 'The Streaker' }
  ];

  function gameMeta(id) {
    return GAMES.find((game) => game.id === id) || GAMES[0];
  }

  function gameTitle(id) {
    return gameMeta(id).title;
  }

  function isWinLow(id) {
    return !!gameMeta(id).winLow;
  }

  function parseHistoryDate(value) {
    if (value instanceof Date && !isNaN(value.getTime())) return value;
    const raw = String(value || '').trim();
    if (!raw) return null;
    const us = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (us) {
      const month = Number(us[1]);
      const day = Number(us[2]);
      let year = Number(us[3]);
      if (year < 100) year += 2000;
      const date = new Date(year, month - 1, day);
      return isNaN(date.getTime()) ? null : date;
    }
    const iso = new Date(raw);
    return isNaN(iso.getTime()) ? null : iso;
  }

  function nightTime(match) {
    const parsed = parseHistoryDate(match && match.date);
    if (parsed) return parsed.getTime();
    const id = Number(match && match.id);
    return Number.isFinite(id) ? id : 0;
  }

  function compareNightsByDate(a, b) {
    const delta = nightTime(b) - nightTime(a);
    if (delta) return delta;
    return (Number(b && b.id) || 0) - (Number(a && a.id) || 0);
  }

  function sortNights(history) {
    return (history || []).slice().sort(compareNightsByDate);
  }

  function eveningKey(match) {
    const parsed = parseHistoryDate(match && match.date);
    if (!parsed) return String(match && match.date || 'undated');
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }

  function eveningLabel(match) {
    const parsed = parseHistoryDate(match && match.date);
    if (!parsed) return String(match && match.date || '');
    return parsed.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }

  function groupNightsByEvening(history) {
    const groups = [];
    const seen = new Map();
    sortNights(history).forEach((match) => {
      const key = eveningKey(match);
      if (!seen.has(key)) {
        const group = { key, label: eveningLabel(match), matches: [] };
        seen.set(key, group);
        groups.push(group);
      }
      seen.get(key).matches.push(match);
    });
    return groups;
  }

  function winRateEligible(games, min) {
    return (Number(games) || 0) >= (min == null ? WIN_RATE_MIN_GAMES : min);
  }

  function formatNightCount(n) {
    const count = Math.max(0, Number(n) || 0);
    return count === 1 ? '1 night' : `${count} nights`;
  }

  function formatCompletedMatches(n) {
    return formatPlural(n, 'completed match', 'completed matches');
  }

  function formatPlural(n, singular, plural) {
    const count = Math.max(0, Number(n) || 0);
    const word = count === 1 ? singular : (plural || `${singular}s`);
    return `${count} ${word}`;
  }

  function formatWinsGames(wins, games) {
    return `${formatPlural(wins, 'win')} · ${formatPlural(games, 'game')}`;
  }

  function visibleRecordGames(history) {
    const Games = (typeof globalThis !== 'undefined' && globalThis.BPGGames) || null;
    return GAMES.filter((game) => {
      if (!game.hidden) return true;
      const hasCompleted = (history || []).some((match) => match && match.game === game.id && isCompletedMatch(match));
      if (hasCompleted) return true;
      if (Games && typeof Games.isHiddenGameVisible === 'function') {
        const meta = Games.gameById ? Games.gameById(game.id) : null;
        return meta ? Games.isHiddenGameVisible(meta) : false;
      }
      return false;
    });
  }

  function formatWinRate(wins, games) {
    const played = Number(games) || 0;
    const taken = Number(wins) || 0;
    if (played <= 0) return '';
    const pct = Math.round((taken / played) * 100);
    return `${pct}% · ${taken} of ${played}`;
  }

  function formatWinRateDenom(wins, games) {
    const played = Number(games) || 0;
    const taken = Number(wins) || 0;
    if (played <= 0) return '';
    return `${taken} of ${played}`;
  }

  function rankWinRates(players, min) {
    const floor = min == null ? WIN_RATE_MIN_GAMES : min;
    const eligible = (players || []).filter((player) => winRateEligible(player.games, floor));
    eligible.sort((a, b) => {
      const ar = a.games ? a.wins / a.games : 0;
      const br = b.games ? b.wins / b.games : 0;
      return br - ar || b.wins - a.wins || b.games - a.games || String(a.name || a.player).localeCompare(String(b.name || b.player));
    });
    if (!eligible.length) return { leader: null, ties: [] };
    const topRate = eligible[0].wins / eligible[0].games;
    const ties = eligible.filter((player) => player.games && player.wins / player.games === topRate);
    return {
      leader: ties[0],
      ties,
      label: formatWinRate(ties[0].wins, ties[0].games)
    };
  }

  function formatTiedNames(records, nameOf) {
    const names = (records || []).map((row) => nameOf ? nameOf(row) : (row.player || row.name || '')).filter(Boolean);
    if (!names.length) return '';
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
  }

  function tieRows(record) {
    const ties = record && Array.isArray(record.ties) ? record.ties : null;
    if (ties && ties.length && ties[0] && ties[0] !== record && (ties[0].player || ties[0].name)) return ties;
    return record ? [record] : [];
  }

  function keepBestWithTies(current, next, better) {
    if (!next) return current || null;
    if (!current) return Object.assign({}, next, { ties: tieRows(next) });
    if (next.value === current.value) {
      const merged = tieRows(current).slice();
      tieRows(next).forEach((row) => {
        const name = row.player || row.name;
        if (name && !merged.some((item) => (item.player || item.name) === name)) merged.push(row);
      });
      return Object.assign({}, current, { ties: merged });
    }
    if (better(next, current)) return Object.assign({}, next, { ties: tieRows(next) });
    return current;
  }

  function competitionListRank(rows, index) {
    const list = Array.isArray(rows) ? rows : [];
    if (index < 0 || index >= list.length) return index + 1;
    let rank = index + 1;
    for (let i = index; i > 0; i -= 1) {
      if (list[i] && list[i - 1] && list[i].value === list[i - 1].value) rank = i;
      else break;
    }
    return rank;
  }

  function closestMarginRecord(sorted, totals) {
    const order = Array.isArray(sorted) ? sorted.filter(Boolean) : [];
    if (order.length < 2) return null;
    const scoreOf = (name) => Number(totals && totals[name]) || 0;
    const top = scoreOf(order[0]);
    const tied = order.filter((name) => scoreOf(name) === top);
    const next = order[tied.length];
    const margin = next == null ? 0 : Math.abs(top - scoreOf(next));
    const names = formatTiedNames(tied.map((player) => ({player})));
    return {
      player: tied[0],
      value: margin,
      label: tied.length > 1 ? 'tied' : `${order[0]} by ${margin} over ${order[1]}`,
      ties: tied.map((player) => ({player, value: margin})),
      names
    };
  }

  function pairKey(a, b) {
    return [a, b].slice().sort().join('|||');
  }

  function addPairFinish(map, a, b, winner, match) {
    const key = pairKey(a, b);
    if (!map[key]) {
      const names = [a, b].slice().sort();
      map[key] = { a: names[0], b: names[1], together: 0, aWins: 0, bWins: 0, events: [] };
    }
    const pair = map[key];
    pair.together += 1;
    if (winner === pair.a) pair.aWins += 1;
    if (winner === pair.b) pair.bWins += 1;
    pair.events.push({
      date: match && match.date,
      id: match && match.id,
      winner: winner || null,
      game: match && match.game
    });
    return pair;
  }

  function pairWinnerFromScores(gameId, scoreA, scoreB, nameA, nameB) {
    if (scoreA === scoreB) return null;
    const low = isWinLow(gameId);
    if (low) return scoreA < scoreB ? nameA : nameB;
    return scoreA > scoreB ? nameA : nameB;
  }

  function collectPairFinishes(history, options) {
    const map = {};
    const completed = options && options.isCompleted ? options.isCompleted : function () { return true; };
    (history || []).forEach((match) => {
      if (!completed(match) || !match || !match.totals) return;
      const names = Object.keys(match.totals).filter(Boolean);
      for (let i = 0; i < names.length; i += 1) {
        for (let j = i + 1; j < names.length; j += 1) {
          const a = names[i];
          const b = names[j];
          const winner = pairWinnerFromScores(match.game, match.totals[a], match.totals[b], a, b);
          addPairFinish(map, a, b, winner, match);
        }
      }
    });
    return map;
  }

  // Head-to-head is who finished ahead in a shared completed match, not who
  // took the night. Ties do not move the count. Names stay alphabetical on the
  // pair so aWins always belongs to pair.a.
  function headToHeadLead(pair) {
    if (!pair) return { leader: '', leaderWins: 0, trailerWins: 0, even: true, text: 'Even', together: 0, ties: 0, scoreline: '' };
    const aWins = Number(pair.aWins) || 0;
    const bWins = Number(pair.bWins) || 0;
    const together = Number(pair.together) || 0;
    const ties = Math.max(0, together - aWins - bWins);
    const even = aWins === bWins;
    const leader = even ? '' : (aWins > bWins ? pair.a : pair.b);
    const leaderWins = Math.max(aWins, bWins);
    const trailerWins = Math.min(aWins, bWins);
    const scoreline = `${pair.a} ${aWins} · ${pair.b} ${bWins}${ties ? ` · Tied ${ties}` : ''}`;
    return {
      leader,
      leaderWins,
      trailerWins,
      even,
      together,
      ties,
      scoreline,
      text: even ? 'Even' : `${leader} leads ${leaderWins}-${trailerWins}`
    };
  }

  function summarizeRivalries(pairMap, minTogether) {
    const floor = minTogether == null ? 5 : minTogether;
    return Object.values(pairMap || {}).filter((pair) => pair.together >= floor).map((pair) => {
      const lead = headToHeadLead(pair);
      const ordered = pair.events.slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
      const recent = ordered[0];
      let streakWinner = recent && recent.winner || null;
      let streak = 0;
      for (const ev of ordered) {
        if (!streakWinner || ev.winner !== streakWinner) break;
        streak += 1;
      }
      return Object.assign({}, pair, lead, {
        edgePlayer: lead.even ? 'Even' : lead.leader,
        edgePct: pair.together ? Math.round(lead.leaderWins / pair.together * 100) : 0,
        recent,
        streakWinner,
        streak
      });
    });
  }

  function isCompletedMatch(match, scorebook) {
    if (scorebook && typeof scorebook.isCompletedHistoryMatch === 'function') {
      return scorebook.isCompletedHistoryMatch(match);
    }
    return !!(match && match.completed !== false);
  }

  function isAssistedMatch(match, scorebook) {
    if (scorebook && typeof scorebook.isAssistedMatch === 'function') {
      return scorebook.isAssistedMatch(match);
    }
    return !!(match && match.assistedMatch);
  }

  function shouldShowResume(match, scorebook) {
    return !isCompletedMatch(match, scorebook);
  }

  function scoringRoundCount(match, scorebook) {
    if (scorebook && typeof scorebook.scoringRoundCount === 'function') {
      return scorebook.scoringRoundCount(match && match.rounds);
    }
    return (match && match.rounds || []).filter((round) => round && !round.hailMaryBonus).length;
  }

  function throughRound(match, scorebook) {
    const played = scoringRoundCount(match, scorebook);
    if (played) return played;
    const current = Number(match && match.currentRound) || 0;
    return current > 0 ? current - 1 : 0;
  }

  function matchHasComebackData(match) {
    return (match && match.rounds || []).some((round) => {
      if (!round || !round.comeback) return false;
      return Object.keys(round.comeback).some((name) => Number(round.comeback[name]));
    });
  }

  function shouldShowComebackStats(history) {
    return (history || []).some(matchHasComebackData);
  }

  // Biggest comeback is ranked inside each game. A Canasta deficit
  // does not erase a Wizard comeback. Each row keeps that game's points.
  // Turbo extras stay behind shouldShowComebackStats. This one does not.
  function biggestComebacksByGame(history, helpers) {
    const book = helpers && helpers.scorebook;
    const configs = (helpers && helpers.configs) || {};
    const byGame = new Map();
    (history || []).forEach((match) => {
      if (!match) return;
      // Same nights main scores: any saved round history. A full-game gate
      // hid every short night in the records book, so the row stayed empty.
      const rounds = (match.rounds || []).filter((round) => {
        if (!round || round.hailMaryBonus) return false;
        if (book && typeof book.isSyntheticAdjustmentRound === 'function' && book.isSyntheticAdjustmentRound(round)) return false;
        return true;
      });
      if (rounds.length < 2 || typeof helpers.sortPlayersByTotal !== 'function') return;
      const cfg = configs[match.game] || { winLow: match.game === 'Five Crowns' || match.game === 'Beat the Heat' };
      const roster = typeof helpers.getDisplayPlayers === 'function'
        ? helpers.getDisplayPlayers(match)
        : (match.originalRoster || Object.keys(match.totals || {}));
      const players = (roster || []).filter((name) => name && match.totals && match.totals[name] !== undefined);
      if (players.length < 2) return;
      const winners = (match.winners || []).filter((name) => players.includes(name));
      if (!winners.length) return;
      const half = Math.max(1, Math.floor(rounds.length / 2));
      const totals = {};
      players.forEach((name) => { totals[name] = 0; });
      rounds.slice(0, half).forEach((round) => {
        Object.entries(round.scores || {}).forEach(([name, score]) => {
          if (totals[name] === undefined || (round.joinBonus && round.joinBonus[name])) return;
          totals[name] += Number(score) || 0;
        });
      });
      const sorted = helpers.sortPlayersByTotal(players, totals, cfg);
      if (!sorted.length) return;
      const lastScore = totals[sorted[sorted.length - 1]];
      const leaderScore = totals[sorted[0]];
      const lastNames = players.filter((name) => totals[name] === lastScore);
      const groups = [];
      const claimed = new Set();
      const sides = match.handFoot && Array.isArray(match.handFoot.sides) ? match.handFoot.sides : [];
      sides.forEach((side) => {
        const members = (side && side.members || []).filter((name) => winners.includes(name) && lastNames.includes(name));
        if (members.length < 2) return;
        members.forEach((name) => claimed.add(name));
        groups.push(members);
      });
      winners.forEach((name) => {
        if (!claimed.has(name) && lastNames.includes(name)) groups.push([name]);
      });
      groups.forEach((members) => {
        const name = members[0];
        const deficit = cfg.winLow ? (totals[name] - leaderScore) : (leaderScore - totals[name]);
        if (!(deficit > 0)) return;
        const row = {
          player: name,
          value: deficit,
          game: match.game,
          date: match.date,
          id: match.id,
          label: `Last at halfway, won ${shownGameName(match.game)}`
        };
        if (members.length > 1) {
          row.ties = members.map((player) => ({player, value: deficit}));
        }
        const current = byGame.get(match.game);
        if (!current || deficit > current.value) byGame.set(match.game, row);
      });
    });
    const order = GAMES.map((game) => game.id);
    return [...byGame.values()].sort((left, right) => {
      const leftAt = order.indexOf(left.game);
      const rightAt = order.indexOf(right.game);
      return (leftAt < 0 ? order.length : leftAt) - (rightAt < 0 ? order.length : rightAt);
    });
  }

  function biggestSingleGameComeback(history, helpers) {
    const rows = biggestComebacksByGame(history, helpers);
    return rows.length === 1 ? rows[0] : null;
  }

  function shownGameName(id) {
    const api = gamesApi();
    if (api && typeof api.displayName === 'function') {
      const named = api.displayName(id);
      if (named && named !== 'Unknown') return named;
    }
    const game = GAMES.find((item) => item.id === id);
    return (game && game.title) || id || '';
  }

  function publicGamePhrase(text) {
    const raw = String(text || '');
    if (!raw) return '';
    const exact = shownGameName(raw);
    if (exact && exact !== raw) return exact;
    return raw
      .split('Hand and Foot').join(shownGameName('Hand and Foot'))
      .split('Flip 7 Vengeance').join(shownGameName('Flip 7 Vengeance'));
  }

  function nightStandings(match, helpers, shown) {
    const cfg = helpers.configs[match.game];
    if (!cfg) return [];
    const retiredSet = new Set((match.retired || []).filter(Boolean));
    const source = typeof helpers.getRecordedPlayers === 'function'
      ? helpers.getRecordedPlayers(match)
      : (helpers.getDisplayPlayers(match) || []);
    // Always drop departed seats before ranking so places stay 1..n among finishers only.
    const recorded = (source || []).filter((name) => name && !retiredSet.has(name));
    const sorted = helpers.sortPlayersByTotal(recorded, match.totals || {}, cfg)
      .filter((name) => name && !retiredSet.has(name));
    const team = helpers.scorebook && typeof helpers.scorebook.canastaTeamPlaces === 'function'
      ? helpers.scorebook.canastaTeamPlaces(match, sorted)
      : null;
    const places = team ? team.places : helpers.competitionPlaces(sorted, match.totals || {});
    const finishOrder = team ? team.ordered.filter((name) => sorted.includes(name)) : sorted;
    // A card shows winners only when the game counts. Callers pass the winners they show.
    const winners = shown && Array.isArray(shown.winners) ? shown.winners : eligibleWinners(match, {
      scorebook: helpers && helpers.scorebook,
      recordedPlayers: helpers && (helpers.getDisplayPlayers || helpers.getRecordedPlayers)
    });
    const ranked = !(shown && shown.noPlaces);
    const finishers = finishOrder.map((name) => ({
      name,
      score: match.totals ? match.totals[name] : undefined,
      place: ranked ? places[name] : null,
      isWinner: winners.includes(name),
      retired: false,
      leftEarly: false
    }));
    const leftEarly = (match.retired || []).filter(Boolean).map((name) => ({
      name,
      score: match.totals ? match.totals[name] : undefined,
      place: null,
      isWinner: false,
      retired: true,
      leftEarly: true
    }));
    return finishers.concat(leftEarly);
  }

  function nightPodium(match, helpers) {
    const incomplete = !isCompletedMatch(match, helpers && helpers.scorebook);
    if (incomplete) return { incomplete: true, places: [] };
    const book = helpers && helpers.scorebook;
    const status = book && typeof book.gameStatus === 'function' ? book.gameStatus(match) : null;
    if (status && status.noResult) return { incomplete: false, places: [] };
    const shown = status && !status.showsWinners ? {winners: []} : undefined;
    const grouped = new Map();
    nightStandings(match, helpers, shown).forEach((row) => {
      const place = Number(row.place);
      if (!Number.isFinite(place) || place < 1 || place > 3) return;
      if (!grouped.has(place)) grouped.set(place, []);
      grouped.get(place).push({
        name: row.name,
        score: row.score,
        retired: !!row.retired,
        isWinner: !!row.isWinner
      });
    });
    return {
      incomplete: false,
      places: [...grouped.keys()].sort((a, b) => a - b).map((place) => ({
        place,
        people: grouped.get(place)
      }))
    };
  }

  function winnerText(winners, standings) {
    const fromList = (standings || []).filter((row) => row.isWinner).map((row) => row.name);
    const names = fromList.length ? fromList : (winners || []).filter(Boolean);
    if (!names.length) return '';
    if (names.length === 1) return `${names[0]} won`;
    return `${formatTiedNames(names.map((name) => ({ player: name })))} won`;
  }

  function nightCardModel(match, helpers) {
    const scorebook = helpers.scorebook;
    const incomplete = !isCompletedMatch(match, scorebook);
    const assisted = isAssistedMatch(match, scorebook);
    const endedEarlyLabel = scorebook && typeof scorebook.endedEarlyLabel === 'function'
      ? scorebook.endedEarlyLabel(match)
      : '';
    const endedEarly = !!endedEarlyLabel;
    const status = scorebook && typeof scorebook.gameStatus === 'function' ? scorebook.gameStatus(match) : null;
    // An uncounted or zero-round game never names a winner, here or in Recent results.
    const showsWinners = !incomplete && (!status || status.showsWinners);
    const winners = showsWinners ? eligibleWinners(match, {
      scorebook: scorebook,
      recordedPlayers: helpers && (helpers.getDisplayPlayers || helpers.getRecordedPlayers)
    }) : [];
    const rounds = scoringRoundCount(match, scorebook);
    const standings = nightStandings(match, helpers, {winners, noPlaces: !!status && status.noResult});
    const teamStandings = (() => {
      if (match.game !== 'Hand and Foot' || !match.handFoot || match.handFoot.format !== 'teams' || !Array.isArray(match.handFoot.sides) || match.handFoot.sides.length < 2) return null;
      const sides = match.handFoot.sides
        .map((s) => (Array.isArray(s) ? s.slice() : (Array.isArray(s && s.members) ? s.members.slice() : [])))
        .filter((m) => m.length);
      if (sides.length < 2) return null;
      const winSet = new Set(winners || []);
      const rows = sides.map((members) => {
        const score = Number(match.totals && match.totals[members[0]] != null ? match.totals[members[0]] : 0);
        const label = members.length <= 2 ? members.join(' & ') : `${members.slice(0, -1).join(', ')} & ${members[members.length - 1]}`;
        return {
          members,
          name: label,
          score,
          isWinner: members.some((m) => winSet.has(m))
        };
      }).sort((a, b) => b.score - a.score);
      rows.forEach((row, idx) => {
        row.place = idx > 0 && rows[idx - 1].score === row.score ? rows[idx - 1].place : idx + 1;
      });
      return rows;
    })();
    const substitutions = Array.isArray(match.substitutions) ? match.substitutions.filter(Boolean) : [];
    const conceded = !!(match.conceded || match.calledGame);
    return {
      id: match.id,
      game: match.game,
      gameTitle: gameTitle(match.game),
      date: match.date || '',
      evening: eveningLabel(match),
      incomplete,
      endedEarly,
      endedEarlyLabel,
      conceded,
      substitutions,
      countOverride: match.countResult === true || match.countOverride === true,
      counted: status ? status.counted : true,
      countLabel: status ? status.countLabel : '',
      noWinnerText: status ? status.noWinnerText : '',
      countAction: status ? status.countAction : '',
      showCountToggle: !incomplete && scorebook && typeof scorebook.showCountResult === 'function'
        ? scorebook.showCountResult(match)
        : (!incomplete && !!endedEarlyLabel),
      assisted,
      retired: (match.retired || []).filter(Boolean),
      throughRound: throughRound(match, scorebook),
      rounds,
      winners,
      winnerText: incomplete || !showsWinners ? '' : winnerText(winners, standings),
      standings,
      teamStandings,
      showResume: shouldShowResume(match, scorebook),
      showScorecard: true,
      showFinal: !incomplete
    };
  }

  function totalsThrough(match, endIndex, helpers) {
    const totals = {};
    const roster = helpers.getDisplayPlayers(match);
    roster.forEach((name) => { totals[name] = 0; });
    (match.rounds || []).slice(0, endIndex).forEach((round) => {
      Object.entries(round && round.scores || {}).forEach(([name, score]) => {
        if (totals[name] === undefined) return;
        if (round.joinBonus && round.joinBonus[name]) return;
        totals[name] += Number(score) || 0;
        if (round.comeback && round.comeback[name]) totals[name] += Number(round.comeback[name]) || 0;
      });
    });
    return totals;
  }

  function placeOf(match, totals, player, helpers) {
    const cfg = helpers.configs[match.game];
    if (!cfg) return 0;
    const roster = Object.keys(totals);
    const sorted = helpers.sortPlayersByTotal(roster, totals, cfg);
    const places = helpers.competitionPlaces(sorted, totals);
    return places[player] || 0;
  }

  // Places gained are the standings change on the spin itself. A later win is
  // not credited to the Life Preserver.
  function lifePreserverEvents(history, helpers) {
    const events = [];
    (history || []).forEach((match) => {
      if (!match || !Array.isArray(match.rounds)) return;
      (match.rounds || []).forEach((round, index) => {
        if (!round || !round.hailMaryBonus) return;
        Object.entries(round.scores || {}).forEach(([player, raw]) => {
          const adjustment = Number(raw) || 0;
          const beforeTotals = totalsThrough(match, index, helpers);
          const afterTotals = Object.assign({}, beforeTotals);
          if (afterTotals[player] === undefined) afterTotals[player] = 0;
          afterTotals[player] += adjustment;
          const placeBefore = placeOf(match, beforeTotals, player, helpers);
          const placeAfter = placeOf(match, afterTotals, player, helpers);
          events.push({
            player,
            adjustment,
            placeBefore,
            placeAfter,
            placesGained: placeBefore && placeAfter ? placeBefore - placeAfter : 0,
            game: match.game,
            date: match.date,
            id: match.id
          });
        });
      });
    });
    return events;
  }

  function lifePreserverSummary(events) {
    const byKey = {};
    (events || []).forEach((event) => {
      const key = `${event.player}|||${event.game}`;
      if (!byKey[key]) {
        byKey[key] = { player: event.player, game: event.game, spins: 0, adjustment: 0, placesGained: 0 };
      }
      const row = byKey[key];
      row.spins += 1;
      row.adjustment += event.adjustment;
      row.placesGained += event.placesGained;
    });
    return Object.values(byKey).sort((a, b) => {
      return b.spins - a.spins
        || Math.abs(b.adjustment) - Math.abs(a.adjustment)
        || String(a.player || '').localeCompare(String(b.player || ''))
        || String(a.game || '').localeCompare(String(b.game || ''));
    });
  }

  function recordMatchesPlayer(record, player) {
    if (!player) return true;
    if (!record) return false;
    if (record.player === player || record.name === player) return true;
    if (Array.isArray(record.ties) && record.ties.some((row) => row.player === player || row.name === player)) return true;
    if (record.a === player || record.b === player) return true;
    return false;
  }

  function finite(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function formatDisplayNumber(value) {
    if (!finite(value)) return '-';
    if (Number.isInteger(value)) return String(value);
    return (Math.round(Number(value) * 10) / 10).toFixed(1);
  }

  function formatStreakPhrase(streak) {
    const raw = String(streak || '').trim();
    if (!raw || raw === 'New') return '';
    const kind = raw.charAt(0);
    const n = parseInt(raw.slice(1), 10);
    if ((kind !== 'W' && kind !== 'L') || !Number.isFinite(n) || n < 1) return raw;
    if (kind === 'W') return n === 1 ? 'Won the last match' : `Won the last ${n} matches`;
    return n === 1 ? 'Lost the last match' : `Lost the last ${n} matches`;
  }

  function formatStreakTitle(streak) {
    const raw = String(streak || '').trim();
    if (!raw || raw === 'New') return '';
    const kind = raw.charAt(0);
    const n = parseInt(raw.slice(1), 10);
    if ((kind !== 'W' && kind !== 'L') || !Number.isFinite(n) || n < 1) return '';
    if (kind === 'W') return n === 1 ? 'Won the last completed match.' : `Won the last ${n} completed matches.`;
    return n === 1 ? 'Lost the last completed match.' : `Lost the last ${n} completed matches.`;
  }

  function timesWord(count) {
    const n = Math.max(0, Number(count) || 0);
    if (n === 1) return 'once';
    if (n === 2) return 'twice';
    return `${n} times`;
  }

  function formatSpecialChip(kind, count) {
    const n = Math.max(0, Number(count) || 0);
    if (kind === 'whammy') return `Only player to score, ${timesWord(n)}`;
    if (kind === 'nolie') return `Everyone made their bid, ${timesWord(n)}`;
    if (kind === 'cami') return `Everyone missed, ${timesWord(n)}`;
    return '';
  }

  function uniqueNames(list) {
    return [...new Set((list || []).filter(Boolean))];
  }

  function sameNameSet(left, right) {
    if (!left.length || left.length !== right.length) return false;
    const other = new Set(right);
    return left.every((name) => other.has(name));
  }

  function matchResult(winners, losers) {
    const win = uniqueNames(winners);
    const last = uniqueNames(losers);
    const allTied = win.length >= 2 && sameNameSet(win, last);
    const lastTied = !allTied && last.length > 1;
    const skipLoser = allTied || !last.length || sameNameSet(win, last);
    return {
      winners: win,
      losers: last,
      allTied,
      lastTied,
      skipLoser,
      shared: win.length > 1
    };
  }

  function formatVictoryHeadline(result) {
    const row = result || matchResult([], []);
    if (row.allTied) return 'Everyone tied.';
    const names = formatTiedNames(row.winners.map((player) => ({player})));
    if (row.winners.length > 1) return `${names} Tie!`;
    if (row.winners.length === 1) return `${names} Wins!`;
    return '';
  }

  function formatVictoryKicker(result) {
    const row = result || matchResult([], []);
    if (row.allTied) return 'Shared night';
    if (row.winners.length > 1) return 'Tied champions';
    return 'Sunset champion';
  }

  function formatLoserHeadline(result) {
    const row = result || matchResult([], []);
    if (row.skipLoser) return '';
    const names = formatTiedNames(row.losers.map((player) => ({player})));
    if (row.lastTied) return `${names} share last.`;
    if (row.losers.length === 1) return `${names} loses.`;
    return '';
  }

  function formatLoserKicker(result) {
    const row = result || matchResult([], []);
    if (row.skipLoser) return '';
    return row.lastTied ? 'Shared low tide' : 'Low tide';
  }

  function formatLoserSub(result) {
    const row = result || matchResult([], []);
    if (row.skipLoser) return '';
    return row.lastTied ? 'Last place is tied.' : 'The tide went out on this one.';
  }

  const CAREER_WIN_RULE = [
    'One counting rule for wins, win %, win streak, and games played.',
    'A finished night counts. An ended-early or needs-review night counts only after Count partial result. A paused night, or a game with no scored rounds, does not.',
    'A counted partial result never sets a best or worst final score.',
    'A night that used the Back Porch Wheel still counts for wins and games. It sits out best and worst final scores.',
    'Every tied winner gets a win.',
    'A player marked left early keeps their scores, but is never a winner, even if their total would otherwise win.',
    'If that leaves no stored winner, the remaining finishers’ scores decide the winner(s).'
  ].join(' ');

  const CARD_FACES = {
    five: './assets/cards/five-crowns.webp',
    '818': './assets/cards/818.webp',
    wizard: './assets/cards/wizard.webp',
    flip7: './assets/cards/flip7.webp',
    heat: './assets/cards/beat-the-heat.webp',
    canasta: './assets/cards/canasta.webp',
    rook: './assets/cards/rook.webp'
  };

  function gamesApi() {
    if (root.BPGGames) return root.BPGGames;
    try { return require('./game-registry.js'); } catch (error) { return null; }
  }

  function gameThumbnailSrc(id) {
    const api = gamesApi();
    if (api && typeof api.thumbnailSrc === 'function') return api.thumbnailSrc(id) || '';
    const art = (gameMeta(id) || {}).art;
    return CARD_FACES[art] || '';
  }

  function gameThumbnailHtml(id, className) {
    const src = gameThumbnailSrc(id);
    if (!src) return '';
    return `<img class="${className || 's2-game-thumb'}" src="${src}" alt="" draggable="false">`;
  }

  function leftEarlyNames(match) {
    return uniqueNames(match && match.retired);
  }

  function matchSitters(match, options) {
    const totals = match && match.totals && typeof match.totals === 'object' ? match.totals : {};
    let names = [];
    if (options && typeof options.recordedPlayers === 'function') {
      names = uniqueNames(options.recordedPlayers(match));
    } else if (Array.isArray(match && match.originalRoster) && match.originalRoster.length) {
      names = uniqueNames(match.originalRoster);
    } else {
      names = uniqueNames(Object.keys(totals));
    }
    leftEarlyNames(match).forEach((name) => {
      if (!names.includes(name)) names.push(name);
    });
    return names.filter((name) => totals[name] !== undefined);
  }

  function careerShape(match, options) {
    const gameScope = options && options.gameScope;
    const known = new Set(GAMES.map((game) => game.id));
    return {
      hasTotals: !!(match && match.totals && typeof match.totals === 'object'),
      hasRounds: Array.isArray(match && match.rounds) && match.rounds.length > 0,
      knownGame: !!(match && known.has(match.game)),
      inScope: !gameScope || (match && match.game === gameScope)
    };
  }

  function isCareerCountableMatch(match, options) {
    const scorebook = options && options.scorebook;
    const shape = careerShape(match, options);
    const tallies = scorebook && typeof scorebook.countsForTallies === 'function'
      ? scorebook.countsForTallies(match)
      : isCompletedMatch(match, scorebook);
    return !!(tallies && shape.hasTotals && shape.hasRounds && shape.knownGame && shape.inScope);
  }

  function isScoreMagnitudeMatch(match, options) {
    const scorebook = options && options.scorebook;
    const shape = careerShape(match, options);
    const scores = scorebook && typeof scorebook.countsForScoreMagnitude === 'function'
      ? scorebook.countsForScoreMagnitude(match)
      : isCompletedMatch(match, scorebook);
    return !!(scores && shape.hasTotals && shape.hasRounds && shape.knownGame && shape.inScope);
  }

  function gameWinLow(gameId) {
    const api = gamesApi();
    if (api && typeof api.winLow === 'function') return !!api.winLow(gameId);
    return gameId === 'Five Crowns' || gameId === 'Beat the Heat';
  }

  function winnersFromFinishers(match, options) {
    const left = new Set(leftEarlyNames(match));
    const totals = (match && match.totals) || {};
    const finishers = matchSitters(match, options).filter((name) => !left.has(name));
    if (!finishers.length) return [];
    const winLow = gameWinLow(match && match.game);
    const scores = finishers.map((name) => Number(totals[name]) || 0);
    const target = winLow ? Math.min.apply(null, scores) : Math.max.apply(null, scores);
    return finishers.filter((name) => (Number(totals[name]) || 0) === target);
  }

  function withCanastaPartners(match, names) {
    const sides = match && match.handFoot && Array.isArray(match.handFoot.sides) ? match.handFoot.sides : [];
    const left = new Set(leftEarlyNames(match));
    const out = names.slice();
    names.forEach((name) => {
      sides.forEach((side) => {
        const members = (side && side.members || []).filter(Boolean);
        if (!members.includes(name)) return;
        members.forEach((member) => {
          if (left.has(member) || out.includes(member)) return;
          out.push(member);
        });
      });
    });
    return out;
  }

  function eligibleWinners(match, options) {
    if (!isCompletedMatch(match, options && options.scorebook)) return [];
    const left = new Set(leftEarlyNames(match));
    const stored = uniqueNames(match && match.winners).filter((name) => !left.has(name));
    if (stored.length) return withCanastaPartners(match, stored);
    return withCanastaPartners(match, winnersFromFinishers(match, options));
  }

  function careerEligibleWinners(match, options) {
    if (!isCareerCountableMatch(match, options)) return [];
    return eligibleWinners(match, options);
  }

  function playerWonMatch(match, name, options) {
    if (!name) return false;
    return careerEligibleWinners(match, options).includes(name);
  }

  function careerWinTally(history, options) {
    const scorebook = options && options.scorebook;
    const gameScope = options && options.gameScope;
    const rows = [];
    const players = {};
    let counted = 0;
    let winSum = 0;
    (history || []).forEach((match) => {
      const completed = isCompletedMatch(match, scorebook);
      const hasTotals = !!(match && match.totals && typeof match.totals === 'object');
      const hasRounds = Array.isArray(match && match.rounds) && match.rounds.length > 0;
      const knownGame = !!(match && GAMES.some((game) => game.id === match.game));
      const inScope = !gameScope || match.game === gameScope;
      const counts = isCareerCountableMatch(match, options);
      const leftEarly = leftEarlyNames(match);
      const storedWinners = uniqueNames(match && match.winners);
      const winners = counts ? careerEligibleWinners(match, options) : [];
      const sitters = counts ? matchSitters(match, options) : [];
      const assisted = isAssistedMatch(match, scorebook);
      if (counts) {
        counted += 1;
        winSum += winners.length;
        sitters.forEach((name) => {
          if (!players[name]) players[name] = {name, wins: 0, games: 0};
          players[name].games += 1;
          if (winners.includes(name)) players[name].wins += 1;
        });
      }
      let reason = 'counted';
      if (!inScope) reason = 'other-game';
      else if (!completed) reason = 'unfinished';
      else if (!hasRounds) reason = 'no-rounds';
      else if (!hasTotals) reason = 'no-totals';
      else if (!knownGame) reason = 'unknown-game';
      else if (!counts) reason = 'not-counted';
      rows.push({
        id: match && match.id,
        game: match && match.game,
        date: match && match.date,
        totals: match && match.totals ? {...match.totals} : null,
        winners,
        storedWinners,
        leftEarly,
        sitters,
        tied: winners.length > 1,
        assisted,
        completed,
        counts,
        reason,
        winnersCorrected: counts && storedWinners.some((name) => leftEarly.includes(name))
      });
    });
    return {counted, winSum, rows, players, rule: CAREER_WIN_RULE};
  }

  const _careerTallyCache = new WeakMap();
  function playerCareerStats(history, options) {
    const opts = options || {};
    let tally = null;
    if (Array.isArray(history)) {
      const sb = opts.scorebook;
      const legacyFlag = sb && typeof sb.legacyReviewAppliedNow === 'function' ? (sb.legacyReviewAppliedNow() ? 1 : 0) : 0;
      const scope = opts.gameScope || '';
      const key = `${history.length}|${history[0] && history[0].id || ''}|${history[history.length - 1] && history[history.length - 1].id || ''}|${scope}|${legacyFlag}`;
      let bucket = _careerTallyCache.get(history);
      if (!bucket) {
        bucket = new Map();
        _careerTallyCache.set(history, bucket);
      }
      const hit = bucket.get(key);
      if (hit && hit.recordedPlayers === opts.recordedPlayers) {
        tally = hit.tally;
      } else {
        tally = careerWinTally(history, opts);
        if (bucket.size > 16) bucket.clear();
        bucket.set(key, { recordedPlayers: opts.recordedPlayers, tally });
      }
    } else {
      tally = careerWinTally(history, opts);
    }
    const player = opts.player;
    if (player) {
      const row = tally.players[player] || {name: player, wins: 0, games: 0};
      return {name: row.name, wins: row.wins, games: row.games, tally};
    }
    return {byPlayer: tally.players, tally};
  }

  function formatTiedRecordAlert(players, label, score) {
    const names = formatTiedNames(uniqueNames(players).map((player) => ({player})));
    if (!names || !label) return '';
    const shown = String(score);
    if (uniqueNames(players).length > 1) return `${names} tied for the ${label} (${shown})`;
    return `${names} set a new ${label} (${shown})`;
  }

  function collectRecordAlerts(match, hall, options) {
    const scorebook = options && options.scorebook;
    if (scorebook && typeof scorebook.countsForScoreMagnitude === 'function' && !scorebook.countsForScoreMagnitude(match)) {
      return [];
    }
    const left = new Set(leftEarlyNames(match));
    const r = hall || {};
    const recorded = matchSitters(match, options).filter((name) => !left.has(name));
    const groups = [];
    const add = (key, label, score, player) => {
      let group = groups.find((row) => row.key === key && row.score === score);
      if (!group) {
        group = {key, label, score, players: []};
        groups.push(group);
      }
      if (!group.players.includes(player)) group.players.push(player);
    };
    recorded.forEach((player) => {
      const score = match && match.totals ? match.totals[player] : undefined;
      if (score == null) return;
      if (match.game === 'Five Crowns' && r['Five Crowns'] && score < r['Five Crowns'].bestScore && r['Five Crowns'].bestScore !== Infinity) {
        add('fc-low', 'lowest Five Crowns score', score, player);
      }
      if (match.game === 'Beat the Heat' && r['Beat the Heat'] && score < r['Beat the Heat'].bestScore && r['Beat the Heat'].bestScore !== Infinity) {
        add('heat-low', 'lowest Beat the Heat score', `${score} heat`, player);
      }
      if (match.game === 'Wizard' && r.Wizard) {
        const playerCount = options && options.wizardPlayerCount;
        const bucket = playerCount ? r.Wizard.bestScoreByPlayerCount && r.Wizard.bestScoreByPlayerCount[playerCount] : null;
        if (bucket && score > bucket.bestScore && bucket.bestScore !== -Infinity) {
          add(`wizard-${playerCount}`, `${playerCount}-player Wizard high score`, score, player);
        }
      }
      if (match.game === '818' && r['818'] && score > r['818'].bestScore && r['818'].bestScore !== -Infinity) {
        add('e818-high', 'highest 818 score', score, player);
      }
      if (match.game === 'Flip 7 Vengeance' && r['Flip 7 Vengeance'] && score > r['Flip 7 Vengeance'].bestScore && r['Flip 7 Vengeance'].bestScore !== -Infinity) {
        add('flip7-high', 'highest Flip 7 score', score, player);
      }
      if (match.game === 'Rook' && r.Rook && score > r.Rook.bestScore && r.Rook.bestScore !== -Infinity) {
        add('rook-high', 'highest Rook score', score, player);
      }
      if (match.game === 'Hand and Foot' && r['Hand and Foot'] && score > r['Hand and Foot'].bestScore && r['Hand and Foot'].bestScore !== -Infinity) {
        add('hf-high', 'highest Canasta score', score, player);
      }
    });
    return groups.map((row) => formatTiedRecordAlert(row.players, row.label, row.score));
  }

  function scoreLabel(value, unit) {
    if (!finite(value)) return '-';
    const shown = formatDisplayNumber(value);
    if (unit === '%') return `${shown}%`;
    return unit ? `${shown} ${unit}` : shown;
  }

  function formatStatValue(value, label) {
    const text = String(label || '');
    let unit = '';
    if (/\brate\b|exact-bid percentage|exact bid percentage/i.test(text)) unit = '%';
    else if (/steadiest|consistent|variance|deviation|lowest spread|spread/i.test(text)) {
      if (!finite(value)) return '-';
      const shown = Number.isInteger(value) ? String(value) : Number(value).toFixed(1);
      return `${shown} pts per round`;
    }
    else if (/perfect rounds?|zero rounds?|ice-cold rounds?|zero-heat rounds?|rounds? in one (match|game)|most ice-cold rounds/i.test(text)) {
      unit = Number(value) === 1 ? 'round' : 'rounds';
    }
    else if (/\bheat\b/i.test(text) && !/final|round|average|avg/i.test(text)) {
      unit = Number(value) === 1 ? 'heat' : 'heats';
    }
    else if (/\btrick/i.test(text)) unit = Number(value) === 1 ? 'trick' : 'tricks';
    else if (/highest bid made|biggest set/i.test(text)) {
      unit = '';
    }
    else if (/\bbid/i.test(text) && !/exact-bid rate|exact bid percentage|exact rate/i.test(text)) {
      unit = Number(value) === 1 ? 'bid' : 'bids';
    }
    else if (/\bstreak|consecutive|without a win|without last|games without a win/i.test(text)) {
      unit = Number(value) === 1 ? 'match' : 'matches';
    }
    else if (/\bwin\b|wins\b/i.test(text) && !/winning streak|margin of victory/i.test(text)) {
      unit = Number(value) === 1 ? 'win' : 'wins';
    }
    else if (/\bspin/i.test(text)) unit = Number(value) === 1 ? 'spin' : 'spins';
    else if (/comeback extras?/i.test(text)) unit = Number(value) === 1 ? 'extra' : 'extras';
    else if (/\bscore|points|final|margin|lopsided|disaster|coolest|cleanest|avg|average|swing|overbid|underbid|single-?round|single round/i.test(text)
      && !/steadiest|consistent|variance|deviation|spread/i.test(text)) {
      unit = Number(value) === 1 ? 'pt' : 'pts';
    }
    return scoreLabel(value, unit);
  }

  function fullGameEmptyCopy() {
    return 'No full games yet';
  }

  function fullGameNote(extra) {
    const bits = ['Full games only'];
    if (extra) bits.push(extra);
    return bits.join(' · ');
  }

  function isFullGameGatedLabel(label) {
    const text = String(label || '');
    // Anything computed only on isFullGame nights. Cleanest avg can come from short nights.
    return /final score|best game|worst game|coolest final|hottest final|coolest game|hottest game|best \d+-player|closest margin|most lopsided|closest finish|longest match/i.test(text)
      && !/single-?round|single round|perfect rounds|zero rounds|exact|bid|trick/i.test(text);
  }

  function escapeAttr(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;');
  }

  function paneFromView(view) {
    if (view === 'records-nights') return 'nights';
    if (view === 'records-explore' || view === 'records-shame') return 'explore';
    return 'overview';
  }

  function buildShameAwards(data, playerList, wizardBidStats) {
    const games = data.games || {};
    const lastStreak = (playerList || []).filter((p) => (p && p.longestLast || 0) >= 1).slice().sort((a, b) => b.longestLast - a.longestLast)[0] || null;
    const missed = Object.entries(wizardBidStats || {}).map(([player, stats]) => ({
      player,
      value: stats.busted,
      label: `${stats.busted} missed bids`,
      date: 'Career',
      game: 'Wizard'
    })).sort((a, b) => b.value - a.value)[0] || null;
    const list = [
      { id: 'fc-worst-final', record: games['Five Crowns'] && games['Five Crowns'].worstGame, stat: (r) => `${r.value} points` },
      { id: 'fc-worst-round', record: games['Five Crowns'] && games['Five Crowns'].worstRound, stat: (r) => `${r.value} points in one round` },
      { id: 'e818-worst-final', record: games['818'] && games['818'].worstGame, stat: (r) => `${r.value} points` },
      { id: 'heat-worst-final', record: games['Beat the Heat'] && games['Beat the Heat'].worstGame, stat: (r) => `${r.value} heat` },
      { id: 'wizard-missed', record: missed, stat: (r) => r.label },
      { id: 'last-streak', record: lastStreak ? { player: lastStreak.name, value: lastStreak.longestLast, label: `${formatPlural(lastStreak.longestLast, 'straight last-place finish', 'straight last-place finishes')}`, date: 'Career' } : null, stat: (r) => r.label }
    ];
    return list.map((row) => {
      const meta = SHAME_CATALOG.find((item) => item.id === row.id) || { name: row.id, subtitle: '' };
      return Object.assign({}, row, { name: meta.name, subtitle: meta.subtitle, emoji: '' });
    });
  }

  function paint(ctx) {
    const view = ctx.view;
    if (!view) return;
    const table = ctx.table || { history: [] };
    const hidden = view.classList.contains('hidden');
    const pane = ctx.pane || 'overview';
    const scorebook = ctx.scorebook;
    const esc = ctx.escapeHtml;
    const avatar = ctx.getAvatarImg || function () { return ''; };
    if (!table.history.length) {
      view.className = `s2-ledger${hidden ? ' hidden' : ''}`;
      view.innerHTML = recordsEmptyStateHtml(0, ctx.escapeHtml)
        + '<p class="s2-sub s2-records-footer local-storage-statement">Scores and history are saved in this browser on this device.</p>';
      return;
    }
    const hall = ctx.hall;
    const data = ctx.data;
    const helpers = {
      configs: ctx.configs,
      getDisplayPlayers: ctx.getDisplayPlayers,
      getRecordedPlayers: ctx.getRecordedPlayers,
      sortPlayersByTotal: ctx.sortPlayersByTotal,
      competitionPlaces: ctx.competitionPlaces,
      scorebook
    };
    const compact = !!ctx.compact;
    const html = [
      tabsHtml(pane),
      pane === 'overview' ? overviewHtml(hall, data, table, helpers, ctx, compact) : '',
      pane === 'explore' ? exploreHtml(hall, data, table, helpers, ctx, compact) : '',
      pane === 'nights' ? nightsHtml(table.history, helpers, ctx, false, compact) : '',
      '<p class="s2-sub s2-records-footer local-storage-statement">Scores and history are saved in this browser on this device.</p>'
    ].join('');
    view.className = `s2-ledger s2-pane-${pane}${hidden ? ' hidden' : ''}`;
    view.dataset.recordsPane = pane;
    view.innerHTML = html;
  }

  // One useful empty state (bpg2) instead of a table of "No record yet" rows.
  // Unfinished and uncounted games stay under Past nights.
  function recordsEmptyStateHtml(nightCount, esc) {
    const nights = Number(nightCount) || 0;
    const nightsLine = nights
      ? `<p class="s2-records-empty-note">${nights === 1 ? 'Your 1 saved game is' : `Your ${nights} saved games are`} under Past nights. Unfinished and uncounted games never set records.</p>`
      : '';
    const nightsBtn = nights
      ? `<button type="button" class="s2-btn" data-s2-action="show-nights">See Past nights</button>`
      : '';
    return `<section class="s2-panel s2-records-empty" data-records-empty="true">
      <h2>No records yet</h2>
      <p class="s2-records-empty-lead">Records start when a game finishes, or when you count a partial result. Winners, best scores and streaks show up here.</p>
      ${nightsLine}
      <div class="s2-records-empty-actions">
        <button type="button" class="s2-btn s2-btn-primary" data-s2-action="records-start">Start a game</button>
        ${nightsBtn}
      </div>
    </section>`;
  }

  // Records exist once any saved game counts (finished, or a partial result someone chose to count).
  function hasCountedRecords(table, scorebook) {
    const rows = (table && table.history) || [];
    if (!scorebook || typeof scorebook.countsForTallies !== 'function') return rows.length > 0;
    return rows.some((match) => match && scorebook.countsForTallies(match));
  }

  function tabsHtml(pane) {
    const tab = (id, action, label, on) => `<button type="button" class="s2-btn${on ? ' is-on' : ''}" role="tab" aria-selected="${on}" id="${id}" data-s2-action="${action}">${label}</button>`;
    return `<div class="s2-segment" role="tablist" aria-label="Records">
      ${tab('slice2-show-fame', 'show-fame', 'Overview', pane === 'overview')}
      ${tab('slice2-show-shame', 'show-shame', 'Explore<span class="s2-tab-rest"> records</span>', pane === 'explore')}
      ${tab('slice2-show-nights', 'show-nights', 'Past nights', pane === 'nights')}
    </div>`;
  }

  function playerLink(name, esc, avatar) {
    if (!name || name === '-') return esc(name || '');
    return `<button type="button" class="s2-player-link" data-s2-action="open-profile" data-s2-player="${escapeAttr(name)}">${avatar(name, 'avatar-img s2-mini-avatar')}<span class="player-name-label">${esc(name)}</span></button>`;
  }

  function ledgerStat(value, who, note, label) {
    const labeled = label ? ` data-label="${escapeAttr(label)}"` : '';
    const noteHtml = note ? `<em class="s2-unassisted-note">${note}</em>` : '';
    return `<div class="s2-ledger-stat"${labeled}><strong>${value}</strong><small>${who || ''}</small>${noteHtml}</div>`;
  }

  function tiedAtTop(rows) {
    if (!rows || !rows.length) return [];
    const top = rows[0].value;
    return rows.filter((row) => row.value === top);
  }

  function recordHolderText(record, compact) {
    if (!record) return '';
    const ties = record.ties && record.ties.length ? record.ties : [record];
    if (ties.length > 1) {
      if (compact && ties.length > 2) return `${formatTiedNames(ties.slice(0, 2))} + ${ties.length - 2} more`;
      return formatTiedNames(ties);
    }
    const name = record.player || record.name || '';
    if (!record.ties && !record.label) return name ? `${name} · First to achieve` : 'First to achieve';
    return name;
  }

  function overviewHtml(hall, data, table, helpers, ctx, compact) {
    const esc = ctx.escapeHtml;
    const avatar = ctx.getAvatarImg;
    const winLeaders = tiedAtTop(data.allTime && data.allTime.mostWins);
    const rateLeaders = tiedAtTop(data.allTime && data.allTime.bestWinRate);
    const wins = winLeaders[0];
    const rate = rateLeaders[0];
    const streak = data.allTime && data.allTime.longestWinningStreak;
    const headlines = [
      wins ? { kicker: 'Career wins', value: String(wins.value), people: winLeaders, sub: wins.label || `${wins.value} wins` } : null,
      rate ? { kicker: 'Win rate', value: finite(rate.value) ? `${rate.value}%` : '-', people: rateLeaders, sub: formatWinRateDenom(rate.wins != null ? rate.wins : rate.value, rate.games) || (rate.label || '') } : null,
      streak ? { kicker: 'Win streak', value: `${streak.value}W`, people: streak.ties || [streak], sub: streak.label || 'in a row' } : null
    ].filter(Boolean);
    const rows = visibleRecordGames(table.history).map((game) => {
      const card = hall[game.id] || {};
      const rec = data.games && data.games[game.id];
      const round = rec && rec.bestRound;
      const bestFinal = rec && rec.bestGame;
      const coverage = (data.games && data.games._coverage && data.games._coverage[game.id])
        || (hall._coverage && hall._coverage[game.id]);
      const noUnassisted = !!(coverage && coverage.assisted > 0 && coverage.unassisted === 0);
      const matchValue = noUnassisted
        ? 'No record yet'
        : (bestFinal && finite(bestFinal.value) ? scoreLabel(bestFinal.value, game.unit) : (finite(card.bestScore) ? scoreLabel(card.bestScore, game.unit) : 'No record yet'));
      const matchWho = noUnassisted
        ? ''
        : (bestFinal ? recordHolderText(bestFinal, compact) : (card.bestPlayer && card.bestPlayer !== '-' ? card.bestPlayer : ''));
      const roundValue = round && finite(round.value) ? scoreLabel(round.value, game.unit) : 'No record yet';
      const roundWho = round ? recordHolderText(round, compact) : '';
      const matchNote = '';
      return `<div class="s2-ledger-row">
        <div class="s2-ledger-game">${gameThumbnailHtml(game.id, 's2-ledger-mark s2-game-thumb')}<div><strong>${esc(game.title)}</strong></div></div>
        ${ledgerStat(esc(matchValue), esc(matchWho), matchNote, 'Best final')}
        ${ledgerStat(esc(roundValue), esc(roundWho), '', 'Best round')}
      </div>`;
    }).join('');
    const selectedShame = (data.shameAwards || []).filter((award) => award.record).slice(0, 4);
    const shame = selectedShame.map((award) => shameRow(award, esc, avatar)).join('');
    const pairs = (data.rivalries && (data.rivalries.all || data.rivalries.top)) || [];
    const selectedKey = ctx.pairFilter || '';
    const rival = pairs.find((row) => `${row.a}|${row.b}` === selectedKey) || pairs[0];
    const recent = sortNights(table.history);
    if (!hasCountedRecords(table, ctx.scorebook)) {
      return `<div class="s2-records-pane s2-fame-col s2-overview-layout" data-pane="overview">
      ${recordsEmptyStateHtml(table.history.length, esc)}
      <section class="s2-panel s2-recent-board">
        <div class="s2-panel-head"><h2>Recent results</h2></div>
        ${nightsSplitHtml(recent, helpers, ctx, compact)}
      </section>
    </div>`;
    }
    return `<div class="s2-records-pane s2-fame-col s2-overview-layout" data-pane="overview">
      <section class="s2-panel s2-career">
        <div class="s2-headline">${headlines.map((card) => `<article class="s2-headline-card">
          <small>${esc(card.kicker)}</small>
          <strong>${esc(card.value)}</strong>
          ${(card.people || []).map((row) => playerLink(row.player || row.name, esc, avatar)).join('')}
          <small>${esc(card.sub)}</small>
        </article>`).join('')}</div>
      </section>
      <div class="s2-overview-mid">
        <section class="s2-panel">
          <div class="s2-panel-head"><h2>Hall of Fame</h2><span class="s2-sub">${recordsCountSubtitle(data, table)}</span></div>
          <p class="s2-assisted-note">Best and worst final scores skip games that used the Back Porch Wheel</p>
          <div class="s2-ledger-table">
            <div class="s2-ledger-row is-head"><span>Game</span><span>Best final</span><span>Best round</span></div>
            ${rows}
          </div>
        </section>
        <div class="s2-overview-side">
          <section class="s2-panel s2-shame-panel">
            <div class="s2-panel-head"><h2>Hall of Shame</h2></div>
            ${shame || '<p class="s2-sub">No infamous nights yet.</p>'}
          </section>
          ${rivalCardHtml(rival, pairs, ctx, selectedKey)}
        </div>
      </div>
      ${canastaEventSection(table.history, esc)}
      ${careerCardsHtml(data.playerCards, esc, avatar, table.history)}
      <section class="s2-panel s2-recent-board">
        <div class="s2-panel-head"><h2>Recent results</h2></div>
        ${nightsSplitHtml(recent, helpers, ctx, compact)}
      </section>
    </div>`;
  }

  function canastaEventSection(history, esc) {
    const hasCanasta = (history || []).some((match) => match && (match.game === 'Hand and Foot' || match.game === 'Canasta' || match.name === 'Hand and Foot'));
    const leaders = hasCanasta && root.BPGHandFoot && typeof root.BPGHandFoot.eventLeaders === 'function'
      ? root.BPGHandFoot.eventLeaders(history)
      : null;
    if (!leaders) return '';
    const rows = [
      statLine('Got the 22', leaders.got22, esc),
      statLine('Went out', leaders.wentOut, esc),
      statLine('Cards left', leaders.cardsLeft, esc)
    ].join('');
    return `<section class="s2-panel s2-canasta-events" data-canasta-events="overview">
      <div class="s2-panel-head"><h2>Canasta</h2></div>
      <div class="s2-book">${rows}</div>
    </section>`;
  }

  function careerCanastaLine(history, player, esc) {
    const events = root.BPGHandFoot && typeof root.BPGHandFoot.playerEventTotals === 'function'
      ? root.BPGHandFoot.playerEventTotals(history, player)
      : null;
    if (!events || !events.rounds) return '';
    return `<p class="s2-canasta-events" data-canasta-events="career"><span>Got the 22 ${esc(String(events.got22))}</span><span>Went out ${esc(String(events.wentOut))}</span><span>Cards left ${esc(String(events.cardsLeft))}</span></p>`;
  }

  function careerCardsHtml(cards, esc, avatar, history) {
    const list = cards || [];
    if (!list.length) return '';
    const body = list.map((card) => {
      const bests = (card.bests || []).map((row) => {
        const best = row.best && finite(row.best.value) ? row.best.value : '—';
        const worst = row.worst && finite(row.worst.value) ? row.worst.value : '—';
        return `<div class="s2-career-line"><span>${esc(publicGamePhrase(row.name))}</span><span>Best ${esc(String(best))} · Worst ${esc(String(worst))}</span></div>`;
      }).join('');
      return `<article class="s2-career-card">
        <h3>${playerLink(card.player, esc, avatar)}</h3>
        <p>${esc(formatWinsGames(card.wins, card.games) || '')} · ${esc(String(card.winRate))}%</p>
        <p>Most played ${esc(publicGamePhrase(card.favorite))}</p>
        <p>Current streak ${esc(String(card.currentStreak || ''))}</p>
        <p>Best type ${esc(publicGamePhrase(card.bestGameType))}</p>
        <p>Nemesis game ${esc(publicGamePhrase(card.nemesisGame))}</p>
        <p>${esc(card.trend || '')}</p>
        ${careerCanastaLine(history, card.player, esc)}
        ${bests}
      </article>`;
    }).join('');
    return `<section class="s2-panel s2-career-cards" id="records-player-cards">
      <div class="s2-panel-head"><h2>Player career cards</h2></div>
      <div class="s2-career-grid">${body}</div>
    </section>`;
  }

  function shameRow(award, esc, avatar) {
    const record = award.record;
    if (!record) return '';
    const detail = typeof award.stat === 'function' ? award.stat(record) : (record.label || '');
    const rightScore = formatStatValue(record.value, award.name);
    const repeatsScore = detail && record.value != null && /^\s*-?\d+(?:\.\d+)?\s*(?:points?|pts?|heat)(?:\s+in\s+one\s+round)?\s*$/i.test(String(detail));
    const sub = award.subtitle ? `<em class="s2-shame-sub">${esc(award.subtitle)}</em>` : '';
    const detailHtml = detail && !repeatsScore ? `<p>${esc(detail)}</p>` : '';
    return `<article class="s2-shame-row">
      ${avatar(record.player || '', 'avatar-img s2-mini-avatar')}
      <div>
        <b>${esc(award.name)}</b>
        ${sub}
        ${detailHtml}
        <small>${esc(recordHolderText(record))}</small>
      </div>
      <strong>${esc(rightScore)}</strong>
    </article>`;
  }


  function recordsCountSubtitle(data, table) {
    const completed = (data && data.completed) ? data.completed.length : 0;
    const nights = table && Array.isArray(table.history) ? table.history.length : completed;
    const completedLabel = formatCompletedMatches(completed);
    if (nights > completed) return `${completedLabel} · ${nights} nights saved`;
    return completedLabel;
  }

  function exploreHtml(hall, data, table, helpers, ctx, compact) {
    const esc = ctx.escapeHtml;
    if (!hasCountedRecords(table, ctx.scorebook)) {
      return `<div class="s2-records-pane" data-pane="explore">${recordsEmptyStateHtml(table.history.length, esc)}</div>`;
    }
    const avatar = ctx.getAvatarImg;
    const gameFilter = ctx.gameFilter || '';
    const playerFilter = ctx.playerFilter || '';
    const players = Array.from(new Set((data.playerCards || []).map((card) => card.player).concat(
      (data.allTime && data.allTime.mostGames || []).map((row) => row.player)
    ))).filter(Boolean).sort();
    const gameOptions = ['<option value="">All games</option>'].concat(visibleRecordGames(table.history).map((game) => {
      const selected = gameFilter === game.id ? ' selected' : '';
      return `<option value="${escapeAttr(game.id)}"${selected}>${esc(game.title)}</option>`;
    })).join('');
    const playerOptions = ['<option value="">All players</option>'].concat(players.map((name) => {
      const selected = playerFilter === name ? ' selected' : '';
      return `<option value="${escapeAttr(name)}"${selected}>${esc(name)}</option>`;
    })).join('');
    const lpEvents = lifePreserverEvents(table.history, helpers);
    const lpRows = lifePreserverSummary(lpEvents);
    const side = [
      exploreLeaders(data, playerFilter, esc, avatar),
      exploreDrama(data, playerFilter, esc),
      exploreBids(data, hall, gameFilter, playerFilter, esc),
      exploreStreaks(data, playerFilter, esc),
      lpRows.length ? exploreLifePreserver(lpRows, playerFilter, esc) : '',
      exploreShame(data, playerFilter, esc, avatar),
      exploreRivalries(data, playerFilter, esc, avatar, compact),
      explorePlayers(data, playerFilter, esc, avatar)
    ].filter(Boolean).join('');
    const games = explorePerGame(data, table.history, gameFilter, playerFilter, esc);
    const flip7='Flip 7 Vengeance';
    const spotlightRows = [
      [flip7, 'Highest Flip 7 final score', data.games?.[flip7]?.bestGame],
      ['Wizard', 'Wizard wins', (data.gameWinLeaders?.Wizard||[])
        .filter(row=>!playerFilter||row.player===playerFilter)
        .reduce((best,row)=>keepBestWithTies(best,row,(next,current)=>next.value>current.value),null)],
      ['Five Crowns', 'Highest Five Crowns round', data.games?.['Five Crowns']?.worstRound]
    ].filter(([id,,record])=>record&&(!gameFilter||gameFilter===id)&&(!playerFilter||recordMatchesPlayer(record,playerFilter)));
    const spotlight=listBlock('Standout records',spotlightRows.map(([,label,record])=>statLine(label,record,esc,'',playerFilter)));
    return `<div class="s2-records-pane s2-shame-col s2-explore-col" data-pane="explore">
      <section class="s2-panel">
        <div class="s2-panel-head"><h2>Explore records</h2><span class="s2-sub">${recordsCountSubtitle(data, table)}</span></div>
        <div class="s2-records-filters">
          <label>Game <select id="s2-records-game" class="bp-select" data-s2-action="filter-game">${gameOptions}</select></label>
          <label>Player <select id="s2-records-player" class="bp-select" data-s2-action="filter-player">${playerOptions}</select></label>
        </div>
      </section>
      <div class="s2-explore-grid">${spotlight}${games}<div class="s2-explore-side">${side}</div></div>
    </div>`;
  }

  function rowIf(show, html) {
    return show ? html : '';
  }

  function statLine(label, record, esc, note, playerFilter) {
    if (playerFilter && !recordMatchesPlayer(record, playerFilter)) return '';
    const gated = isFullGameGatedLabel(label);
    const noteText = (() => {
      if (note === 'No games without the Wheel yet') return gated ? fullGameNote('Only games without the Wheel') : note;
      if (gated && note === 'Only games without the Wheel') return fullGameNote(note);
      if (gated && !note) return 'Full games only';
      return note || '';
    })();
    if (!record) {
      let empty = 'No qualifying history';
      if (note === 'No games without the Wheel yet') empty = 'No games without the Wheel yet';
      else if (gated) empty = fullGameEmptyCopy();
      const noteHtml = noteText ? `<small class="s2-unassisted-note">${esc(noteText)}</small>` : '';
      return `<div class="s2-book-row"><span class="s2-book-label">${esc(label)}</span><span class="s2-book-empty">${esc(empty)}</span>${noteHtml}</div>`;
    }
    const names = recordHolderText(record);
    const extra = record.label || (finite(record.round) ? `R${record.round}` : '');
    const noteHtml = noteText ? `<small class="s2-unassisted-note">${esc(noteText)}</small>` : '';
    return `<div class="s2-book-row">
      <span class="s2-book-label">${esc(label)}</span>
      <strong class="s2-book-value">${esc(formatStatValue(record.value, label))}</strong>
      <span class="s2-book-who">${esc(names)}${extra ? ` · ${esc(extra)}` : ''}${record.date ? ` · ${esc(record.date)}` : ''}</span>
      ${noteHtml}
    </div>`;
  }

  function listBlock(title, rows) {
    const body = rows.filter(Boolean).join('');
    if (!body) return '';
    return `<section class="s2-panel"><h3>${title}</h3><div class="s2-book">${body}</div></section>`;
  }

  function exploreLeaders(data, playerFilter, esc, avatar) {
    const lines = (rows, title) => {
      const shown = (rows || []).filter((row) => recordMatchesPlayer(row, playerFilter)).slice(0, 8);
      if (!shown.length) return '';
      const valueText = (row) => {
        if (title === 'Win rate' && finite(row.value)) return `${formatDisplayNumber(row.value)}%`;
        return finite(row.value) ? formatDisplayNumber(row.value) : String(row.value ?? '-');
      };
      return `<div class="s2-book-block"><h4>${esc(title)}</h4>${shown.map((row) => `<div class="s2-book-row s2-leader-row">
        <span class="s2-leader-rank">${competitionListRank(rows, rows.indexOf(row))}.</span>
        <div class="s2-leader-main">
          ${playerLink(row.player, esc, avatar)}
          <span class="s2-book-who">${esc(row.label || formatWinRate(row.wins, row.games) || '')}</span>
        </div>
        <strong class="s2-book-value">${esc(valueText(row))}</strong>
      </div>`).join('')}</div>`;
    };
    return listBlock('Career leaders', [
      lines(data.allTime && data.allTime.mostWins, 'Career wins'),
      lines(data.allTime && data.allTime.bestWinRate, 'Win rate'),
      lines(data.allTime && data.allTime.mostGames, 'Most matches')
    ]);
  }

  function exploreDrama(data, playerFilter, esc) {
    const all = data.allTime || {};
    const derby = (all.mostLasts || [])[0] || null;
    const decided = (all.finalRoundDecisions || [])[0] || null;
    const comebackRows = Array.isArray(all.biggestComebacksByGame) ? all.biggestComebacksByGame : [];
    const comebackLines = comebackRows.length
      ? comebackRows.map((row) => statLine(`Biggest ${shownGameName(row.game)} comeback`, row, esc, '', playerFilter)).join('')
      : statLine('Biggest single-game comeback', all.biggestComeback, esc, '', playerFilter);
    const extraLines = (all.mostComebackExtras || all.biggestComebackExtra)
      ? [
          statLine('Most comeback extras in one game', all.mostComebackExtras, esc, '', playerFilter),
          statLine('Biggest Comeback Extra', all.biggestComebackExtra, esc, '', playerFilter)
        ]
      : [];
    return listBlock('Comebacks', [
      statLine('Dead last derby', derby, esc, '', playerFilter),
      comebackLines,
      ...extraLines,
      statLine('Decided in the final round', decided, esc, '', playerFilter)
    ]);
  }

  function coverageNote(data, gameId) {
    const row = data.games && data.games._coverage && data.games._coverage[gameId];
    if (row && row.assisted > 0 && row.unassisted === 0) return 'No games without the Wheel yet';
    return 'Only games without the Wheel';
  }

  function explorePerGame(data, history, gameFilter, playerFilter, esc) {
    const blocks = visibleRecordGames(history).map((game) => {
      if (gameFilter && gameFilter !== game.id) return '';
      const rec = data.games && data.games[game.id];
      if (!rec) return '';
      const unassisted = coverageNote(data, game.id);
      const rows = [];
      const push = (label, record, note) => rows.push(statLine(label, record, esc, note, playerFilter));
      if (game.id === 'Wizard') {
        WIZARD_PLAYER_COUNTS.forEach((count) => {
          push(`Best ${count}-player final score`, rec.bestGameByPlayerCount && rec.bestGameByPlayerCount[count], unassisted);
        });
      } else if (game.id === 'Beat the Heat') {
        push('Coolest final score', rec.bestGame, unassisted);
        push('Hottest final score', rec.worstGame, unassisted);
      } else {
        push('Best final score', rec.bestGame, unassisted);
        push('Worst final score', rec.worstGame, unassisted);
      }
      if (game.winLow) {
        push('Lowest single-round score', rec.bestRound);
        push('Highest single-round score', rec.worstRound);
      } else {
        push('Highest single-round score', rec.bestRound);
        push('Lowest single-round score', rec.worstRound);
      }
      if (game.id === 'Five Crowns') {
        push('Most perfect rounds in one match', rec.mostPerfectRounds);
        push('Cleanest game', rec.cleanestGame, unassisted);
        push('Steadiest scores (lowest spread)', rec.mostConsistent);
        push('Closest margin of victory', rec.closestMargin);
        push('Most lopsided match', rec.mostLopsided);
      }
      if (game.id === 'Wizard') {
        push('Best single-match exact rate', rec.bestExactRateSingleGame);
        push('Most exact bids in one match', rec.mostExactSingleGame);
        WIZARD_PLAYER_COUNTS.forEach((count) => {
          push(`Most exact bids · ${count} players`, rec.mostExactByPlayerCount && rec.mostExactByPlayerCount[count]);
        });
        push('Most zero bids hit', rec.mostZeroBidsHit);
        push('Highest final-round score', rec.biggestFinalRoundSwing);
        push('Biggest overbid', rec.biggestOverbid);
        push('Biggest underbid', rec.biggestUnderbid);
        push('Most tricks in one round', rec.mostTricksRound);
      }
      if (game.id === '818') {
        push('Most exact bids in one match', rec.mostExactSingleGame);
        push('Best single-match exact rate', rec.bestExactRateSingleGame);
        push('Most missed bids in one match', rec.mostMissedSingleGame);
        push('Biggest missed bid', rec.biggestMiss);
        push('Most tricks in one round', rec.mostTricksRound);
        push('Closest margin of victory', rec.closestMargin);
      }
      if (game.id === 'Flip 7 Vengeance') {
        push('Most zero rounds in one match', rec.mostZeroRounds);
        push('Closest margin of victory', rec.closestMargin);
      }
      if (game.id === 'Beat the Heat') {
        push('Most ice-cold rounds', rec.mostIceRounds);
        push('Cleanest heat average', rec.cleanestGame, unassisted);
        push('Closest margin of victory', rec.closestMargin);
        push('Most lopsided match', rec.mostLopsided);
        push('Longest match', rec.longestMatch);
        push('Closest finish to 66', rec.closestFinish);
      }
      if (game.id === 'Hand and Foot') {
        if (rec.closestMargin && rec.closestMargin.value > 0) push('Closest margin of victory', rec.closestMargin);
        const leaders = root.BPGHandFoot && typeof root.BPGHandFoot.eventLeaders === 'function'
          ? root.BPGHandFoot.eventLeaders(history)
          : null;
        if (leaders) {
          push('Got the 22', leaders.got22);
          push('Went out', leaders.wentOut);
          push('Cards left', leaders.cardsLeft);
        }
      }
      if (game.id === 'Rook') {
        push('Most successful bids in one match', rec.mostSuccessfulBids);
        push('Highest bid made', rec.highestBidMade);
        push('Biggest set', rec.biggestSet);
        if (rec.closestMargin && rec.closestMargin.value > 0) push('Closest margin of victory', rec.closestMargin);
      }
      const body = rows.filter(Boolean).join('');
      if (!body) return '';
      const title = `${gameThumbnailHtml(game.id, 's2-game-thumb s2-explore-thumb')}<span>${esc(game.title)}</span>`;
      const open = gameFilter === game.id ? ' open' : '';
      const wrap = `<details class="s2-disclose"${open}><summary class="s2-explore-game-title">${title}</summary><div class="s2-book">${body}</div></details>`;
      return `<section class="s2-panel">${wrap}</section>`;
    }).join('');
    return blocks ? `<div class="s2-explore-games">${blocks}</div>` : '';
  }

  function exploreBids(data, hall, gameFilter, playerFilter, esc) {
    if (gameFilter && gameFilter !== 'Wizard' && gameFilter !== '818') return '';
    const rows = [];
    if (!gameFilter || gameFilter === 'Wizard') {
      rows.push(statLine('Best career exact-bid rate · Wizard', data.games.Wizard && data.games.Wizard.bestExactBidPct, esc, '', playerFilter));
      const missed = hall.Wizard && Number(hall.Wizard.mostBustedBids) > 0
        ? { player: hall.Wizard.mostBustedBidsPlayer, value: hall.Wizard.mostBustedBids, label: 'in one match' }
        : null;
      rows.push(statLine('Most missed bids · Wizard', missed, esc, '', playerFilter));
    }
    return listBlock('Bid accuracy', rows);
  }

  function exploreStreaks(data, playerFilter, esc) {
    const rows = [
      statLine('Longest winning streak', data.allTime && data.allTime.longestWinningStreak, esc, '', playerFilter),
      statLine('Longest stretch without a win', data.allTime && data.allTime.longestLosingStreak, esc, '', playerFilter),
      statLine('Most consecutive matches without last', data.allTime && data.allTime.longestNoLastStreak, esc, '', playerFilter)
    ];
    return listBlock('Streaks', rows);
  }

  function exploreLifePreserver(rows, playerFilter, esc) {
    const body = rows.filter((row) => recordMatchesPlayer(row, playerFilter)).map((row) => `<div class="s2-book-row">
      <span>${esc(row.player)}</span>
      <span class="s2-book-who">${esc(gameTitle(row.game))} · ${row.spins} spin${row.spins === 1 ? '' : 's'} · ${esc(String(row.adjustment))} pts adjusted · ${esc(String(row.placesGained))} places right after the spin</span>
    </div>`).join('');
    if (!body) return '';
    return `<section class="s2-panel">
      <h3>${esc((root.BPGLifePreserver && root.BPGLifePreserver.BACK_PORCH_WHEEL && root.BPGLifePreserver.BACK_PORCH_WHEEL.name) || '')}</h3>
      <p class="s2-sub">Places gained are measured immediately after each spin. A later win is not credited to the wheel.</p>
      <div class="s2-book">${body}</div>
    </section>`;
  }

  function exploreShame(data, playerFilter, esc, avatar) {
    const awards = (data.shameAwards || []).filter((award) => award.record && recordMatchesPlayer(award.record, playerFilter));
    if (!awards.length) return '';
    return `<section class="s2-panel s2-shame-panel">
      <h3>Hall of Shame</h3>
      ${awards.map((award) => shameRow(award, esc, avatar)).join('')}
    </section>`;
  }

  function exploreRivalries(data, playerFilter, esc, avatar, compact) {
    const top = (data.rivalries && data.rivalries.top || []).filter((row) => recordMatchesPlayer(row, playerFilter));
    const lopsided = (data.rivalries && data.rivalries.lopsided || []).filter((row) => recordMatchesPlayer(row, playerFilter));
    const card = (row, kind) => {
      const lead = headToHeadLead(row);
      const extra = kind === 'rate'
        ? `${lead.leaderWins} of ${row.together}`
        : `${row.together} shared matches`;
      return `<div class="s2-book-row s2-rival-row">
        <span>${playerLink(row.a, esc, avatar)} vs ${playerLink(row.b, esc, avatar)}</span>
        <span class="s2-book-who">${esc(row.a)} ${row.aWins} · ${esc(row.b)} ${row.bWins}${lead.ties ? ` · Tied ${lead.ties}` : ''} · ${esc(lead.text)} · ${esc(extra)}</span>
      </div>`;
    };
    const limit = compact ? 3 : 5;
    return listBlock('Rivalries', [
      top.length ? `<h4>Most shared matches</h4>${top.slice(0, limit).map((row) => card(row, 'shared')).join('')}` : '',
      lopsided.length ? `<h4>Highest head-to-head win rate</h4>${lopsided.slice(0, limit).map((row) => card(row, 'rate')).join('')}` : ''
    ]);
  }

  function explorePlayers(data, playerFilter, esc, avatar) {
    const cards = (data.playerCards || []).filter((card) => recordMatchesPlayer(card, playerFilter));
    if (!cards.length) return '';
    const rows = cards.map((card) => `<div class="s2-book-row">
      ${playerLink(card.player, esc, avatar)}
      <span class="s2-book-who">${esc(formatWinRate(card.wins, card.games) || '')}${formatStreakPhrase(card.currentStreak) ? ` · ${esc(formatStreakPhrase(card.currentStreak))}` : ''}</span>
      <strong>${esc(String(card.wins))}W / ${esc(String(card.games))}</strong>
    </div>`).join('');
    return `<section class="s2-panel">
      <h3>View player profiles</h3>
      <div class="s2-book">${rows}</div>
    </section>`;
  }

  const NIGHTS_PAGE_SIZE = 25;
  function nightsHtml(history, helpers, ctx, recentOnly, compact) {
    const sorted = sortNights(history);
    const limit = Number.isFinite(Number(ctx.nightsLimit)) && Number(ctx.nightsLimit) > 0
      ? Number(ctx.nightsLimit)
      : NIGHTS_PAGE_SIZE;
    const shown = sorted.slice(0, limit);
    const remaining = Math.max(0, sorted.length - shown.length);
    const groups = groupNightsByEvening(shown);
    const body = groups.map((group) => `<section class="s2-night-day">
      <h3>${ctx.escapeHtml(group.label)}</h3>
      ${nightsListHtml(group.matches, helpers, ctx, compact)}
    </section>`).join('');
    const moreBtn = remaining > 0
      ? `<div class="s2-nights-more-wrap"><button type="button" class="s2-btn s2-nights-more-btn" data-s2-action="nights-more">Show ${Math.min(NIGHTS_PAGE_SIZE, remaining)} more (${remaining} left)</button></div>`
      : '';
    return `<div class="s2-records-pane s2-nights-col" data-pane="nights">
      <section class="s2-panel">
        <div class="s2-panel-head"><h2>Past nights</h2></div>
        <div class="s2-night-list">${body || '<p class="s2-sub">No nights saved yet.</p>'}${moreBtn}</div>
      </section>
    </div>`;
  }

  function pairSelectKey(pair) {
    return pair ? `${pair.a}|${pair.b}` : '';
  }

  function rivalCardHtml(pair, pairs, ctx, selectedKey) {
    const esc = ctx.escapeHtml;
    const avatar = ctx.getAvatarImg;
    if (!pair) return '';
    const lead = headToHeadLead(pair);
    const options = (pairs || []).map((row) => {
      const key = pairSelectKey(row);
      const selected = key === (selectedKey || pairSelectKey(pair)) ? ' selected' : '';
      return `<option value="${escapeAttr(key)}"${selected}>${esc(row.a)} vs ${esc(row.b)}</option>`;
    }).join('');
    const ties = lead.ties ? ` · ${lead.ties} tied` : '';
    return `<article class="s2-rival">
      <small class="s2-kicker">Head-to-head</small>
      <div class="s2-rival-pair">
        <div class="s2-rival-person">${playerLink(pair.a, esc, avatar)}<strong>${esc(String(pair.aWins))}</strong></div>
        <span class="s2-rival-vs">vs</span>
        <div class="s2-rival-person">${playerLink(pair.b, esc, avatar)}<strong>${esc(String(pair.bWins))}</strong></div>
      </div>
      <p class="s2-sub">${esc(lead.text)}${esc(ties)} · ${esc(String(pair.together))} shared matches</p>
      ${options ? `<label class="s2-rival-pick">Pick another pairing <select class="bp-select" data-s2-action="filter-pair">${options}</select></label>` : ''}
    </article>`;
  }

  function nightsListHtml(matches, helpers, ctx, compact) {
    if (!matches || !matches.length) return '<p class="s2-sub">No nights saved yet.</p>';
    return matches.map((match) => nightCardHtml(nightCardModel(match, helpers), ctx, compact)).join('');
  }

  function nightsSplitHtml(matches, helpers, ctx, compact) {
    if (!matches || !matches.length) return '<p class="s2-sub">No nights saved yet.</p>';
    const rows = matches.map((match) => ({match, model: nightCardModel(match, helpers)}));
    const live = rows.filter((row) => row.model.incomplete || row.model.showResume);
    const done = rows.filter((row) => !row.model.incomplete && !row.model.showResume);
    const liveLimit = compact ? 2 : 3;
    const doneLimit = compact ? 3 : 4;
    const liveHtml = live.length
      ? `<div class="s2-in-progress"><h3>In progress</h3>${live.slice(0, liveLimit).map((row) => nightCardHtml(row.model, ctx, compact)).join('')}</div>`
      : '';
    const doneHtml = done.length
      ? `<div class="s2-night-grid">${live.length ? '<h3>Finished nights</h3>' : ''}${done.slice(0, doneLimit).map((row) => nightCardHtml(row.model, ctx, compact)).join('')}</div>`
      : (live.length ? '' : '<p class="s2-sub">No nights saved yet.</p>');
    return liveHtml + doneHtml;
  }

  function densePlaceLabel(place) {
    const n = Number(place);
    if (!Number.isFinite(n) || n < 1) return '';
    if (n === 1) return '1st';
    if (n === 2) return '2nd';
    if (n === 3) return '3rd';
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    const mod10 = n % 10;
    if (mod10 === 1) return `${n}st`;
    if (mod10 === 2) return `${n}nd`;
    if (mod10 === 3) return `${n}rd`;
    return `${n}th`;
  }

  // Status words live in BPGScorebook.GAME_STATUS_LABELS. This is only a fallback for tests without it.
  function statusLabels() {
    const book = root.BPGScorebook;
    return (book && book.GAME_STATUS_LABELS) || {
      unfinished: 'Unfinished', countPartial: 'Count partial result', stopCounting: 'Stop counting'
    };
  }

  function nightCardHtml(model, ctx, compact) {
    const esc = ctx.escapeHtml;
    const avatar = ctx.getAvatarImg;
    const id = escapeAttr(String(model.id == null ? '' : model.id));
    const expanded = !!(ctx.expandedNights && ctx.expandedNights.has(String(model.id)));
    const finishersAll = model.standings.filter((row) => !row.leftEarly && !row.retired);
    const leftAll = model.standings.filter((row) => row.leftEarly || row.retired);
    const finisherLimit = compact && !expanded && finishersAll.length > 3 ? 3 : finishersAll.length;
    const shownFinishers = finishersAll.slice(0, finisherLimit);
    const shown = shownFinishers.concat(leftAll);
    const more = finishersAll.length - shownFinishers.length;
    const names = (model.standings || []).map((row) => row.name).filter(Boolean).slice(0, 6).join(', ');
    const labels = statusLabels();
    const earlyText = [model.endedEarlyLabel || '', model.countLabel || ''].filter(Boolean).join(' · ');
    const meta = model.incomplete
      ? `${labels.unfinished}${earlyText ? ` · ${earlyText}` : ''} · through round ${model.throughRound}${names ? ` · ${names}` : ''}${model.evening ? ` · ${model.evening}` : ''}`
      : (earlyText || `${model.rounds} round${model.rounds === 1 ? '' : 's'}`);
    const badges = [
      model.incomplete ? `<span class="s2-night-badge">${esc(labels.unfinished)}</span>` : '',
      model.conceded ? '<span class="s2-night-badge s2-night-badge-called">Called / Conceded</span>' : '',
      model.assisted ? '<span class="s2-night-badge">Wheel used</span>' : '',
      model.retired.length ? `<span class="s2-night-badge">Left early · ${esc(model.retired.join(', '))}</span>` : '',
      model.substitutions && model.substitutions.length
        ? `<span class="s2-night-badge s2-night-badge-sub">Sub · ${esc(model.substitutions.map((s) => `${s.subPlayerId} for ${s.originalPlayerId} (R${s.startRound}${s.endRound && s.endRound !== s.startRound ? `–R${s.endRound}` : ''})`).join(', '))}</span>`
        : ''
    ].join('');
    const ranked = shown.filter((row) => !row.leftEarly && !row.retired);
    const leftEarlyRows = shown.filter((row) => row.leftEarly || row.retired);
    // A game that does not count is not a ranking: no 1st/1st/3rd, and say so once.
    // Needs-review games still name a provisional winner (gameStatus.showsWinners), so they keep their places.
    const uncounted = model.counted === false && !model.winnerText;
    const uncountedLabel = uncounted && ranked.length
      ? `<li class="s2-night-left-label s2-night-uncounted-label">${esc(model.incomplete ? 'Scores so far · not counted' : 'Scores when it stopped · not counted')}</li>`
      : '';
    const useTeams = Array.isArray(model.teamStandings) && model.teamStandings.length >= 2;
    const rankedHtml = useTeams
      ? uncountedLabel + model.teamStandings.map((team) => `<li class="s2-night-finish s2-night-finish-team${team.isWinner ? ' is-winner' : ''}">
          <span class="s2-night-place"${uncounted ? ' aria-hidden="true"' : ''}>${uncounted ? '' : esc(densePlaceLabel(team.place))}</span>
          <span class="s2-night-team-avatars">${team.members.map((m) => avatar(m, 'avatar-img s2-mini-avatar')).join('')}</span>
          <span class="player-name-label">${esc(team.name)}</span>
          <strong>${esc(Number(team.score).toLocaleString())}</strong>
        </li>`).join('')
      : uncountedLabel + ranked.map((row) => `<li class="s2-night-finish${row.isWinner ? ' is-winner' : ''}">
      <span class="s2-night-place"${uncounted ? ' aria-hidden="true"' : ''}>${uncounted ? '' : esc(densePlaceLabel(row.place))}</span>
      ${avatar(row.name, 'avatar-img s2-mini-avatar')}
      <span class="player-name-label">${esc(row.name)}</span>
      <strong>${esc(scoreLabel(row.score))}</strong>
    </li>`).join('');
    const leftHtml = !useTeams && leftEarlyRows.length
      ? `<li class="s2-night-left-label">Left early</li>` + leftEarlyRows.map((row) => `<li class="s2-night-finish is-left-early">
      <span class="s2-night-place" aria-hidden="true"></span>
      ${avatar(row.name, 'avatar-img s2-mini-avatar')}
      <span class="player-name-label">${esc(row.name)}</span>
      <strong>${esc(scoreLabel(row.score))}</strong>
    </li>`).join('')
      : '';
    const rows = rankedHtml + leftHtml;
    // Meta already sits in the header once. Do not repeat Unfinished / Ended early below.
    const winner = model.incomplete
      ? ''
      : `<p class="s2-night-winner${model.winnerText ? '' : ' is-no-winner'}">${esc(model.winnerText || model.noWinnerText || 'No winner stored')}</p>`;
    const expand = !useTeams && more > 0
      ? `<button type="button" class="s2-night-more" data-s2-action="night-expand" data-s2-id="${id}">Show all ${model.standings.length}</button>`
      : '';
    const resume = model.showResume
      ? `<button type="button" class="s2-btn s2-btn-primary" data-s2-action="night-resume" data-s2-id="${id}">Resume</button>`
      : '';
    const countToggle = model.showCountToggle
      ? `<button type="button" class="s2-btn" data-s2-action="count-toggle" data-s2-id="${id}" data-count-override="${model.counted ? 'true' : 'false'}">${esc(model.counted ? labels.stopCounting : (model.countAction || labels.countPartial))}</button>`
      : '';
    const liveId = ctx.table && ctx.table.currentGame ? ctx.table.currentGame.id : null;
    const deleteNight = liveId != null && String(liveId) === String(model.id)
      ? ''
      : `<button type="button" class="s2-btn s2-btn-quiet s2-btn-danger" data-s2-action="night-delete" data-s2-id="${id}">Delete game</button>`;
    return `<article class="s2-night s2-night-card${model.incomplete ? ' is-incomplete' : ''}${model.winners.length > 1 ? ' is-joint' : ''}"${model.assisted ? ' data-assisted-match="true"' : ''} data-s2-action="night-open" data-s2-id="${id}">
      <header class="s2-night-head">
        ${gameThumbnailHtml(model.game, 's2-game-thumb s2-night-thumb')}
        <strong>${esc(model.gameTitle)}</strong>
        <span>${esc(meta)}</span>
        ${badges}
      </header>
      ${winner}
      ${model.assisted ? `<p class="s2-assisted-note">The ${esc((root.BPGLifePreserver && root.BPGLifePreserver.BACK_PORCH_WHEEL && root.BPGLifePreserver.BACK_PORCH_WHEEL.name) || 'wheel')} was used. Best and worst scores skip this night.</p>` : ''}
      <ol class="s2-night-standings">${rows}</ol>
      ${expand}
      <div class="s2-night-actions">
        <button type="button" class="s2-btn" data-s2-action="night-scorecard" data-s2-id="${id}">View scorecard</button>
        ${countToggle}
        ${resume}
        ${deleteNight}
      </div>
    </article>`;
  }

  function bestFinalSnapshot(history, scorebook) {
    const map = {};
    (history || []).forEach((row) => {
      if (!scorebook.countsForScoreMagnitude(row)) return;
      const retired = new Set(leftEarlyNames(row));
      const low = row.game === 'Five Crowns' || row.game === 'Beat the Heat';
      Object.entries(row.totals || {}).forEach(([player, raw]) => {
        if (!player || retired.has(player) || !Number.isFinite(Number(raw))) return;
        const value = Number(raw);
        const key = `${player}\t${row.game}`;
        const prev = map[key];
        const better = !prev || (low ? value < prev.value : value > prev.value);
        if (better) map[key] = {player, game: row.game, value, date: row.date || '', id: row.id};
      });
    });
    return map;
  }

  function countingSnapshot(history, scorebook) {
    const tally = careerWinTally(history, {scorebook});
    const nights = (history || []).map((row) => ({
      id: row && row.id,
      game: row && row.game,
      date: row && row.date,
      outcome: scorebook.resolveOutcome(row),
      counts: scorebook.countsForTallies(row),
      score: scorebook.countsForScoreMagnitude(row)
    }));
    return {
      counted: tally.counted,
      winSum: tally.winSum,
      players: tally.players,
      nights,
      finals: bestFinalSnapshot(history, scorebook)
    };
  }

  function historyReviewReport(history, scorebook) {
    const book = scorebook;
    const rows = Array.isArray(history) ? history.map((row) => row) : [];
    const beforeJson = JSON.stringify(rows);
    const counts = {};
    rows.forEach((row) => {
      const game = (row && row.game) || 'Unknown';
      const status = book.legacyCompletion(row).status;
      if (!counts[game]) counts[game] = {complete: 0, partial: 0, uncertain: 0};
      counts[game][status] += 1;
    });
    const previous = book.legacyReviewAppliedNow();
    let before;
    let after;
    try {
      book.setLegacyReviewApplied(false);
      before = countingSnapshot(rows, book);
      book.setLegacyReviewApplied(true);
      after = countingSnapshot(rows, book);
    } finally {
      book.setLegacyReviewApplied(previous);
    }
    const lines = [];
    Object.keys(counts).sort().forEach((game) => {
      const row = counts[game];
      lines.push(`${game}: ${row.complete} complete, ${row.partial} partial, ${row.uncertain} uncertain`);
    });
    lines.push(`counted wins ${before.winSum} -> ${after.winSum}`);
    const names = new Set([...Object.keys(before.players), ...Object.keys(after.players)]);
    rows.forEach((row) => {
      Object.keys((row && row.totals) || {}).forEach((name) => { if (name) names.add(name); });
      uniqueNames(row && row.winners).forEach((name) => names.add(name));
      uniqueNames((row && row.originalRoster) || (row && row.players)).forEach((name) => names.add(name));
    });
    [...names].sort().forEach((name) => {
      const oldRow = before.players[name] || {wins: 0, games: 0};
      const newRow = after.players[name] || {wins: 0, games: 0};
      lines.push(`${name}: wins ${oldRow.wins} -> ${newRow.wins}, games ${oldRow.games} -> ${newRow.games}`);
    });
    before.nights.forEach((night, index) => {
      const next = after.nights[index];
      if (night.outcome === next.outcome && night.counts === next.counts && night.score === next.score) return;
      lines.push(`${night.date || 'no date'} · ${night.game} · ${night.outcome} -> ${next.outcome} · counted ${night.counts ? 'yes' : 'no'} -> ${next.counts ? 'yes' : 'no'}`);
    });
    const finalKeys = new Set([...Object.keys(before.finals), ...Object.keys(after.finals)]);
    [...finalKeys].sort().forEach((key) => {
      const oldFinal = before.finals[key];
      const newFinal = after.finals[key];
      if (oldFinal && newFinal && oldFinal.value === newFinal.value && String(oldFinal.id) === String(newFinal.id)) return;
      const who = (oldFinal || newFinal).player;
      const game = (oldFinal || newFinal).game;
      const oldText = oldFinal ? `${oldFinal.value} on ${oldFinal.date || 'no date'}` : 'none';
      const newText = newFinal ? `${newFinal.value} on ${newFinal.date || 'no date'}` : 'none';
      lines.push(`${who} · ${game} · best final ${oldText} -> ${newText}`);
    });
    return {
      counts,
      before,
      after,
      lines,
      unchanged: beforeJson === JSON.stringify(rows)
    };
  }

  const api = {
    WIN_RATE_MIN_GAMES,
    SINGLE_MATCH_BID_RATE_MIN,
    singleMatchBidRateEligible,
    GAMES,
    SHAME_CATALOG,
    WIZARD_PLAYER_COUNTS,
    gameMeta,
    gameTitle,
    parseHistoryDate,
    compareNightsByDate,
    sortNights,
    groupNightsByEvening,
    winRateEligible,
    formatNightCount,
    formatCompletedMatches,
    formatPlural,
    formatWinsGames,
    visibleRecordGames,
    formatWinRate,
    formatWinRateDenom,
    formatDisplayNumber,
    formatStreakPhrase,
    formatStreakTitle,
    timesWord,
    formatSpecialChip,
    matchResult,
    formatVictoryHeadline,
    formatVictoryKicker,
    formatLoserHeadline,
    formatLoserKicker,
    formatLoserSub,
    CAREER_WIN_RULE,
    leftEarlyNames,
    matchSitters,
    isCareerCountableMatch,
    isScoreMagnitudeMatch,
    eligibleWinners,
    careerEligibleWinners,
    playerWonMatch,
    winnersFromFinishers,
    careerWinTally,
    playerCareerStats,
    formatTiedRecordAlert,
    collectRecordAlerts,
    gameThumbnailSrc,
    gameThumbnailHtml,
    formatStatValue,
    fullGameEmptyCopy,
    fullGameNote,
    isFullGameGatedLabel,
    scoreLabel,
    rankWinRates,
    formatTiedNames,
    recordHolderText,
    keepBestWithTies,
    competitionListRank,
    closestMarginRecord,
    historyReviewReport,
    pairKey,
    addPairFinish,
    pairWinnerFromScores,
    collectPairFinishes,
    headToHeadLead,
    summarizeRivalries,
    shouldShowResume,
    isCompletedMatch,
    scoringRoundCount,
    nightCardModel,
    nightCardHtml,
    densePlaceLabel,
    nightStandings,
    nightPodium,
    matchHasComebackData,
    shouldShowComebackStats,
    biggestSingleGameComeback,
    biggestComebacksByGame,
    publicGamePhrase,
    lifePreserverEvents,
    lifePreserverSummary,
    recordMatchesPlayer,
    buildShameAwards,
    paneFromView,
    paint
  };

  root.BPGRecords = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

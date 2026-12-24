// Stagione: giornate, risultati e avanzamento della carriera. Funzioni pure.
// I risultati reali della fonte (openfootball) restano validi; le partite senza risultato
// vengono simulate con il motore, con un seme fisso per partita (stessa carriera = stessi risultati).
import { findClub, findLeague, clubsOfLeague, LEAGUE_LIST } from '../data/clubs.js';
import { isPlayed, computeStandings } from './standings.js';
import { makeRng, hashSeed } from './rng.js';
import { generateSquad } from './squads.js';
import { simulateMatch, lineupOf, strengths } from './match.js';
import { defaultTactics } from './tactics.js';
import { staffEffects, activeTechBoost, applyRoundFinance, maybeProposeIdea, expireIdeas, teamStrength } from './staff.js';
import { tickLoans, maybeOfferLoan } from './loans.js';
import { sponsorsRound, sponsorsSeasonEnd, maybeSponsorOffer } from './sponsors.js';

// Il campionato del club dell'utente.
export function leagueOfClub(clubId) {
  const club = findClub(clubId);
  return club ? findLeague(club.leagueId) : null;
}

// Copia del campionato con i risultati salvati nella carriera applicati alle partite senza punteggio.
export function withResults(league, leagueResults = {}) {
  return {
    ...league,
    matches: league.matches.map((m, i) => {
      const r = leagueResults[i];
      return r ? [m[0], m[1], m[2], m[3], r[0], r[1]] : m;
    }),
  };
}

// Moltiplicatori dello staff per il club dell'utente (anche per report e anteprime).
// Il bonus delle idee si somma al moltiplicatore di ciascun reparto.
export function userStaffMult(state) {
  const { mult } = staffEffects(state.staff);
  const boost = activeTechBoost(state);
  return {
    attack: round2(mult.attack + boost),
    midfield: round2(mult.midfield + boost),
    defense: round2(mult.defense + boost),
    income: mult.income,
  };
}
const round2 = (v) => Math.round(v * 100) / 100;

// Rosa di un club: quella salvata per il club dell'utente, altrimenti una generata con il seme della carriera.
export function teamFor(state, clubId) {
  const club = findClub(clubId);
  if (clubId === state.clubId) {
    return { name: club.name, squad: state.squad, tactics: state.tactics || null, staffMult: userStaffMult(state) };
  }
  const rng = makeRng(hashSeed(state.seed, 'rosa', clubId));
  return { name: club.name, squad: generateSquad({ reputation: club.reputation, rng }) };
}

// Prima giornata che contiene almeno una partita non giocata (null se la stagione è finita).
export function nextRound(league) {
  const open = league.matches.filter((m) => !isPlayed(m));
  if (!open.length) return null;
  return Math.min(...open.map((m) => m[0]));
}

const involvesClub = (league, m, clubId) => league.teams[m[2]].id === clubId || league.teams[m[3]].id === clubId;

export function roundLabelOf(league, round) {
  return league.rounds[round] || `Giornata ${round + 1}`;
}

// Prepara la prossima giornata del club: simula le partite non giocate fino a quella giornata
// (compresi eventuali recuperi rinviati di giornate precedenti). Se il club non ha più partite,
// simula il resto del campionato. Non modifica lo stato: il risultato va confermato con commitRound.
export function planRound(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  const leagueResults = state.results?.[league.id] || {};
  const merged = withResults(league, leagueResults);
  const open = merged.matches.filter((m) => !isPlayed(m));
  if (!open.length) return { status: 'concluso', leagueId: league.id };

  const userOpen = open.filter((m) => involvesClub(league, m, state.clubId));
  const round = userOpen.length
    ? Math.min(...userOpen.map((m) => m[0]))
    : Math.max(...open.map((m) => m[0]));
  const due = merged.matches
    .map((m, index) => ({ m, index }))
    .filter(({ m, index }) => !isPlayed(m) && m[0] <= round);

  const matches = due.map(({ m, index }) => {
    const homeId = league.teams[m[2]].id;
    const awayId = league.teams[m[3]].id;
    const home = teamFor(state, homeId);
    const away = teamFor(state, awayId);
    const rng = makeRng(hashSeed(state.seed, league.id, index));
    const sim = simulateMatch({ home, away, rng });
    return {
      index,
      round: m[0],
      date: m[1],
      homeId,
      awayId,
      home: home.name,
      away: away.name,
      hg: sim.hg,
      ag: sim.ag,
      goals: sim.goals,
      stats: sim.stats,
      ratings: sim.ratings,
      events: sim.events,
      ticks: sim.ticks,
      trail: sim.trail,
    };
  });
  const userMatch = matches.find((x) => x.homeId === state.clubId || x.awayId === state.clubId) || null;
  return {
    status: 'ok',
    leagueId: league.id,
    round,
    roundLabel: roundLabelOf(league, round),
    matches,
    userMatch,
    carried: matches.filter((x) => x.round < round).length,
  };
}

// Applica una giornata già simulata: risultati, cronologia del club e avanzamento.
export function commitRound(state, plan) {
  if (plan.status !== 'ok') return state;
  const results = { ...(state.results || {}) };
  const leagueResults = { ...(results[plan.leagueId] || {}) };
  for (const m of plan.matches) leagueResults[m.index] = [m.hg, m.ag];
  results[plan.leagueId] = leagueResults;

  const history = [...(state.history || [])];
  if (plan.userMatch) {
    const u = plan.userMatch;
    history.push({
      leagueId: plan.leagueId,
      index: u.index,
      round: u.round,
      roundLabel: plan.roundLabel,
      date: u.date,
      home: u.home,
      away: u.away,
      hg: u.hg,
      ag: u.ag,
      homeId: u.homeId,
      awayId: u.awayId,
      scorers: [...u.goals.home, ...u.goals.away]
        .sort((a, b) => a.minute - b.minute || a.extra - b.extra)
        .map((g) => `${g.name} ${g.minute}${g.extra ? `+${g.extra}` : ''}'`),
    });
  }
  let next = {
    ...state,
    results,
    history,
    matchday: Math.max(state.matchday, plan.round + 1),
  };
  // Bilancio e staff: incasso e stipendi della giornata, idee dello staff, scadenza dei bonus.
  const club = findClub(state.clubId);
  next = applyRoundFinance(next, club);
  next = tickLoans(next, club);
  const u = plan.userMatch;
  const won = u ? (u.homeId === club.id ? u.hg > u.ag : u.ag > u.hg) : null;
  next = sponsorsRound(next, club, won);
  next = settleSeasonIfDone(next, club);
  next = maybeOfferLoan(next, clubsOfLeague(club.leagueId).filter((c) => c.id !== club.id));
  next = maybeSponsorOffer(next, club);
  next = expireIdeas(next);
  const last5 = clubResults(next).slice(-5);
  const wins = last5.filter((m) => (m.isHome ? m.hg > m.ag : m.ag > m.hg)).length;
  const strength = teamStrength(next.squad, next.tactics || defaultTactics(next.squad));
  next = maybeProposeIdea(next, club, strength, wins);
  return next;
}

// Quando tutte le partite del campionato sono giocate: obiettivi degli sponsor pagati o persi, una sola volta.
function settleSeasonIfDone(state, club) {
  if (state.sponsors?.settled) return state;
  const league = findLeague(club.leagueId);
  const merged = withResults(league, state.results?.[league.id] || {});
  if (!merged.matches.every(isPlayed)) return state;
  const rows = computeStandings(merged);
  const position = rows.findIndex((r) => r.teamId === club.id) + 1;
  const mine = clubResults(state);
  const wins = mine.filter((m) => (m.isHome ? m.hg > m.ag : m.ag > m.hg)).length;
  const tier = LEAGUE_LIST.find((l) => l.id === club.leagueId)?.tier ?? 1;
  return sponsorsSeasonEnd(state, club, { position, teams: league.teams.length, wins, winTarget: Math.round(mine.length * 0.45), tier });
}

// Classifica del campionato del club, con i risultati della carriera.
export function currentLeague(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  return withResults(league, state.results?.[league.id] || {});
}

// Partite del club già giocate (reali della fonte o simulate), in ordine di giornata.
// Le simulate hanno anche i marcatori, salvati nella cronologia.
export function clubResults(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  const merged = withResults(league, state.results?.[league.id] || {});
  const details = new Map((state.history || []).filter((h) => h.leagueId === league.id).map((h) => [h.index, h]));
  return merged.matches
    .map((m, index) => ({ m, index }))
    .filter(({ m }) => isPlayed(m) && involvesClub(league, m, state.clubId))
    .map(({ m, index }) => {
      const home = league.teams[m[2]];
      const away = league.teams[m[3]];
      const d = details.get(index);
      return {
        index,
        round: m[0],
        roundLabel: roundLabelOf(league, m[0]),
        date: m[1],
        homeName: home.name,
        awayName: away.name,
        hg: m[4],
        ag: m[5],
        isHome: home.id === state.clubId,
        opponent: home.id === state.clubId ? away.name : home.name,
        scorers: d ? d.scorers : null,
      };
    });
}

// Prossima partita del club (senza simularla): giornata, data e avversario.
export function nextUserFixture(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  const merged = withResults(league, state.results?.[league.id] || {});
  const open = merged.matches
    .filter((m) => !isPlayed(m) && involvesClub(league, m, state.clubId))
    .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  if (!open.length) return null;
  const m = open[0];
  const home = league.teams[m[2]];
  const away = league.teams[m[3]];
  return {
    round: m[0],
    roundLabel: roundLabelOf(league, m[0]),
    date: m[1],
    homeId: home.id,
    awayId: away.id,
    homeName: home.name,
    awayName: away.name,
    isHome: home.id === state.clubId,
    opponent: home.id === state.clubId ? away.name : home.name,
  };
}

// Ultime cinque partite di un club (dalla più recente), come W/P/S.
export function formOf(state, clubId) {
  const club = findClub(clubId);
  const league = findLeague(club.leagueId);
  const merged = withResults(league, state.results?.[league.id] || {});
  const played = merged.matches
    .filter((m) => isPlayed(m) && involvesClub(league, m, clubId))
    .sort((a, b) => a[0] - b[0]);
  return played.slice(-5).map((m) => {
    const home = league.teams[m[2]].id === clubId;
    const mine = home ? m[4] : m[5];
    const theirs = home ? m[5] : m[4];
    return mine > theirs ? 'V' : mine === theirs ? 'P' : 'S';
  });
}

// Report essenziale sull'avversario della prossima partita del club.
export function opponentReport(state) {
  const f = nextUserFixture(state);
  if (!f) return null;
  const oppId = f.isHome ? f.awayId : f.homeId;
  const team = teamFor(state, oppId);
  const lu = lineupOf(team.squad);
  const s = strengths(lu.starters);
  const key = [...team.squad].sort((a, b) => b.overall - a.overall).slice(0, 3)
    .map((p) => ({ name: p.name, role: p.role, overall: p.overall }));
  return {
    opponentId: oppId,
    name: team.name,
    reputation: findClub(oppId).reputation,
    isHome: f.isHome,
    forza: {
      attacco: Math.round(s.attack),
      centrocampo: Math.round(s.midfield),
      difesa: Math.round(s.defense),
    },
    forma: formOf(state, oppId),
    modulo: '1-4-4-2',
    stile: 'Equilibrato',
    chiave: key,
  };
}

// Partite del campionato ancora da giocare (incluse le rinviate).
export function openMatchesCount(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  return withResults(league, state.results?.[league.id] || {}).matches.filter((m) => !isPlayed(m)).length;
}

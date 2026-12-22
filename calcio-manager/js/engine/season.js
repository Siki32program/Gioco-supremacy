// Stagione: giornate, risultati e avanzamento della carriera. Funzioni pure.
// I risultati reali della fonte (openfootball) restano validi; le partite senza risultato
// vengono simulate con il motore, con un seme fisso per partita (stessa carriera = stessi risultati).
import { findClub, findLeague } from '../data/clubs.js';
import { isPlayed } from './standings.js';
import { makeRng, hashSeed } from './rng.js';
import { generateSquad } from './squads.js';
import { simulateMatch } from './match.js';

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

// Rosa di un club: quella salvata per il club dell'utente, altrimenti una generata con il seme della carriera.
export function teamFor(state, clubId) {
  const club = findClub(clubId);
  if (clubId === state.clubId) return { name: club.name, squad: state.squad };
  const rng = makeRng(hashSeed(state.seed, 'rosa', clubId));
  return { name: club.name, squad: generateSquad({ reputation: club.reputation, rng }) };
}

// Prima giornata che contiene almeno una partita non giocata (null se la stagione è finita).
export function nextRound(league) {
  const open = league.matches.filter((m) => !isPlayed(m));
  if (!open.length) return null;
  return Math.min(...open.map((m) => m[0]));
}

// Prepara la prossima giornata: simula tutte le partite non giocate e segna quella del club.
// Non modifica lo stato: il risultato va confermato con commitRound.
export function planRound(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  const leagueResults = state.results?.[league.id] || {};
  const merged = withResults(league, leagueResults);
  const round = nextRound(merged);
  if (round === null) return { status: 'concluso', leagueId: league.id };

  const matches = [];
  merged.matches.forEach((m, index) => {
    if (m[0] !== round || isPlayed(m)) return;
    const home = teamFor(state, league.teams[m[2]].id);
    const away = teamFor(state, league.teams[m[3]].id);
    const rng = makeRng(hashSeed(state.seed, league.id, index));
    const sim = simulateMatch({ home, away, rng });
    matches.push({
      index,
      date: m[1],
      homeId: league.teams[m[2]].id,
      awayId: league.teams[m[3]].id,
      home: home.name,
      away: away.name,
      hg: sim.hg,
      ag: sim.ag,
      goals: sim.goals,
      stats: sim.stats,
      ratings: sim.ratings,
      events: sim.events,
    });
  });
  const userMatch = matches.find((x) => x.homeId === state.clubId || x.awayId === state.clubId) || null;
  return {
    status: 'ok',
    leagueId: league.id,
    round,
    roundLabel: league.rounds[round] || `Giornata ${round + 1}`,
    matches,
    userMatch,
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
      round: plan.round,
      roundLabel: plan.roundLabel,
      date: u.date,
      home: u.home,
      away: u.away,
      hg: u.hg,
      ag: u.ag,
      homeId: u.homeId,
      awayId: u.awayId,
      scorers: [...u.goals.home, ...u.goals.away].map((g) => `${g.name} ${g.minute}'`),
    });
  }
  return {
    ...state,
    results,
    history,
    matchday: Math.max(state.matchday, plan.round + 1),
  };
}

// Classifica del campionato del club, con i risultati della carriera.
export function currentLeague(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  return withResults(league, state.results?.[league.id] || {});
}


// Prossima partita del club (senza simularla): giornata, data e avversario.
export function nextUserFixture(state) {
  const club = findClub(state.clubId);
  const league = findLeague(club.leagueId);
  const merged = withResults(league, state.results?.[league.id] || {});
  const open = merged.matches
    .filter((m) => !isPlayed(m) && (league.teams[m[2]].id === state.clubId || league.teams[m[3]].id === state.clubId))
    .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  if (!open.length) return null;
  const m = open[0];
  const home = league.teams[m[2]];
  const away = league.teams[m[3]];
  return {
    round: m[0],
    roundLabel: league.rounds[m[0]] || `Giornata ${m[0] + 1}`,
    date: m[1],
    homeName: home.name,
    awayName: away.name,
    isHome: home.id === state.clubId,
    opponent: home.id === state.clubId ? away.name : home.name,
  };
}

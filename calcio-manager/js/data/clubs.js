// Club e campionati, ricavati dai dati reali openfootball (stagione in corso).
// La reputazione (scala 35-85) deriva dalla classifica 2025-26: vedi tools/build-reputations.mjs.
import { LEAGUES } from './leagues.js';
import { REPUTATIONS, REPUTATION_SOURCE, REPUTATION_FALLBACK } from './reputations.js';
import { REPUTATION_OVERRIDES } from './reputation-overrides.js';

export function reputationFor(club) {
  if (Object.hasOwn(REPUTATION_OVERRIDES, club.id)) return REPUTATION_OVERRIDES[club.id];
  return Object.hasOwn(REPUTATIONS, club.id) ? REPUTATIONS[club.id] : REPUTATION_FALLBACK;
}

// Da dove viene il valore: "classifica" (dato reale 2025-26) oppure "stima" (valore di base).
// Legge la provenienza dalla mappa generata: 'classifica', 'stima' o 'manuale'. Mai dedotta dalla presenza in tabella.
export function reputationSourceFor(club) {
  if (Object.hasOwn(REPUTATION_OVERRIDES, club.id)) return 'manuale';
  return Object.hasOwn(REPUTATION_SOURCE, club.id) ? REPUTATION_SOURCE[club.id] : 'stima';
}

export const LEAGUE_LIST = LEAGUES.map((l) => ({
  id: l.id, name: l.name, country: l.country, tier: l.tier, season: l.season, clubCount: l.teams.length, notes: l.notes || [],
}));

export const CLUBS = LEAGUES.flatMap((league) =>
  league.teams.map((t) => ({
    id: t.id,
    name: t.name,
    leagueId: league.id,
    league: league.name,
    country: league.country,
    tier: league.tier,
    reputation: reputationFor(t),
    reputationSource: reputationSourceFor(t),
  })));

const CLUB_INDEX = new Map(CLUBS.map((c) => [c.id, c]));

export function findClub(id) {
  return CLUB_INDEX.get(id) || null;
}

export function findLeague(id) {
  return LEAGUES.find((l) => l.id === id) || null;
}

export function clubsOfLeague(leagueId) {
  return CLUBS.filter((c) => c.leagueId === leagueId);
}

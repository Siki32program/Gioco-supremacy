// Club e campionati, ricavati dai dati reali openfootball (stagione in corso).
// Le reputazioni iniziali sono valori di fantasia, usati solo per generare le rose.
import { LEAGUES } from './leagues.js';

// Hash semplice e stabile di una stringa: la reputazione di un club non cambia tra un avvio e l'altro.
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// Reputazione iniziale 0-100: campionati di primo livello più alti, con una variazione stabile per club.
export function reputationFor(club, tier) {
  const base = tier === 1 ? 55 : 40;
  return base + (hash(club.id) % 31) - 10;
}

export const LEAGUE_LIST = LEAGUES.map((l) => ({
  id: l.id, name: l.name, country: l.country, tier: l.tier, season: l.season, clubCount: l.teams.length,
}));

export const CLUBS = LEAGUES.flatMap((league) =>
  league.teams.map((t) => ({
    id: t.id,
    name: t.name,
    leagueId: league.id,
    league: league.name,
    country: league.country,
    tier: league.tier,
    reputation: reputationFor(t, league.tier),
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

// Stato della carriera. Funzioni pure: nessun accesso al DOM né allo storage.
import { findClub, findLeague } from '../data/clubs.js';
import { makeRng } from './rng.js';
import { generateSquad } from './squads.js';
import { tacticsProblem } from './tactics.js';
import { staffProblem, budgetOf, annualBudgetOf } from './staff.js';

export const SAVE_VERSION = 3;
export const MAX_SAVE_CHARS = 5_000_000;

export function createCareer({ clubId, managerName, seed = Date.now() >>> 0 }) {
  const club = findClub(clubId);
  if (!club) throw new Error(`Club sconosciuto: ${clubId}`);
  const name = String(managerName || '').trim();
  if (name.length < 2) throw new Error('Il nome dell\'allenatore deve avere almeno 2 caratteri');
  if (name.length > 40) throw new Error('Il nome dell\'allenatore può avere al massimo 40 caratteri');
  const rng = makeRng(seed >>> 0);
  return {
    version: SAVE_VERSION,
    seed: seed >>> 0,
    manager: { name },
    clubId: club.id,
    season: 1,
    matchday: 0,
    results: {},
    history: [],
    squad: generateSquad({ reputation: club.reputation, rng }),
    staff: [],
    budget: { annual: annualBudgetOf(club.reputation), cash: Math.round(annualBudgetOf(club.reputation) * 0.5) },
    ideas: { pending: [], seasonCount: {}, boosts: [] },
    createdAt: new Date().toISOString(),
  };
}

const ROLES = new Set(['PO', 'DF', 'CC', 'AT']);
const MIN_ROLE = { PO: 1, DF: 4, CC: 4, AT: 2 };
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isText = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max;

// Motivo per cui uno stato non è valido (in italiano), oppure null se è valido.
export function careerProblem(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return 'il contenuto non è una carriera';
  if (state.version !== SAVE_VERSION) return `versione ${state.version} non supportata (serve ${SAVE_VERSION})`;
  if (!isInt(state.seed, 0, 0xffffffff)) return 'seme della carriera mancante o non valido';
  const club = findClub(state.clubId);
  if (!club) return 'club sconosciuto';
  if (!state.manager || typeof state.manager.name !== 'string' || state.manager.name.length < 2 || state.manager.name.length > 40) {
    return 'nome dell\'allenatore non valido';
  }
  if (!isInt(state.season, 1, 50)) return 'stagione non valida';
  if (!isInt(state.matchday, 0, 200)) return 'giornata non valida';
  if (!Array.isArray(state.squad) || state.squad.length < 15 || state.squad.length > 40) return 'rosa non valida';
  const counts = { PO: 0, DF: 0, CC: 0, AT: 0 };
  for (const p of state.squad) {
    if (!p || typeof p !== 'object') return 'giocatore non valido nella rosa';
    if (!isText(p.name, 60)) return 'nome di un giocatore non valido';
    if (!ROLES.has(p.role)) return `ruolo non valido per ${p.name}`;
    if (!isInt(p.overall, 1, 99)) return `valutazione non valida per ${p.name}`;
    if (!isInt(p.age, 15, 45)) return `età non valida per ${p.name}`;
    counts[p.role] += 1;
  }
  for (const role of Object.keys(MIN_ROLE)) {
    if (counts[role] < MIN_ROLE[role]) return 'rosa senza giocatori sufficienti per ruolo';
  }
  if (!state.results || typeof state.results !== 'object' || Array.isArray(state.results)) return 'risultati non validi';
  const leagueId = club.leagueId;
  for (const [lid, res] of Object.entries(state.results)) {
    if (lid !== leagueId) return 'risultati di un campionato diverso dal tuo';
    const league = findLeague(lid);
    if (!res || typeof res !== 'object' || Array.isArray(res)) return 'risultati non validi';
    for (const [idx, pair] of Object.entries(res)) {
      if (!/^\d+$/.test(idx) || Number(idx) >= league.matches.length) return 'partita inesistente nei risultati';
      if (!Array.isArray(pair) || pair.length !== 2 || !isInt(pair[0], 0, 30) || !isInt(pair[1], 0, 30)) return 'punteggio non valido';
    }
  }
  if (!Array.isArray(state.history) || state.history.length > 500) return 'cronologia non valida';
  for (const h of state.history) {
    if (!h || typeof h !== 'object') return 'cronologia non valida';
    if (!isInt(h.hg, 0, 30) || !isInt(h.ag, 0, 30) || !isText(h.home, 60) || !isText(h.away, 60)) return 'cronologia non valida';
  }
  if (typeof state.createdAt !== 'string') return 'data di creazione mancante';
  const staffIssue = staffProblem(state);
  if (staffIssue) return staffIssue;
  if (state.ideas !== undefined) {
    const i = state.ideas;
    if (!i || !Array.isArray(i.pending) || !Array.isArray(i.boosts) || typeof i.seasonCount !== 'object') return 'idee dello staff non valide';
  }
  if (state.tactics !== undefined && state.tactics !== null) {
    const problem = tacticsProblem(state.squad, state.tactics);
    if (problem) return `formazione non valida: ${problem}`;
  }
  return null;
}

export function validateCareer(state) {
  return careerProblem(state) === null;
}

// Usata per la cronologia e i metadati degli slot.
export function careerSummary(state) {
  const club = findClub(state.clubId);
  const last = state.history?.length ? state.history[state.history.length - 1] : null;
  return {
    manager: state.manager.name,
    club: club.name,
    season: state.season,
    matchday: state.matchday,
    lastMatch: last ? `${last.home} ${last.hg}-${last.ag} ${last.away}` : null,
    savedAt: state.savedAt || null,
  };
}


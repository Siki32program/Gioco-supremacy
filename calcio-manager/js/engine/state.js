// Stato della carriera. Funzioni pure: nessun accesso al DOM né allo storage.
import { findClub } from '../data/clubs.js';
import { makeRng } from './rng.js';
import { generateSquad } from './squads.js';

export const SAVE_VERSION = 3;

export function createCareer({ clubId, managerName, seed = Date.now() >>> 0 }) {
  const club = findClub(clubId);
  if (!club) throw new Error(`Club sconosciuto: ${clubId}`);
  const name = String(managerName || '').trim();
  if (name.length < 2) throw new Error('Il nome dell\'allenatore deve avere almeno 2 caratteri');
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
    createdAt: new Date().toISOString(),
  };
}

export function validateCareer(state) {
  if (!state || typeof state !== 'object') return false;
  if (state.version !== SAVE_VERSION) return false;
  if (!findClub(state.clubId)) return false;
  if (!state.manager || typeof state.manager.name !== 'string') return false;
  if (!Array.isArray(state.squad)) return false;
  if (!state.results || typeof state.results !== 'object') return false;
  if (!Array.isArray(state.history)) return false;
  return Number.isInteger(state.season) && Number.isInteger(state.matchday);
}

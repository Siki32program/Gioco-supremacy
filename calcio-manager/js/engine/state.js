// Stato della carriera. Funzioni pure: nessun accesso al DOM né allo storage.
import { findClub } from '../data/clubs.js';

export const SAVE_VERSION = 1;

export function createCareer({ clubId, managerName, seed = Date.now() >>> 0 }) {
  const club = findClub(clubId);
  if (!club) throw new Error(`Club sconosciuto: ${clubId}`);
  const name = String(managerName || '').trim();
  if (name.length < 2) throw new Error('Il nome dell\'allenatore deve avere almeno 2 caratteri');
  return {
    version: SAVE_VERSION,
    seed: seed >>> 0,
    manager: { name },
    clubId: club.id,
    season: 1,
    matchday: 0,
    createdAt: new Date().toISOString(),
  };
}

export function validateCareer(state) {
  if (!state || typeof state !== 'object') return false;
  if (state.version !== SAVE_VERSION) return false;
  if (!findClub(state.clubId)) return false;
  if (!state.manager || typeof state.manager.name !== 'string') return false;
  return Number.isInteger(state.season) && Number.isInteger(state.matchday);
}

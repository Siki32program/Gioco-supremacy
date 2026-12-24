// Salvataggi nel browser (localStorage): autosave, slot manuali e backup dell'ultimo stato valido.
// Le funzioni ricevono lo storage come parametro: così si testano in Node con una copia finta.
import { validateCareer, careerProblem, careerSummary, MAX_SAVE_CHARS } from '../engine/state.js';

export const AUTOSAVE_KEY = 'calcio-manager:auto';
export const BACKUP_KEY = 'calcio-manager:backup';
export const SLOT_COUNT = 5;

const slotKey = (n) => `calcio-manager:slot:${n}`;

function checkSlot(n) {
  if (!Number.isInteger(n) || n < 1 || n > SLOT_COUNT) throw new Error(`Slot non valido: ${n}`);
}

// Scrive solo uno stato valido, con data di salvataggio.
export function writeSave(storage, key, state) {
  const problem = careerProblem(state);
  if (problem) throw new Error(`Salvataggio non scritto: ${problem}`);
  storage.setItem(key, JSON.stringify({ ...state, savedAt: new Date().toISOString() }));
}

export function readSave(storage, key) {
  const raw = storage.getItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return validateCareer(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// Copia di sicurezza: l'ultimo stato valido sostituito da un'azione (sovrascrittura, eliminazione, caricamento, import).
export function backupState(storage, state, reason) {
  if (!validateCareer(state)) return false;
  storage.setItem(BACKUP_KEY, JSON.stringify({ reason, state: { ...state, savedAt: state.savedAt || new Date().toISOString() } }));
  return true;
}

export function loadBackup(storage) {
  const raw = storage.getItem(BACKUP_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return validateCareer(parsed.state) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSlot(storage, n, state) {
  checkSlot(n);
  const previous = readSave(storage, slotKey(n));
  if (previous) backupState(storage, previous, `slot ${n} sovrascritto`);
  writeSave(storage, slotKey(n), state);
}

export function loadSlot(storage, n) {
  checkSlot(n);
  return readSave(storage, slotKey(n));
}

export function deleteSlot(storage, n) {
  checkSlot(n);
  const previous = readSave(storage, slotKey(n));
  if (previous) backupState(storage, previous, `slot ${n} eliminato`);
  storage.removeItem(slotKey(n));
}

// Carica uno slot come carriera corrente: il precedente autosave va in backup.
export function autosave(storage, state) {
  writeSave(storage, AUTOSAVE_KEY, state);
}

export function loadAutosave(storage) {
  return readSave(storage, AUTOSAVE_KEY);
}

export function replaceAutosave(storage, state, reason) {
  const previous = loadAutosave(storage);
  if (previous) backupState(storage, previous, reason);
  writeSave(storage, AUTOSAVE_KEY, state);
}

export function listSlots(storage) {
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const n = i + 1;
    const state = loadSlot(storage, n);
    return { slot: n, state, summary: state ? careerSummary(state) : null };
  });
}

export function exportJson(state) {
  return JSON.stringify(state, null, 2);
}

// Importazione: nessuna modifica allo storage. Il chiamante decide se e come sostituire la carriera.
export function parseImport(text) {
  if (typeof text !== 'string' || text.length > MAX_SAVE_CHARS) {
    throw new Error('File troppo grande per essere un salvataggio');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Il file non è un salvataggio completo: JSON non valido o troncato');
  }
  const problem = careerProblem(parsed);
  if (problem) throw new Error(`File di salvataggio non valido: ${problem}`);
  return parsed;
}

export function importJson(text) {
  return parseImport(text);
}

// Salvataggi nel browser (localStorage) con slot manuali e uno automatico.
// Le funzioni ricevono lo storage come parametro: così si testano in Node con una copia finta.
import { validateCareer } from '../engine/state.js';

export const AUTOSAVE_KEY = 'calcio-manager:auto';
export const SLOT_COUNT = 5;

const slotKey = (n) => `calcio-manager:slot:${n}`;

export function writeSave(storage, key, state) {
  storage.setItem(key, JSON.stringify(state));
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

export function saveSlot(storage, n, state) {
  if (n < 1 || n > SLOT_COUNT) throw new Error(`Slot non valido: ${n}`);
  writeSave(storage, slotKey(n), state);
}

export function loadSlot(storage, n) {
  return readSave(storage, slotKey(n));
}

export function autosave(storage, state) {
  writeSave(storage, AUTOSAVE_KEY, state);
}

export function loadAutosave(storage) {
  return readSave(storage, AUTOSAVE_KEY);
}

export function listSlots(storage) {
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const n = i + 1;
    const state = loadSlot(storage, n);
    return { slot: n, state };
  });
}

export function exportJson(state) {
  return JSON.stringify(state, null, 2);
}

export function importJson(text) {
  const parsed = JSON.parse(text);
  if (!validateCareer(parsed)) throw new Error('File di salvataggio non valido');
  return parsed;
}

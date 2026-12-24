// Salvataggi nel browser (localStorage): autosave, slot manuali e backup dell'ultimo stato valido.
// Ogni scrittura è transazionale: si valida il nuovo stato, si prepara il backup, si scrive; se una scrittura
// fallisce, tutte le chiavi tornano al valore precedente. Le funzioni ricevono lo storage come parametro,
// così si testano in Node con una copia finta.
import { careerProblem, careerSummary, migrateCareer, MAX_SAVE_CHARS } from '../engine/state.js';

export const AUTOSAVE_KEY = 'calcio-manager:auto';
export const BACKUP_KEY = 'calcio-manager:backup';
export const CORRUPT_KEY = 'calcio-manager:corrotto';
export const SLOT_COUNT = 5;

const slotKey = (n) => `calcio-manager:slot:${n}`;

function checkSlot(n) {
  if (!Number.isInteger(n) || n < 1 || n > SLOT_COUNT) throw new Error(`Slot non valido: ${n}`);
}

// Testo del salvataggio: validato, con data e dimensione controllata. Lancia un errore se non è scrivibile.
function serializeState(state) {
  const problem = careerProblem(state);
  if (problem) throw new Error(`Salvataggio non scritto: ${problem}`);
  const text = JSON.stringify({ ...state, savedAt: new Date().toISOString() });
  if (text.length > MAX_SAVE_CHARS) throw new Error('Salvataggio non scritto: supera il limite di dimensione');
  return text;
}

function serializeBackup(state, reason) {
  const text = JSON.stringify({ reason: String(reason).slice(0, 80), state: { ...state, savedAt: state.savedAt || new Date().toISOString() } });
  if (text.length > MAX_SAVE_CHARS) throw new Error('Backup non scritto: supera il limite di dimensione');
  return text;
}

// Scrive più chiavi come un'unica operazione: se una fallisce, ripristina le precedenti.
function writeAll(storage, writes) {
  const previous = writes.map((w) => ({ key: w.key, value: storage.getItem(w.key) }));
  try {
    for (const w of writes) {
      if (w.value === null) storage.removeItem(w.key);
      else storage.setItem(w.key, w.value);
    }
  } catch (err) {
    for (const p of previous.reverse()) {
      try {
        if (p.value === null) storage.removeItem(p.key);
        else storage.setItem(p.key, p.value);
      } catch {
        // Ripristino impossibile: l'errore originale è quello da mostrare.
      }
    }
    throw new Error(`Operazione annullata, nessuna modifica salvata: ${err.message || 'spazio di archiviazione non disponibile'}`);
  }
}

// Legge una chiave: 'empty' se assente, 'ok' se valida (dopo migrazione), 'corrupt' se presente ma non valida.
export function readSaveStatus(storage, key) {
  const raw = storage.getItem(key);
  if (!raw) return { state: null, status: 'empty' };
  try {
    const state = migrateCareer(JSON.parse(raw));
    return careerProblem(state) === null ? { state, status: 'ok' } : { state: null, status: 'corrupt' };
  } catch {
    return { state: null, status: 'corrupt' };
  }
}

export function readSave(storage, key) {
  return readSaveStatus(storage, key).state;
}

export function writeSave(storage, key, state) {
  writeAll(storage, [{ key, value: serializeState(state) }]);
}

// Copia di sicurezza: l'ultimo stato valido sostituito da un'azione.
export function backupState(storage, state, reason) {
  if (careerProblem(state)) return false;
  writeAll(storage, [{ key: BACKUP_KEY, value: serializeBackup(state, reason) }]);
  return true;
}

export function loadBackup(storage) {
  const raw = storage.getItem(BACKUP_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const state = migrateCareer(parsed.state);
    if (careerProblem(state)) return null;
    return { reason: String(parsed.reason || ''), state };
  } catch {
    return null;
  }
}

// Sostituzione transazionale di un salvataggio: backup del precedente valido (o del corrotto, in chiave a parte).
function replaceWithBackup(storage, key, state, reason) {
  const newText = serializeState(state);
  const writes = [];
  const prev = readSaveStatus(storage, key);
  if (prev.status === 'ok') writes.push({ key: BACKUP_KEY, value: serializeBackup(prev.state, reason) });
  if (prev.status === 'corrupt') writes.push({ key: CORRUPT_KEY, value: storage.getItem(key) });
  writes.push({ key, value: newText });
  writeAll(storage, writes);
}

export function saveSlot(storage, n, state) {
  checkSlot(n);
  replaceWithBackup(storage, slotKey(n), state, `slot ${n} sovrascritto`);
}

export function loadSlot(storage, n) {
  checkSlot(n);
  return readSave(storage, slotKey(n));
}

export function slotStatus(storage, n) {
  checkSlot(n);
  return readSaveStatus(storage, slotKey(n)).status;
}

export function deleteSlot(storage, n) {
  checkSlot(n);
  const prev = readSaveStatus(storage, slotKey(n));
  const writes = [];
  if (prev.status === 'ok') writes.push({ key: BACKUP_KEY, value: serializeBackup(prev.state, `slot ${n} eliminato`) });
  writes.push({ key: slotKey(n), value: null });
  writeAll(storage, writes);
}

// Salvataggio automatico: scrive lo stato corrente (nessun backup: il backup avviene alle sostituzioni).
export function autosave(storage, state) {
  writeSave(storage, AUTOSAVE_KEY, state);
}

export function loadAutosave(storage) {
  return readSave(storage, AUTOSAVE_KEY);
}

export function autosaveStatus(storage) {
  return readSaveStatus(storage, AUTOSAVE_KEY).status;
}

// Sostituisce la carriera corrente, con backup del precedente.
export function replaceAutosave(storage, state, reason) {
  replaceWithBackup(storage, AUTOSAVE_KEY, state, reason);
}

export function listSlots(storage) {
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const n = i + 1;
    const { state, status } = readSaveStatus(storage, slotKey(n));
    return { slot: n, state, status, summary: state ? careerSummary(state) : null };
  });
}

// Esportazione: il file deve poter essere reimportato, quindi rispetta lo stesso limite.
export function exportJson(state) {
  const problem = careerProblem(state);
  if (problem) throw new Error(`Esportazione non possibile: ${problem}`);
  const text = JSON.stringify(state, null, 2);
  if (text.length > MAX_SAVE_CHARS) throw new Error('Esportazione non possibile: il salvataggio supera il limite di 5 MB');
  return text;
}

// Importazione: nessuna modifica allo storage. Il chiamante decide se e come sostituire la carriera.
export function parseImport(text) {
  if (typeof text !== 'string') throw new Error('File non leggibile');
  const clean = text.replace(/^\uFEFF/, '');
  if (clean.length > MAX_SAVE_CHARS) throw new Error('File troppo grande per essere un salvataggio');
  let parsed;
  try {
    parsed = JSON.parse(clean);
  } catch {
    throw new Error('Il file non è un salvataggio completo: JSON non valido o troncato');
  }
  const state = migrateCareer(parsed);
  const problem = careerProblem(state);
  if (problem) throw new Error(`File di salvataggio non valido: ${problem}`);
  return state;
}

export function importJson(text) {
  return parseImport(text);
}

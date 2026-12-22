// Test della fase 1: stato della carriera, rng, salvataggi. Esegui con: node tests/run.js
import assert from 'node:assert/strict';
import { makeRng } from '../js/engine/rng.js';
import { createCareer, validateCareer } from '../js/engine/state.js';
import { CLUBS } from '../js/data/clubs.js';
import {
  saveSlot, loadSlot, autosave, loadAutosave, listSlots, exportJson, importJson, AUTOSAVE_KEY,
} from '../js/storage/saves.js';

// Storage finto con la stessa interfaccia di localStorage.
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

console.log('Calcio Manager — test fase 1');

test('rng con lo stesso seme dà la stessa sequenza', () => {
  const a = makeRng(42);
  const b = makeRng(42);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

test('rng restituisce valori tra 0 (incluso) e 1 (escluso)', () => {
  const r = makeRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = r();
    assert.ok(v >= 0 && v < 1, `valore fuori intervallo: ${v}`);
  }
});

test('createCareer crea una carriera valida', () => {
  const s = createCareer({ clubId: 'torino', managerName: 'Mister Rossi', seed: 1 });
  assert.equal(s.clubId, 'torino');
  assert.equal(s.season, 1);
  assert.equal(s.matchday, 0);
  assert.equal(s.manager.name, 'Mister Rossi');
  assert.ok(validateCareer(s));
});

test('createCareer rifiuta un club sconosciuto', () => {
  assert.throws(() => createCareer({ clubId: 'nope', managerName: 'Ab' }), /Club sconosciuto/);
});

test('createCareer rifiuta un nome troppo corto', () => {
  assert.throws(() => createCareer({ clubId: 'torino', managerName: ' A ' }), /almeno 2/);
});

test('ogni club di partenza ha id, nome e campionato', () => {
  assert.ok(CLUBS.length >= 4);
  for (const c of CLUBS) {
    assert.ok(c.id && c.name && c.league, `club incompleto: ${JSON.stringify(c)}`);
  }
  assert.equal(new Set(CLUBS.map((c) => c.id)).size, CLUBS.length, 'id duplicati');
});

test('salvataggio e caricamento di uno slot', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'napoli', managerName: 'Ancelotti Test', seed: 3 });
  saveSlot(store, 2, s);
  assert.deepEqual(loadSlot(store, 2), s);
  assert.equal(loadSlot(store, 1), null);
});

test('slot fuori intervallo viene rifiutato', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'napoli', managerName: 'Ab', seed: 3 });
  assert.throws(() => saveSlot(store, 0, s));
  assert.throws(() => saveSlot(store, 6, s));
});

test('autosalvataggio separato dagli slot', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'bologna', managerName: 'Thiago Test', seed: 4 });
  autosave(store, s);
  assert.deepEqual(loadAutosave(store), s);
  assert.ok(store.getItem(AUTOSAVE_KEY));
  assert.ok(listSlots(store).every((x) => x.state === null));
});

test('un salvataggio corrotto viene ignorato', () => {
  const store = new MemoryStorage();
  store.setItem(AUTOSAVE_KEY, '{non è json');
  assert.equal(loadAutosave(store), null);
});

test('un salvataggio con club inesistente viene ignorato', () => {
  const store = new MemoryStorage();
  store.setItem(AUTOSAVE_KEY, JSON.stringify({ version: 1, clubId: 'inesistente', manager: { name: 'x' }, season: 1, matchday: 0 }));
  assert.equal(loadAutosave(store), null);
});

test('esportazione e importazione JSON sono reversibili', () => {
  const s = createCareer({ clubId: 'juventus', managerName: 'Allegri Test', seed: 9 });
  assert.deepEqual(importJson(exportJson(s)), s);
});

test('importazione di un file non valido genera un errore', () => {
  assert.throws(() => importJson('{"a":1}'), /non valido/);
});

console.log(`\n${passed} controlli superati.`);

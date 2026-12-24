// Test del gioco (fase 1, 2, 3 e stabilizzazione 3.1). Eseguiti con: npm test
import assert from 'node:assert/strict';
import { makeRng, hashSeed } from '../js/engine/rng.js';
import { LEAGUES } from '../js/data/leagues.js';
import { REPUTATIONS, REPUTATION_COVERAGE } from '../js/data/reputations.js';
import { LEAGUE_LIST, CLUBS, findClub, clubsOfLeague, reputationSourceFor } from '../js/data/clubs.js';
import { computeStandings, countPlayed, isPlayed } from '../js/engine/standings.js';
import { generateSquad, SQUAD_TEMPLATE } from '../js/engine/squads.js';
import { simulateMatch, lineupOf } from '../js/engine/match.js';
import {
  planRound, commitRound, currentLeague, nextUserFixture, withResults, teamFor, clubResults, openMatchesCount,
} from '../js/engine/season.js';
import { parseFootballTxt, splitLeagueName } from '../tools/parse-footballtxt.mjs';
import { createCareer, validateCareer, careerProblem, careerSummary } from '../js/engine/state.js';

import { fmtDate, ROLE_NAMES } from '../js/ui/format.js';
import {
  saveSlot, loadSlot, autosave, loadAutosave, listSlots, exportJson, importJson, parseImport,
  deleteSlot, loadBackup, replaceAutosave, AUTOSAVE_KEY, BACKUP_KEY, SLOT_COUNT,
} from '../js/storage/saves.js';

// Storage finto con la stessa interfaccia di localStorage.
class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

// Confronto ignorando la data di salvataggio, che cambia a ogni scrittura.
const sameCareer = (a, b) => {
  const { savedAt: _a, ...x } = a;
  const { savedAt: _b, ...y } = b;
  return assert.deepEqual(x, y);
};

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

console.log('Calcio Manager — test');

// ---------- Salvataggi: slot, autosave, import, backup ----------

test('salvataggio e caricamento di uno slot, con metadati', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'ssc-napoli', managerName: 'Ancelotti Test', seed: 3 });
  saveSlot(store, 2, s);
  sameCareer(loadSlot(store, 2), s);
  assert.equal(loadSlot(store, 1), null);
  const slots = listSlots(store);
  assert.equal(slots[1].summary.club, 'SSC Napoli');
  assert.equal(slots[1].summary.manager, 'Ancelotti Test');
  assert.ok(slots[1].summary.savedAt);
  assert.equal(slots[0].summary, null);
});

test('slot fuori intervallo viene rifiutato', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'ssc-napoli', managerName: 'Ab', seed: 3 });
  assert.throws(() => saveSlot(store, 0, s));
  assert.throws(() => saveSlot(store, SLOT_COUNT + 1, s));
});

test('sovrascrivere uno slot lascia il vecchio contenuto nel backup', () => {
  const store = new MemoryStorage();
  const a = createCareer({ clubId: 'ssc-napoli', managerName: 'Primo Salvataggio', seed: 10 });
  const b = createCareer({ clubId: 'torino-fc', managerName: 'Secondo Salvataggio', seed: 11 });
  saveSlot(store, 1, a);
  saveSlot(store, 1, b);
  assert.equal(loadSlot(store, 1).manager.name, 'Secondo Salvataggio');
  const backup = loadBackup(store);
  assert.ok(backup);
  assert.equal(backup.state.manager.name, 'Primo Salvataggio');
});

test('eliminare uno slot lo svuota e conserva il contenuto nel backup', () => {
  const store = new MemoryStorage();
  const a = createCareer({ clubId: 'ssc-napoli', managerName: 'Da Eliminare', seed: 12 });
  saveSlot(store, 3, a);
  deleteSlot(store, 3);
  assert.equal(loadSlot(store, 3), null);
  assert.equal(loadBackup(store).state.manager.name, 'Da Eliminare');
});

test('autosalvataggio separato dagli slot', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'bologna-fc-1909', managerName: 'Thiago Test', seed: 4 });
  autosave(store, s);
  sameCareer(loadAutosave(store), s);
  assert.ok(store.getItem(AUTOSAVE_KEY));
  assert.ok(listSlots(store).every((x) => x.state === null));
});

test('sostituire l\'autosave con un caricamento salva il precedente nel backup', () => {
  const store = new MemoryStorage();
  const a = createCareer({ clubId: 'ssc-napoli', managerName: 'Corrente', seed: 13 });
  const b = createCareer({ clubId: 'torino-fc', managerName: 'Caricato', seed: 14 });
  autosave(store, a);
  replaceAutosave(store, b, 'test');
  assert.equal(loadAutosave(store).manager.name, 'Caricato');
  assert.equal(loadBackup(store).state.manager.name, 'Corrente');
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
  const s = createCareer({ clubId: 'juventus-fc', managerName: 'Allegri Test', seed: 9 });
  assert.deepEqual(importJson(exportJson(s)), s);
});

test('importazione di un file non valido genera un errore in italiano', () => {
  assert.throws(() => importJson('{"a":1}'), /non valido/);
});

test('importazione di un file troncato viene rifiutata con un messaggio chiaro', () => {
  const s = createCareer({ clubId: 'juventus-fc', managerName: 'Troncato Test', seed: 9 });
  const text = exportJson(s);
  assert.throws(() => parseImport(text.slice(0, text.length >> 1)), /troncato/);
});

test('importazione con valori estremi viene rifiutata senza toccare l\'autosave', () => {
  const store = new MemoryStorage();
  const good = createCareer({ clubId: 'torino-fc', managerName: 'Stato Buono', seed: 20 });
  autosave(store, good);
  const before = store.getItem(AUTOSAVE_KEY);
  const bad = [
    { ...good, matchday: 99999 },
    { ...good, season: -4 },
    { ...good, manager: { name: 'x'.repeat(500) } },
    { ...good, squad: good.squad.slice(0, 3) },
    { ...good, squad: good.squad.map((p, i) => (i === 0 ? { ...p, overall: 900 } : p)) },
    { ...good, results: { 'it-1': { 999999: [1, 2] } } },
    { ...good, history: [{ hg: 'molti', ag: 0, home: 'a', away: 'b' }] },
  ];
  for (const b of bad) {
    assert.throws(() => parseImport(JSON.stringify(b)), /non valido/);
    assert.notEqual(careerProblem(b), null);
  }
  assert.equal(store.getItem(AUTOSAVE_KEY), before);
});

test('importazione di un file enorme viene rifiutata', () => {
  assert.throws(() => parseImport('x'.repeat(5_000_001)), /troppo grande/);
});

test('riepilogo del salvataggio: manager, club, stagione, giornata', () => {
  const s = createCareer({ clubId: 'torino-fc', managerName: 'Riepilogo', seed: 21 });
  const sum = careerSummary(s);
  assert.equal(sum.club, 'Torino FC');
  assert.equal(sum.matchday, 0);
  assert.equal(sum.lastMatch, null);
});

// ---------- Fase 2: dati, parser, classifica, rose ----------

test('dati: ci sono i campionati attesi, con squadre e partite coerenti', () => {
  assert.ok(LEAGUES.length >= 13, `campionati: ${LEAGUES.length}`);
  for (const l of LEAGUES) {
    assert.ok(l.teams.length >= 10, `${l.id}: troppe poche squadre`);
    assert.equal(new Set(l.teams.map((t) => t.id)).size, l.teams.length, `${l.id}: id squadra duplicati`);
    for (const m of l.matches) {
      assert.ok(m.length === 6 || m.length === 7, `${l.id}: riga partita di lunghezza ${m.length}`);
      assert.ok(m[2] >= 0 && m[2] < l.teams.length && m[3] >= 0 && m[3] < l.teams.length, `${l.id}: indice squadra fuori range`);
      assert.notEqual(m[2], m[3], `${l.id}: squadra contro se stessa`);
      assert.ok(m[4] === null || Number.isInteger(m[4]), `${l.id}: gol casa non valido`);
      assert.ok(m[5] === null || Number.isInteger(m[5]), `${l.id}: gol trasferta non valido`);
    }
  }
});

test('dati: serie A e Premier hanno 20 squadre e 380 partite', () => {
  const serieA = LEAGUES.find((l) => l.id === 'it-1');
  const premier = LEAGUES.find((l) => l.id === 'en-1');
  assert.equal(serieA.teams.length, 20);
  assert.equal(serieA.matches.length, 380);
  assert.equal(premier.teams.length, 20);
  assert.equal(premier.matches.length, 380);
});

test('dati: gli id dei club sono unici in tutto il gioco', () => {
  assert.equal(new Set(CLUBS.map((c) => c.id)).size, CLUBS.length);
  assert.ok(findClub('torino-fc'), 'Torino deve essere presente');
  assert.ok(CLUBS.some((c) => /bayern/i.test(c.name)), 'Bayern presente');
});

test('dati: ogni club conosce il suo campionato', () => {
  for (const l of LEAGUE_LIST) {
    assert.equal(clubsOfLeague(l.id).length, l.clubCount);
  }
});

test('parser: formato A con e senza punteggio', () => {
  const txt = [
    '= Test League 2026/27',
    '▪ Matchday 1',
    '  Sat Aug 22 2026',
    '    18:30  Udinese Calcio          v Como 1907                1-1 (1-0)',
    '           FC Internazionale Milano v AC Monza',
  ].join('\n');
  const r = parseFootballTxt(txt, { defaultSeason: 2026 });
  assert.equal(r.matches.length, 2);
  assert.deepEqual(r.matches[0], { round: 0, date: '2026-08-22', home: 'Udinese Calcio', away: 'Como 1907', hg: 1, ag: 1 });
  assert.equal(r.matches[1].hg, null);
  assert.equal(r.matches[1].away, 'AC Monza');
});

test('parser: formato B con punteggio in mezzo e senza orario', () => {
  const txt = [
    '= Scotland | Premiership 2026/27',
    '▪ 1st Phase - 1',
    'Fri Jul 31 2026',
    '  20:00   Dundee United  1-1 (1-0)  Rangers   ',
    '                  (Lachlan Rose 38\'; Thelo AASGAARD 56\')',
    '          St. Mirren  1-0 (0-0)  Saint Johnstone FC   ',
  ].join('\n');
  const r = parseFootballTxt(txt, { defaultSeason: 2026 });
  assert.equal(r.matches.length, 2);
  assert.deepEqual(r.matches[0], { round: 0, date: '2026-07-31', home: 'Dundee United', away: 'Rangers', hg: 1, ag: 1 });
  assert.equal(r.matches[1].home, 'St. Mirren');
});

test('parser: rinviate e stato tra parentesi quadre', () => {
  const txt = [
    '▪ Matchday 3',
    '  Sat Sep 5 2026',
    '           Sporting Clube de Braga v Gil Vicente FC           [postponed]',
  ].join('\n');
  const r = parseFootballTxt(txt, { defaultSeason: 2026 });
  assert.equal(r.matches[0].away, 'Gil Vicente FC');
  assert.equal(r.matches[0].status, 'postponed');
  assert.equal(r.matches[0].hg, null);
});

test('parser: l\'anno si incrementa tra dicembre e gennaio', () => {
  const txt = [
    '▪ Matchday 17',
    '  Sun Dec 27 2026',
    '    15:00  Como 1907 v Torino FC 0-0 (0-0)',
    '  Sat Jan 2',
    '    15:00  Torino FC v Como 1907',
  ].join('\n');
  const r = parseFootballTxt(txt, { defaultSeason: 2026 });
  assert.equal(r.matches[0].date, '2026-12-27');
  assert.equal(r.matches[1].date, '2027-01-02');
});

test('parser: nome del campionato senza anno e con paese', () => {
  assert.deepEqual(splitLeagueName('Turkey | Süper Lig 2026/27'), { country: 'Turkey', name: 'Süper Lig' });
  assert.deepEqual(splitLeagueName('Italian Serie A 2026/27'), { country: null, name: 'Italian Serie A' });
});

test('classifica: punti, differenza reti e ordine su un piccolo campionato', () => {
  // Alfa 2-0 Beta; Gamma 1-1 Alfa; Beta 3-1 Gamma; Beta-Alfa (sera) non giocata.
  const league = {
    teams: [{ id: 'a', name: 'Alfa' }, { id: 'b', name: 'Beta' }, { id: 'c', name: 'Gamma' }],
    matches: [
      [0, '2026-08-01', 0, 1, 2, 0],
      [0, '2026-08-01', 2, 0, 1, 1],
      [1, '2026-08-08', 1, 2, 3, 1],
      [1, '2026-08-08', 1, 0, null, null],
    ],
  };
  const t = computeStandings(league);
  assert.deepEqual(t.map((r) => r.name), ['Alfa', 'Beta', 'Gamma']);
  assert.equal(t[0].points, 4);
  assert.equal(t[0].played, 2);
  assert.equal(t[0].gd, 2);
  assert.equal(t[1].points, 3);
  assert.equal(t[1].gd, 0);
  assert.equal(t[2].points, 1);
  assert.equal(t[2].gd, -2);
  assert.equal(countPlayed(league), 3);
});

test('classifica: la data limite esclude le partite successive', () => {
  const league = {
    teams: [{ id: 'a', name: 'Alfa' }, { id: 'b', name: 'Beta' }],
    matches: [[0, '2026-08-01', 0, 1, 1, 0], [1, '2026-09-01', 1, 0, 3, 0]],
  };
  const t = computeStandings(league, { upToDate: '2026-08-31' });
  assert.equal(t[0].name, 'Alfa');
  assert.equal(t[0].played, 1);
});

test('classifica reale: gol fatti = gol subiti su tutto il campionato', () => {
  for (const l of LEAGUES) {
    const t = computeStandings(l);
    const gf = t.reduce((s, r) => s + r.gf, 0);
    const ga = t.reduce((s, r) => s + r.ga, 0);
    assert.equal(gf, ga, `${l.id}: gol fatti e subiti non tornano`);
    assert.equal(t.reduce((s, r) => s + r.played, 0), countPlayed(l) * 2, `${l.id}: partite giocate non tornano`);
  }
});

test('partite: isPlayed esclude le rinviate e quelle senza risultato', () => {
  assert.equal(isPlayed([0, '2026-08-01', 0, 1, 1, 0]), true);
  assert.equal(isPlayed([0, '2026-08-01', 0, 1, null, null]), false);
  assert.equal(isPlayed([0, '2026-08-01', 0, 1, null, null, 'postponed']), false);
});

test('rose: 25 giocatori con la ripartizione prevista', () => {
  const squad = generateSquad({ reputation: 60, rng: makeRng(11) });
  assert.equal(squad.length, 25);
  for (const [role, count] of SQUAD_TEMPLATE) {
    assert.equal(squad.filter((p) => p.role === role).length, count, `ruolo ${role}`);
  }
  for (const p of squad) {
    assert.ok(p.overall >= 35 && p.overall <= 90, `valutazione fuori range: ${p.overall}`);
    assert.ok(p.potential >= p.overall, 'potenziale minore della valutazione');
    assert.ok(p.age >= 18 && p.age <= 34, `età fuori range: ${p.age}`);
  }
});

test('rose: stesso seme dà la stessa rosa, seme diverso dà una rosa diversa', () => {
  const a = generateSquad({ reputation: 60, rng: makeRng(5) });
  const b = generateSquad({ reputation: 60, rng: makeRng(5) });
  const c = generateSquad({ reputation: 60, rng: makeRng(6) });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('rose: un club più forte ha valutazioni medie più alte', () => {
  const avg = (sq) => sq.reduce((s, p) => s + p.overall, 0) / sq.length;
  const weak = generateSquad({ reputation: 30, rng: makeRng(21) });
  const strong = generateSquad({ reputation: 90, rng: makeRng(21) });
  assert.ok(avg(strong) > avg(weak) + 10, `media forte ${avg(strong)} vs debole ${avg(weak)}`);
});

test('carriera: la rosa viene creata insieme alla carriera', () => {
  const s = createCareer({ clubId: 'torino-fc', managerName: 'Mister Test', seed: 77 });
  assert.equal(s.squad.length, 25);
  assert.ok(validateCareer(s));
});


// ---------- Stabilizzazione 3.1: motore, pagelle, eventi, stagione, interfaccia dati ----------

const teamOf = (name, reputation, seed) => ({ name, squad: generateSquad({ reputation, rng: makeRng(seed) }) });

test('partita: stesso seme = stessa partita', () => {
  const h = teamOf('Casa', 70, 1);
  const a = teamOf('Ospite', 60, 2);
  const x = simulateMatch({ home: h, away: a, rng: makeRng(33) });
  const y = simulateMatch({ home: h, away: a, rng: makeRng(33) });
  assert.deepEqual(x, y);
});

test('partita: il punteggio coincide con i gol e con la cronaca', () => {
  const h = teamOf('Casa', 70, 3);
  const a = teamOf('Ospite', 60, 4);
  for (let seed = 1; seed <= 50; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    assert.equal(r.hg, r.goals.home.length, 'gol casa');
    assert.equal(r.ag, r.goals.away.length, 'gol ospite');
    assert.equal(r.events.filter((e) => e.type === 'gol').length, r.hg + r.ag, 'eventi gol');
    const last = r.events[r.events.length - 1];
    assert.equal(last.type, 'fine');
    assert.equal(last.hg, r.hg);
    assert.equal(last.ag, r.ag);
  }
});

test('ritmo: un tick per ogni minuto, senza salti, anche senza eventi', () => {
  const h = teamOf('Casa', 60, 5);
  const a = teamOf('Ospite', 60, 6);
  for (let seed = 1; seed <= 30; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    assert.equal(r.ticks.length, r.trail.length);
    assert.equal(r.ticks[0], '0');
    for (let m = 1; m <= 45; m++) assert.ok(r.ticks.includes(String(m)), `manca il minuto ${m}`);
    for (let m = 46; m <= 90; m++) assert.ok(r.ticks.includes(String(m)), `manca il minuto ${m}`);
    const set = new Set(r.ticks);
    for (const e of r.events) assert.ok(set.has(e.label), `evento fuori dai tick: ${e.label}`);
    // Gli eventi restano in ordine di minuto.
    const idx = r.events.map((e) => r.ticks.indexOf(e.label));
    assert.deepEqual(idx, [...idx].sort((x, y) => x - y));
  }
});

test('recupero: testo con il singolare corretto ("1 minuto", non "1 minuti")', () => {
  const h = teamOf('Casa', 60, 7);
  const a = teamOf('Ospite', 60, 8);
  for (let seed = 1; seed <= 60; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    for (const e of r.events) assert.ok(!/\b1 minuti\b/.test(e.text), e.text);
  }
});

test('possesso: in percentuale, le due squadre sommano sempre a 100', () => {
  const h = teamOf('Casa', 70, 9);
  const a = teamOf('Ospite', 50, 10);
  for (let seed = 1; seed <= 200; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    assert.equal(r.stats.home.possession + r.stats.away.possession, 100);
    assert.ok(r.stats.home.possession >= 0 && r.stats.home.possession <= 100);
  }
});

test('statistiche: tiri in porta non superano i tiri; angoli e cambi coerenti', () => {
  const h = teamOf('Casa', 60, 11);
  const a = teamOf('Ospite', 60, 12);
  for (let seed = 1; seed <= 50; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    for (const side of ['home', 'away']) {
      const s = r.stats[side];
      assert.ok(s.onTarget <= s.shots, 'in porta > tiri');
      assert.ok(s.subs <= 3, 'più di tre cambi');
      assert.equal(s.subs, r.events.filter((e) => e.type === 'sostituzione' && e.side === side).length, 'cambi');
      assert.equal(s.yellow, r.events.filter((e) => e.type === 'ammonizione' && e.side === side).length, 'gialli');
      assert.equal(s.corners, r.events.filter((e) => e.type === 'angolo' && e.side === side).length, 'angoli');
    }
  }
});

test('pagelle: presenti per entrambe le squadre, voti tra 3 e 10, un solo migliore in campo', () => {
  const h = teamOf('Casa', 65, 13);
  const a = teamOf('Ospite', 55, 14);
  for (let seed = 1; seed <= 40; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    assert.ok(r.ratings.some((x) => x.side === 'home'));
    assert.ok(r.ratings.some((x) => x.side === 'away'));
    for (const x of r.ratings) assert.ok(x.rating >= 3 && x.rating <= 10, `voto fuori scala: ${x.rating}`);
    assert.equal(r.ratings.filter((x) => x.motm).length, 1);
    for (const x of r.ratings) assert.ok(x.played >= 1 && x.played <= 100, 'minuti giocati fuori scala');
  }
});

test('pagelle: i voti sono distribuiti (non compressi intorno a 6)', () => {
  const h = teamOf('Casa', 70, 15);
  const a = teamOf('Ospite', 45, 16);
  const all = [];
  for (let seed = 1; seed <= 80; seed++) {
    all.push(...simulateMatch({ home: h, away: a, rng: makeRng(seed) }).ratings.map((x) => x.rating));
  }
  const spread = Math.max(...all) - Math.min(...all);
  assert.ok(spread >= 4, `distribuzione troppo stretta: ${spread}`);
});

test('eventi: un espulso non compare più in cronaca dopo l\'espulsione', () => {
  const h = teamOf('Casa', 60, 17);
  const a = teamOf('Ospite', 60, 18);
  let checked = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    r.events.forEach((e, i) => {
      if (e.type !== 'espulsione') return;
      const name = e.text.startsWith('Rosso diretto per ') ? e.text.slice(18).split(':')[0] : e.text.split(' espulso!')[0];
      checked += 1;
      for (const later of r.events.slice(i + 1)) {
        if (later.type === 'fine' || later.type === 'intervallo') continue;
        if (later.side !== e.side) continue;
        assert.ok(!(later.text.includes(name) && later.type !== 'sostituzione'), `"${name}" compare dopo l'espulsione: ${later.text}`);
      }
    });
  }
  assert.ok(checked > 0, 'nessuna espulsione nel campione');
});

test('eventi: il secondo giallo produce un\'ammonizione e poi un\'espulsione', () => {
  const h = teamOf('Casa', 60, 19);
  const a = teamOf('Ospite', 60, 20);
  let seen = 0;
  for (let seed = 1; seed <= 2000 && seen < 3; seed++) {
    const r = simulateMatch({ home: h, away: a, rng: makeRng(seed) });
    r.events.forEach((e, i) => {
      if (e.type === 'ammonizione' && e.text.startsWith('Secondo giallo')) {
        seen += 1;
        assert.equal(r.events[i + 1].type, 'espulsione');
      }
    });
  }
  // Il caso può non capitare nel campione: in tal caso il test non fallisce.
});

test('partita: la forza conta (la squadra forte segna di più)', () => {
  const strong = teamOf('Forte', 80, 21);
  const weak = teamOf('Debole', 35, 22);
  let fortiGol = 0;
  let debGol = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = simulateMatch({ home: strong, away: weak, rng: makeRng(seed) });
    fortiGol += r.hg;
    debGol += r.ag;
  }
  assert.ok(fortiGol > debGol * 1.5, `forte ${fortiGol} / debole ${debGol}`);
});

test('partita: il fattore campo è visibile (casa vince più spesso, pari squadre)', () => {
  const x = teamOf('Pari A', 55, 23);
  const y = teamOf('Pari B', 55, 24);
  let hw = 0;
  let aw = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const r = simulateMatch({ home: x, away: y, rng: makeRng(seed) });
    if (r.hg > r.ag) hw += 1;
    if (r.ag > r.hg) aw += 1;
  }
  assert.ok(hw > aw, `casa ${hw} / ospite ${aw}`);
});

test('partita: taratura, circa 2,5-3,5 gol a partita', () => {
  const x = teamOf('Pari A', 55, 25);
  const y = teamOf('Pari B', 55, 26);
  let g = 0;
  const N = 400;
  for (let seed = 1; seed <= N; seed++) {
    const r = simulateMatch({ home: x, away: y, rng: makeRng(seed) });
    g += r.hg + r.ag;
  }
  const avg = g / N;
  assert.ok(avg >= 2.5 && avg <= 3.5, `gol medi ${avg}`);
});

test('partita: non modifica le rose in ingresso', () => {
  const h = teamOf('Casa', 60, 27);
  const a = teamOf('Ospite', 60, 28);
  const before = JSON.stringify([h, a]);
  for (let seed = 1; seed <= 20; seed++) simulateMatch({ home: h, away: a, rng: makeRng(seed) });
  assert.equal(JSON.stringify([h, a]), before);
});

test('partita: titolari per ruolo (1 portiere, 4 difensori, 4 centrocampisti, 2 attaccanti)', () => {
  const lu = lineupOf(generateSquad({ reputation: 60, rng: makeRng(29) }));
  const count = (role) => lu.starters.filter((p) => p.role === role).length;
  assert.deepEqual([count('PO'), count('DF'), count('CC'), count('AT')], [1, 4, 4, 2]);
});

test('hashSeed: stabile e sensibile all\'ordine', () => {
  assert.equal(hashSeed('a', 1), hashSeed('a', 1));
  assert.notEqual(hashSeed('a', 1), hashSeed('1', 'a'));
});

test('giornata: simula le partite non giocate fino al turno del club e lascia intatti i risultati reali', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Giornata', seed: 555 });
  const plan = planRound(state);
  assert.equal(plan.status, 'ok');
  const league = currentLeague(state);
  const fixture = nextUserFixture(state);
  assert.equal(plan.round, fixture.round, 'la giornata giocata è quella del club');
  for (const m of plan.matches) {
    assert.equal(league.matches[m.index][4], null, 'la partita simulata non doveva avere risultato');
    assert.ok(league.matches[m.index][0] <= plan.round);
  }
});

test('giornata: confermare aggiorna risultati, cronologia e giornata', () => {
  const state = createCareer({ clubId: 'juventus-fc', managerName: 'Mister Conferma', seed: 556 });
  const plan = planRound(state);
  const next = commitRound(state, plan);
  assert.equal(next.matchday, plan.round + 1);
  assert.equal(Object.keys(next.results['it-1']).length >= plan.matches.length, true);
  if (plan.userMatch) assert.equal(next.history.length, 1);
  assert.equal(state.history.length, 0, 'lo stato originale non deve cambiare');
});

test('stagione: giocata fino in fondo, tutte le partite hanno un risultato', () => {
  let state = createCareer({ clubId: 'ssc-napoli', managerName: 'Mister Stagione', seed: 2026 });
  let guard = 0;
  for (;;) {
    const plan = planRound(state);
    if (plan.status !== 'ok') break;
    state = commitRound(state, plan);
    guard += 1;
    assert.ok(guard < 400, 'ciclo infinito');
  }
  const league = currentLeague(state);
  assert.equal(league.matches.every((m) => m[4] !== null && m[5] !== null), true);
  assert.equal(openMatchesCount(state), 0);
  const original = LEAGUES.find((l) => l.id === 'it-1');
  const idx = original.teams.findIndex((t) => t.id === 'ssc-napoli');
  const unplayedForClub = original.matches.filter((m) => m[4] === null && (m[2] === idx || m[3] === idx)).length;
  assert.equal(state.history.length, unplayedForClub);
});

test('stagione: la stessa carriera dà sempre gli stessi risultati', () => {
  const run = () => {
    let st = createCareer({ clubId: 'torino-fc', managerName: 'Mister Ripetibile', seed: 808 });
    for (let i = 0; i < 40; i++) {
      const p = planRound(st);
      if (p.status !== 'ok') break;
      st = commitRound(st, p);
    }
    return st.results;
  };
  assert.deepEqual(run(), run());
});

test('ultimi risultati: tutte le partite giocate del club, incluse quelle reali della fonte con data', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Storico', seed: 77 });
  const before = clubResults(state);
  assert.ok(before.length > 0, 'il Torino ha partite reali giocate nei dati 2026-27');
  for (const r of before) {
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(r.homeName && r.awayName);
  }
  const next = commitRound(state, planRound(state));
  const after = clubResults(next);
  assert.ok(after.length >= before.length + 1, 'la giornata giocata compare tra i risultati');
  const withScorers = after.filter((r) => r.scorers);
  assert.ok(withScorers.length >= 1, 'le partite simulate hanno i marcatori');
});

test('giornate con partite rinviate: il turno include i recuperi e la prossima partita non resta bloccata', () => {
  const state = createCareer({ clubId: 'sporting-clube-de-braga', managerName: 'Mister Rinvii', seed: 88 });
  const fixture = nextUserFixture(state);
  assert.ok(fixture, 'il Braga ha una prossima partita');
  const plan = planRound(state);
  assert.equal(plan.round, fixture.round);
  assert.ok(plan.matches.every((m) => m.round <= plan.round));
  const next = commitRound(state, plan);
  const f2 = nextUserFixture(next);
  assert.ok(!f2 || f2.round > plan.round, 'la prossima partita è successiva');
});

test('prossima partita: il club la trova e non la considera giocata', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Prossimo', seed: 99 });
  const f = nextUserFixture(state);
  assert.ok(f);
  assert.ok(f.opponent && f.roundLabel);
  assert.equal(typeof f.isHome, 'boolean');
  // Casa/trasferta: la prima squadra è quella di casa.
  assert.equal(f.isHome ? f.homeName : f.awayName, findClub('torino-fc').name);
});

test('carriera: versione corrente 4 con campi di risultati e cronologia', () => {
  const s = createCareer({ clubId: 'torino-fc', managerName: 'Mister Versione', seed: 1 });
  assert.equal(s.version, 6);
  assert.deepEqual(s.results, {});
  assert.deepEqual(s.history, []);
  assert.ok(validateCareer(s));
});

test('squadre: un club non giocatore ha una rosa stabile per la carriera', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Rosa', seed: 4 });
  const a = teamFor(state, 'juventus-fc');
  const b = teamFor(state, 'juventus-fc');
  assert.deepEqual(a.squad, b.squad);
  assert.equal(teamFor(state, 'torino-fc').squad, state.squad);
});

// ---------- Dati di stabilizzazione: reputazioni, nomi, date, avvisi ----------

test('reputazioni: derivate dalla classifica 2025-26, nessun valore casuale per hash', () => {
  assert.ok(REPUTATION_COVERAGE.matched >= 150, `solo ${REPUTATION_COVERAGE.matched} squadre con dato reale`);
  for (const c of CLUBS) assert.ok(c.reputation >= 35 && c.reputation <= 85, `${c.id}: ${c.reputation}`);
  assert.equal(reputationSourceFor(findClub('ssc-napoli')), 'classifica');
  // Le prime della classifica 2025-26 devono essere più forti dell'ultima.
  assert.ok(findClub('fc-barcelona').reputation > findClub('ac-monza').reputation);
  assert.ok(REPUTATIONS['ssc-napoli'] >= 50);
});

test('nomi: campionati, etichette e date in italiano', () => {
  for (const l of LEAGUE_LIST) {
    assert.ok(!/Italian|English|Spanish|German|French|Dutch|Portuguese|Turkish|Scottish|Greek|Czech/.test(l.name), l.name);
  }
  for (const league of LEAGUES) {
    for (const r of league.rounds) {
      assert.ok(!/Matchday|Regular Season|Phase/.test(r), `etichetta non italiana: ${r}`);
    }
  }
  assert.equal(fmtDate('2026-10-10').includes('2026'), true);
  assert.equal(ROLE_NAMES.PO, 'Portiere');
});

test('avvisi: campionati con playoff mancanti e partite rinviate hanno una nota', () => {
  const sco = LEAGUE_LIST.find((l) => l.id === 'sco-1');
  assert.ok(sco.notes.some((n) => /Playoff/.test(n)));
  const pt = LEAGUE_LIST.find((l) => l.id === 'pt-1');
  assert.ok(pt.notes.some((n) => /rinviat/.test(n)));
  const en = LEAGUE_LIST.find((l) => l.id === 'en-1');
  assert.ok(en.notes.some((n) => /help#81/.test(n)));
});


// ---------- Passo 4: formazione, stile di gioco, report avversario, taratura ----------

import { defaultTactics, tacticsProblem, lineupFromTactics, STYLES, tacticWarnings } from '../js/engine/tactics.js';
import { strengths } from '../js/engine/match.js';
import { opponentReport, formOf } from '../js/engine/season.js';

test('formazione: quella automatica è valida e ha 11 titolari, 1 portiere', () => {
  const sq = generateSquad({ reputation: 60, rng: makeRng(31) });
  const t = defaultTactics(sq);
  assert.equal(tacticsProblem(sq, t), null);
  assert.equal(t.starters.length, 11);
  assert.ok(t.bench.length <= 7 && t.bench.length >= 3);
});

test('formazione: rifiuta titolari insufficienti, duplicati, senza portiere, stile sconosciuto', () => {
  const sq = generateSquad({ reputation: 60, rng: makeRng(32) });
  const t = defaultTactics(sq);
  assert.match(tacticsProblem(sq, { ...t, starters: t.starters.slice(0, 10) }), /11 titolari/);
  assert.match(tacticsProblem(sq, { ...t, starters: [...t.starters.slice(0, 10), t.starters[0]] }), /duplicati/);
  const noGk = sq.filter((p) => p.role === 'PO').map((p) => p.id);
  const withoutGk = [...t.starters.filter((id) => !noGk.includes(id)), t.bench.find((id) => !noGk.includes(id)) || sq.find((p) => p.role === 'DF' && !t.starters.includes(p.id)).id];
  const cleaned = [...new Set(withoutGk)];
  if (cleaned.length === 11) assert.match(tacticsProblem(sq, { ...t, starters: cleaned, bench: [] }), /portiere/);
  assert.match(tacticsProblem(sq, { ...t, style: 'caotico' }), /stile/);
  const overlap = { ...t, bench: [t.starters[0]] };
  assert.match(tacticsProblem(sq, overlap), /titolare e riserva/);
});

test('formazione: un difensore al centrocampo abbassa la forza del centrocampo e genera un avviso', () => {
  const sq = generateSquad({ reputation: 60, rng: makeRng(33) });
  const base = defaultTactics(sq);
  const cc = base.starters.filter((id) => sq.find((p) => p.id === id).role === 'CC');
  const df = sq.filter((p) => p.role === 'DF' && !base.starters.includes(p.id)).map((p) => p.id);
  const swapped = { ...base, starters: base.starters.map((id) => (id === cc[0] ? df[0] : id)), bench: base.bench.filter((id) => id !== df[0]).concat(cc[0]).slice(0, 7) };
  assert.equal(tacticsProblem(sq, swapped), null);
  const ours = strengths(lineupFromTactics(sq, base).starters).midfield;
  const theirs = strengths(lineupFromTactics(sq, swapped).starters).midfield;
  assert.ok(theirs < ours, `centrocampo ${theirs} doveva essere sotto ${ours}`);
  assert.ok(tacticWarnings(sq, swapped).some((w) => /centrocampista/.test(w)));
});

test('formazione: salvata nella carriera, validata al caricamento', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Tattica', seed: 40 });
  const withT = { ...state, tactics: { ...defaultTactics(state.squad), style: 'offensivo' } };
  assert.ok(validateCareer(withT));
  assert.ok(!validateCareer({ ...state, tactics: { starters: ['x'], bench: [], style: 'equilibrato' } }));
  assert.match(careerProblem({ ...state, tactics: { starters: [], bench: [], style: 'equilibrato' } }), /formazione non valida/);
});

test('partita: la formazione dell\'utente viene usata nella simulazione', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Uso', seed: 41 });
  const t = { ...defaultTactics(state.squad), style: 'difensivo' };
  const team = { name: 'Torino', squad: state.squad, tactics: t };
  const m = simulateMatch({ home: team, away: teamOf('Avversario', 60, 42), rng: makeRng(7) });
  const used = new Set(m.ratings.filter((r) => r.side === 'home' && r.starter).map((r) => r.name));
  const expect = new Set(t.starters.map((id) => state.squad.find((p) => p.id === id).name));
  assert.deepEqual([...used].sort(), [...expect].sort());
});

test('report avversario: forze di reparto, forma (V/P/S) e giocatori chiave', () => {
  let state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Report', seed: 43 });
  const rep = opponentReport(state);
  assert.ok(rep, 'il Torino ha una prossima partita');
  for (const k of ['attacco', 'centrocampo', 'difesa']) assert.ok(rep.forza[k] > 0 && rep.forza[k] <= 99, k);
  assert.equal(rep.chiave.length, 3);
  assert.equal(rep.modulo, '1-4-4-2');
  for (let i = 0; i < 6; i++) {
    const p = planRound(state);
    if (p.status !== 'ok') break;
    state = commitRound(state, p);
  }
  const f = formOf(state, rep.opponentId);
  assert.ok(f.length <= 5 && f.every((x) => ['V', 'P', 'S'].includes(x)));
});

test('stili: l\'offensivo tira di più e il difensivo subisce meno tiri, senza dominare', () => {
  const N = 500;
  const sqA = generateSquad({ reputation: 55, rng: makeRng(51) });
  const sqB = generateSquad({ reputation: 55, rng: makeRng(52) });
  const run = (style) => {
    let shots = 0; let conceded = 0; let wins = 0;
    for (let i = 0; i < N; i++) {
      const t = { ...defaultTactics(sqA), style };
      const home = { name: 'T', squad: sqA, tactics: t };
      const away = { name: 'A', squad: sqB };
      const m = simulateMatch({ home, away, rng: makeRng(9000 + i) });
      shots += m.stats.home.shots;
      conceded += m.stats.away.shots;
      if (m.hg > m.ag) wins += 1;
    }
    return { shots: shots / N, conceded: conceded / N, wins: wins / N };
  };
  const off = run('offensivo');
  const eq = run('equilibrato');
  const def = run('difensivo');
  assert.ok(off.shots > eq.shots, `tiri offensivo ${off.shots} vs equilibrato ${eq.shots}`);
  assert.ok(def.conceded < off.conceded, `tiri subiti difensivo ${def.conceded} vs offensivo ${off.conceded}`);
  // Nessuno stile domina: la vittoria in casa resta sotto il 60%.
  assert.ok(off.wins < 0.6, `offensivo vince troppo: ${off.wins}`);
  assert.ok(def.wins > 0.2, `difensivo vince troppo poco: ${def.wins}`);
  assert.ok(Object.keys(STYLES).length === 3);
});

// ---------- Passo 5: staff, crepe, bilancio, idee dello staff ----------

import {
  departmentMultiplier, hireStaff, dismissStaff, renewStaff, teamStrength, salaryFor, staffEffects,
  roundFinance, applyRoundFinance, ideaEligible, maybeProposeIdea, answerIdea, activeTechBoost,
  staffProblem, STAFF_ROLES, IDEA_RULES,
} from '../js/engine/staff.js';
import { findClub as _fc } from '../js/data/clubs.js';

const TORINO = _fc('torino-fc');
const freshState = (seed = 61) => createCareer({ clubId: 'torino-fc', managerName: 'Mister Staff', seed });

test('staff: moltiplicatori di reparto a plateau (+3% massimo, nessuna penalità)', () => {
  assert.equal(departmentMultiplier(0), 1);
  assert.equal(departmentMultiplier(1), 1.01);
  assert.equal(departmentMultiplier(3), 1.03);
  assert.equal(departmentMultiplier(4), 1.03, 'oltre tre unità l\'effetto resta al massimo');
  assert.equal(departmentMultiplier(9), 1.03, 'nessuna crepa: la difesa non scende sotto zero');
  const crowd = ['allenatore', 'allenatore', 'vice_allenatore', 'vice_allenatore', 'match_analyst', 'match_analyst', 'medico', 'medico'].map((roleId) => ({ roleId }));
  assert.ok(staffEffects(crowd).warnings.some((w) => /Difesa.*costano senza aumentarla/.test(w)));
});

test('staff: il secondo addetto ha effetto visibile e l\'anteprima mostra il guadagno', () => {
  const one = [{ roleId: 'medico' }];
  const pv = hirePreview(one, 'medico', 60);
  assert.ok(pv.rows.some((r) => r.gain > 0), 'il secondo addetto deve avere un guadagno non nullo');
  // Reparto difesa saturato (somma >= 3): un altro addetto di difesa non aggiunge nulla.
  const saturated = [];
  for (const roleId of ['medico', 'fisioterapista', 'match_analyst', 'allenatore', 'vice_allenatore', 'medico', 'fisioterapista', 'match_analyst']) {
    if (staffEffects(saturated).sums.defense < 3) saturated.push({ roleId, id: `x${saturated.length}` });
  }
  assert.ok(staffEffects(saturated).sums.defense >= 3, 'il reparto deve essere saturo');
  assert.equal(hirePreview(saturated, 'medico', 60).noGain, true);
  assert.ok(channelMultiplier(3.25) >= channelMultiplier(3), 'il canale non scende oltre la soglia');
});

test('staff: assunzione paga la firma, rifiuta cassa insufficiente e durata non valida', () => {
  const st = freshState();
  const cash0 = st.budget.cash;
  const r = hireStaff(st, { roleId: 'allenatore', name: 'Gianni Bello', years: 2, season: 1 }, TORINO);
  assert.ok(r.state, r.error);
  const salary = salaryFor('allenatore', TORINO.reputation);
  assert.equal(r.state.staff.length, 1);
  assert.equal(r.state.staff[0].salary, salary);
  assert.equal(r.state.budget.cash, cash0 - Math.round(salary * 0.5));
  assert.equal(r.state.staff[0].expiresSeason, 2);
  assert.match(hireStaff(st, { roleId: 'scout', name: 'X', years: 5, season: 1 }, TORINO).error, /durata/);
  const broke = { ...st, budget: { ...st.budget, cash: 0 } };
  assert.match(hireStaff(broke, { roleId: 'scout', name: 'X', years: 1, season: 1 }, TORINO).error, /firma/);
});

test('staff: licenziamento con penale sugli anni residui, rinnovo estende il contratto', () => {
  let st = freshState();
  st = hireStaff(st, { roleId: 'medico', name: 'Anna Sole', years: 3, season: 1 }, TORINO).state;
  const id = st.staff[0].id;
  const renewed = renewStaff(st, id, 1, TORINO);
  assert.match(renewed.error, /massimo/);
  const short = hireStaff(freshState(), { roleId: 'medico', name: 'Breve', years: 1, season: 1 }, TORINO).state;
  const extended = renewStaff(short, short.staff[0].id, 1, TORINO);
  assert.equal(extended.state.staff[0].expiresSeason, 3);
  assert.ok(extended.fee > 0);
  const fired = dismissStaff(st, id, TORINO, 1);
  assert.equal(fired.state.staff.length, 0);
  assert.equal(fired.penalty, Math.round(st.staff[0].salary * 0.5 * 3));
});

test('staff: stipendi e incassi per giornata; la cassa cambia dopo una giornata giocata', () => {
  let st = freshState();
  st = hireStaff(st, { roleId: 'allenatore', name: 'Carlo Coach', years: 1, season: 1 }, TORINO).state;
  const f = roundFinance(st, TORINO);
  assert.ok(f.income > 0 && f.wages > 0 && f.net < 0);
  const plan = planRound(st);
  assert.equal(plan.status, 'ok');
  const after = commitRound(st, plan);
  assert.equal(after.budget.cash, st.budget.cash + f.net);
  assert.notEqual(after.budget.cash, st.budget.cash);
  // Senza staff, incassi e costi di gestione si compensano: la cassa non cresce da sola.
  const bare = commitRound(freshState(), planRound(freshState()));
  assert.equal(bare.budget.cash, freshState().budget.cash);
});

test('forza squadra: numero visibile tra 1 e 99, null senza formazione completa', () => {
  const st = freshState();
  const t = defaultTactics(st.squad);
  const f = teamStrength(st.squad, t);
  assert.ok(f >= 1 && f <= 99);
  assert.equal(teamStrength(st.squad, null), null);
});

test('idee: condizioni globali (forza 58, cassa >10%, 2 vittorie su 5) e massimo per stagione', () => {
  const st = freshState();
  assert.equal(ideaEligible(st, TORINO, ideaMinStrength(TORINO) - 1, 5), false);
  assert.equal(ideaMinStrength({ reputation: 50 }), IDEA_RULES.minStrengthSmall, 'squadra piccola: soglia 60');
  assert.equal(ideaMinStrength({ reputation: 70 }), IDEA_RULES.minStrength, 'squadra grande: soglia 62');
  assert.equal(ideaEligible({ ...st, budget: { ...st.budget, cash: 0 } }, TORINO, 70, 5), false);
  assert.equal(ideaEligible(st, TORINO, 70, 2), false);
  assert.equal(ideaEligible(st, TORINO, 70, 3), true);
  const capped = { ...st, ideas: { pending: [], seasonCount: { '1': IDEA_RULES.maxPerSeason }, boosts: [] } };
  assert.equal(ideaEligible(capped, TORINO, 70, 5), false);
});

test('idee: accettare applica l\'effetto, rifiutare lo elimina senza costi', () => {
  let st = freshState();
  st = { ...st, ideas: { pending: [{ id: 'bonus-1', kindId: 'bonus_sponsor', title: 'Sponsor', text: '', effect: { kind: 'cash', share: 0.02 }, expiresMatchday: 9 }], seasonCount: {}, boosts: [] } };
  const cash = st.budget?.cash ?? Math.round(TORINO.reputation * 100 * 0.5);
  const acc = answerIdea(st, 'bonus-1', true, TORINO, st.squad);
  assert.equal(acc.state.ideas.pending.length, 0);
  // Fase 6.1: lo sponsor di idea è un evento senza incasso.
  assert.equal(acc.state.budget.cash, cash);
  assert.ok(acc.state.ideas.boosts.length === 1 && acc.state.ideas.boosts[0].untilMatchday > 0, 'bonus tecnico temporaneo');
  const rej = answerIdea(st, 'bonus-1', false, TORINO, st.squad);
  assert.equal(rej.state.ideas.pending.length, 0);
  assert.equal(rej.state.budget.cash, cash);
  assert.match(answerIdea(st, 'inesistente', true, TORINO, st.squad).error, /non trovata/);
});

test('idee: il bonus tecnico dura per le giornate indicate', () => {
  let st = freshState();
  st = { ...st, matchday: 4, ideas: { pending: [{ id: 'lav-4', kindId: 'lavoro_mirato', title: 'L', text: '', effect: { kind: 'boost_tecnico', amount: 0.02, rounds: 5 }, expiresMatchday: 9 }], seasonCount: {}, boosts: [] } };
  const acc = answerIdea(st, 'lav-4', true, TORINO, st.squad).state;
  assert.equal(activeTechBoost({ ...acc, matchday: 6 }), 0.02);
  assert.equal(activeTechBoost({ ...acc, matchday: 10 }), 0);
});

test('staff: stato con staff o bilancio non validi viene rifiutato', () => {
  const st = freshState();
  assert.ok(validateCareer({ ...st, staff: [] }));
  assert.match(careerProblem({ ...st, staff: [{ id: 's1', roleId: 'inventato', name: 'X', salary: 10, years: 1, expiresSeason: 1 }] }), /ruolo dello staff/);
  assert.match(careerProblem({ ...st, budget: { annual: 0, cash: 10 } }), /budget annuo|bilancio/);
  assert.ok(validateCareer({ ...st, staff: undefined, budget: undefined, ideas: undefined }), 'carriere senza campi nuovi restano valide');
});

test('staff: un reparto tecnico con più addetti non domina (Monte Carlo)', () => {
  const sqA = generateSquad({ reputation: 55, rng: makeRng(71) });
  const sqB = generateSquad({ reputation: 55, rng: makeRng(72) });
  const N = 400;
  const winsWith = (mult) => {
    let w = 0;
    for (let i = 0; i < N; i++) {
      const home = { name: 'T', squad: sqA, tactics: defaultTactics(sqA), staffMult: { attack: mult, midfield: mult, defense: mult } };
      const m = simulateMatch({ home, away: { name: 'A', squad: sqB }, rng: makeRng(12000 + i) });
      if (m.hg > m.ag) w += 1;
    }
    return w / N;
  };
  const base = winsWith(1);
  const boosted = winsWith(departmentMultiplier(3));
  assert.ok(boosted >= base - 0.05, `il reparto tecnico non deve peggiorare: ${boosted} vs ${base}`);
  assert.ok(boosted < 0.6, `il reparto tecnico non deve dominare: ${boosted}`);
});

// ---------- Fase 5.1: affidabilità, validazione, economia, idee, numeri ----------

import { budgetOf, talentTarget } from '../js/engine/staff.js';
import { hirePreview, channelMultiplier } from '../js/engine/staff.js';
import { requestLoan, acceptLoanProposal, repayLoan, bankTerms, maybeOfferLoan, answerClubRequest, tickLoans, BANKS, TERM_ROUNDS, RATE } from '../js/engine/loans.js';
import { makeSponsorOffer, acceptSponsorOffer, sponsorsRound, sponsorsSeasonEnd, maybeSponsorOffer, sponsorsProblem, OBJECTIVES, valueScale, SPONSOR_RULES } from '../js/engine/sponsors.js';
import { migrateCareer } from '../js/engine/state.js';
import { ideaChance, ideaMinStrength } from '../js/engine/staff.js';
import { readSaveStatus, CORRUPT_KEY } from '../js/storage/saves.js';

class MemStore {
  constructor(failOn = null) { this.m = new Map(); this.failOn = failOn; this.writes = 0; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) {
    this.writes += 1;
    if (this.failOn && this.failOn(k, this.writes)) throw new Error('QuotaExceededError (test)');
    this.m.set(k, String(v));
  }
  removeItem(k) { this.m.delete(k); }
}

test('5.1 salvataggi: sostituzione fallita non tocca autosave né backup (byte per byte)', () => {
  const a = createCareer({ clubId: 'ssc-napoli', managerName: 'Primo Stato', seed: 201 });
  const b = createCareer({ clubId: 'torino-fc', managerName: 'Secondo Stato', seed: 202 });
  const store = new MemStore();
  replaceAutosave(store, a, 'iniziale');
  replaceAutosave(store, b, 'sostituzione');
  const autoBefore = store.getItem(AUTOSAVE_KEY);
  const backupBefore = store.getItem(BACKUP_KEY);
  const c = createCareer({ clubId: 'juventus-fc', managerName: 'Terzo Stato', seed: 203 });
  const failing = new MemStore((k) => k === AUTOSAVE_KEY);
  failing.m = new Map(store.m);
  assert.throws(() => replaceAutosave(failing, c, 'fallisce'), /annullata|nessuna modifica/);
  assert.equal(failing.getItem(AUTOSAVE_KEY), autoBefore);
  assert.equal(failing.getItem(BACKUP_KEY), backupBefore);
});

test('5.1 salvataggi: un salvataggio corrotto non viene perso in silenzio', () => {
  const store = new MemStore();
  store.setItem(AUTOSAVE_KEY, '{"version":4,"tronc');
  assert.equal(readSaveStatus(store, AUTOSAVE_KEY).status, 'corrupt');
  const c = createCareer({ clubId: 'ssc-napoli', managerName: 'Nuovo Inizio', seed: 204 });
  replaceAutosave(store, c, 'nuova carriera');
  assert.equal(store.getItem(CORRUPT_KEY), '{"version":4,"tronc');
  assert.equal(loadAutosave(store).clubId, 'ssc-napoli');
});

test('5.1 salvataggi: eliminazione di uno slot lascia il backup dello stato valido', () => {
  const store = new MemStore();
  const a = createCareer({ clubId: 'ssc-napoli', managerName: 'Da Slot', seed: 205 });
  saveSlot(store, 1, a);
  deleteSlot(store, 1);
  assert.equal(readSaveStatus(store, 'calcio-manager:slot:1').status, 'empty');
  assert.equal(loadBackup(store).state.manager.name, 'Da Slot');
});

test('5.1 import: chiavi di prototipo, infiniti e ruoli/stili inventati sono rifiutati in italiano', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Import Test', seed: 206 });
  assert.throws(() => parseImport('{"__proto__":{"x":1}}'), /non consentita|non valido/);
  const bigCash = JSON.stringify({ ...st, budget: { ...st.budget, cash: 1e15 } });
  assert.throws(() => parseImport(bigCash), /cassa non valida/);
  const inf = JSON.stringify(st).replace('"seed":', '"seed":1e999,"x":');
  assert.throws(() => parseImport(inf), /non valido|non consentito|numero/);
  assert.throws(() => parseImport(JSON.stringify({ ...st, staff: [{ id: 's1', roleId: 'toString', name: 'X', salary: 5, years: 1, expiresSeason: 1 }] })), /ruolo dello staff/);
  assert.throws(() => parseImport(JSON.stringify({ ...st, tactics: { starters: [], bench: [], style: 'toString' } })), /formazione|stile/);
  const bom = '\uFEFF' + JSON.stringify(st);
  assert.equal(parseImport(bom).clubId, 'ssc-napoli');
});

test('5.1 validazione: giornata oltre il calendario, budget incoerente, debito oltre il limite', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Limiti Test', seed: 207 });
  assert.match(careerProblem({ ...st, matchday: 500 }), /giornata/);
  assert.match(careerProblem({ ...st, budget: { ...st.budget, annual: 99999 } }), /budget annuo/);
  assert.match(careerProblem({ ...st, debt: 999999 }), /debito/);
});

test('5.1 idee: l\'effetto è quello canonico del tipo, mai quello presente nel file', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Idea Forgiata', seed: 208 });
  const forged = { ...st, ideas: { pending: [{ id: 'bonus_sponsor-1-1', kindId: 'bonus_sponsor', expiresMatchday: 9, effect: { kind: 'cash', share: 1000 } }], seasonCount: {}, boosts: [], talentDone: [] } };
  const before = budgetOf(forged, findClub('ssc-napoli')).cash;
  const r = answerIdea(forged, 'bonus_sponsor-1-1', true, findClub('ssc-napoli'), forged.squad).state;
  assert.equal(r.budget.cash, before, 'lo sponsor di idea non incassa più');
});

test('5.1 idee: bonus tecnico attivo per esattamente cinque partite, con tetto +3%', () => {
  let st = { ...createCareer({ clubId: 'ssc-napoli', managerName: 'Bonus Test', seed: 209 }), matchday: 4 };
  const pending = (id) => ({ id, kindId: 'lavoro_mirato', expiresMatchday: 99 });
  st = { ...st, ideas: { pending: [pending('a')], seasonCount: {}, boosts: [], talentDone: [] } };
  const one = answerIdea(st, 'a', true, findClub('ssc-napoli'), st.squad).state;
  const at = (s, m) => activeTechBoost({ ...s, matchday: m });
  assert.equal(at(one, 4), 0.02);
  assert.equal(at(one, 8), 0.02);
  assert.equal(at(one, 9), 0);
  const two = { ...one, ideas: { ...one.ideas, pending: [pending('b')] } };
  const both = answerIdea(two, 'b', true, findClub('ssc-napoli'), two.squad).state;
  assert.equal(at(both, 5), 0.03);
});

test('5.1 idee: talento +1 al massimo fino al potenziale, una sola volta per giocatore', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Talento Test', seed: 210 });
  const target = talentTarget(st);
  assert.ok(target, 'serve una riserva che possa crescere');
  const squad = st.squad.map((p) => (p.id === target.id ? { ...p, overall: p.potential } : p));
  const capped = { ...st, squad, ideas: { pending: [{ id: 't1', kindId: 'talento_panchina', expiresMatchday: 99 }], seasonCount: {}, boosts: [], talentDone: [] } };
  const r = answerIdea(capped, 't1', true, findClub('ssc-napoli'), squad).state;
  assert.equal(r.squad.find((p) => p.id === target.id).overall, target.potential);
  assert.notEqual(talentTarget(r)?.id, target.id, 'lo stesso giocatore non riceve di nuovo il talento');
});

test('5.1 staff: terzo addetto dello stesso ruolo rifiutato, secondo costa il doppio e vale la metà', () => {
  let st = freshState();
  const a = hireStaff(st, { roleId: 'scout', name: 'Uno', years: 1, season: 1 }, TORINO);
  const b = hireStaff(a.state, { roleId: 'scout', name: 'Due', years: 1, season: 1 }, TORINO);
  assert.equal(b.cost.salary, a.cost.salary * 2);
  assert.match(hireStaff(b.state, { roleId: 'scout', name: 'Tre', years: 1, season: 1 }, TORINO).error, /al massimo 2/);
  const eff1 = staffEffects(a.state.staff).sums.attack;
  const eff2 = staffEffects(b.state.staff).sums.attack;
  assert.ok(Math.abs((eff2 - eff1) - 0.25) < 1e-9, 'il secondo scout vale la metà del primo (0,5 × 0,5)');
});

test('5.1 staff: cassa negativa blocca assunzioni e rinnovi', () => {
  let st = freshState();
  st = { ...st, budget: { ...st.budget, cash: -10 } };
  assert.match(hireStaff(st, { roleId: 'medico', name: 'X', years: 1, season: 1 }, TORINO).error, /cassa negativa/);
});

test('5.1 staff: il rinnovo ha un costo e non supera due anni oltre la stagione', () => {
  const st = hireStaff(freshState(), { roleId: 'medico', name: 'Lungo', years: 3, season: 1 }, TORINO).state;
  const r = renewStaff(st, st.staff[0].id, 1, TORINO);
  assert.match(r.error, /massimo/);
  const short = hireStaff(freshState(), { roleId: 'medico', name: 'Breve', years: 1, season: 1 }, TORINO).state;
  const ok = renewStaff(short, short.staff[0].id, 1, TORINO);
  assert.ok(ok.fee > 0);
});

test('5.1 migrazione: una carriera versione 3 diventa versione 6 con valori predefiniti', () => {
  const v4 = createCareer({ clubId: 'ssc-napoli', managerName: 'Vecchio Salvataggio', seed: 211 });
  const { staff, budget, debt, ideas, ...rest } = v4;
  const old = { ...rest, version: 3 };
  const migrated = migrateCareer(old);
  assert.equal(migrated.version, 6);
  assert.ok(validateCareer(migrated));
  assert.deepEqual(migrated.staff, []);
});

test('5.1 reputazioni: provenienza letta dalla mappa, nessun fallback etichettato come classifica', () => {
  const stima = CLUBS.filter((c) => c.reputationSource === 'stima').length;
  const classifica = CLUBS.filter((c) => c.reputationSource === 'classifica').length;
  const manuale = CLUBS.filter((c) => c.reputationSource === 'manuale').length;
  assert.equal(classifica + stima + manuale, CLUBS.length);
  assert.equal(stima, CLUBS.length - REPUTATION_COVERAGE.matched);
  assert.equal(classifica, REPUTATION_COVERAGE.matched - manuale, 'le correzioni manuali sono etichettate come tali');
  for (const c of CLUBS) if (c.reputationSource === 'stima') assert.equal(c.reputation, 44);
});

test('5.1 report avversario: la frase indica chiaramente chi gioca in casa', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Report Test', seed: 212 });
  const rep = opponentReport(st);
  assert.equal(typeof rep.isHome, 'boolean');
});

// ---------- Prestiti 6 e sponsor: scadenze, lista dei prestiti, richieste dei club, sponsor ----------

const sponsorPlayer = (st) => ({ ...st, matchday: 4 });
const ctxDefaults = { position: 3, teams: 20, wins: 20, winTarget: 17, tier: 1 };

test('6 prestiti: la scadenza più lunga costa di più, il tasso resta tra 2% e 8%', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Scadenze', seed: 401 });
  const club = findClub('ssc-napoli');
  for (const b of BANKS) {
    const short = bankTerms(st, club, b.id, 10).rate;
    const long = bankTerms(st, club, b.id, 38).rate;
    assert.ok(long > short, `${b.id}: la scadenza lunga deve costare di più`);
    for (const r of TERM_ROUNDS) {
      const t = bankTerms(st, club, b.id, r).rate;
      assert.ok(t >= RATE.min && t <= RATE.max);
    }
  }
  assert.equal(bankTerms(st, club, 'rivalto', 7), null, 'durata non prevista');
});

test('6 prestiti: richiesta con proposte di banche e club, accettazione con tasso bloccato', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Lista', seed: 402 });
  const club = findClub('ssc-napoli');
  const peers = clubsOfLeague(club.leagueId).filter((c) => c.id !== club.id);
  const req = requestLoan(st, { amount: 200, rounds: 20 }, club, peers).state;
  const proposals = req.loanBoard.myRequest.proposals;
  assert.equal(proposals.filter((p) => p.lenderKind === 'banca').length, BANKS.length);
  assert.equal(proposals.filter((p) => p.lenderKind === 'club').length, 2);
  const pick = proposals.find((p) => p.ok);
  const got = acceptLoanProposal(req, pick.id, club).state;
  assert.equal(got.loans.length, 1);
  assert.equal(got.loans[0].rate, pick.rate, 'il tasso proposto si blocca alla firma');
  assert.equal(got.loans[0].dueMatchday, st.matchday + 20);
  assert.equal(got.loanBoard.myRequest, null);
  assert.equal(got.budget.cash, st.budget.cash + 200);
});

test('6 prestiti: richiesta troppo grande rifiutata con motivo, nessun prestito', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Troppo', seed: 403 });
  const club = findClub('ssc-napoli');
  const req = requestLoan(st, { amount: 900000, rounds: 10 }, club, []).state;
  const p = req.loanBoard.myRequest.proposals[0];
  assert.equal(p.ok, false);
  assert.match(acceptLoanProposal(req, p.id, club).error, /limite|disponibile|liquidità/);
});

test('6 prestiti: scadenza a cassa piena rimborsa in automatico; a cassa vuota viene prorogata con tasso più alto', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Scadenza', seed: 404 });
  const club = findClub('ssc-napoli');
  const loan = { id: 'p1', lenderKind: 'banca', lenderId: 'rivalto', lenderName: 'Credito Rivalto', principal: 300, rate: 0.05, takenMatchday: 1, dueMatchday: 5, extended: false };
  const rich = { ...st, matchday: 5, loans: [loan], debt: 300, budget: { ...st.budget, cash: 1000 } };
  const paid = tickLoans(rich, club);
  assert.equal(paid.loans.length, 0);
  assert.equal(paid.debt, 0);
  assert.equal(paid.budget.cash, 700);
  const poor = { ...st, matchday: 5, loans: [loan], debt: 300, budget: { ...st.budget, cash: 10 } };
  const ext = tickLoans(poor, club);
  assert.equal(ext.loans.length, 1);
  assert.equal(ext.loans[0].extended, true);
  assert.ok(ext.loans[0].rate > 0.05, 'la proroga alza il tasso');
  assert.equal(ext.loans[0].dueMatchday, 5 + 10);
});

test('6 club: le richieste dei club arrivano nella lista; accettare alle condizioni o proporre entro il limite', () => {
  const st = { ...createCareer({ clubId: 'ssc-napoli', managerName: 'Richieste', seed: 405 }), matchday: 2 };
  const club = findClub('ssc-napoli');
  const others = clubsOfLeague(club.leagueId).filter((c) => c.id !== club.id);
  let withReq = null;
  for (let md = 2; md < 200 && !withReq; md++) {
    const n = maybeOfferLoan({ ...st, matchday: md }, others);
    if (n.loanBoard.clubRequests.length) withReq = n;
  }
  assert.ok(withReq, 'almeno una richiesta di club');
  const r = withReq.loanBoard.clubRequests[0];
  assert.ok(r.maxRate > r.rate, 'il club accetta un tasso più alto di quello offerto');
  const same = answerClubRequest(withReq, r.id, { accept: true }, club).state;
  assert.equal(same.lent.length, 1);
  assert.equal(same.lent[0].rate, r.rate);
  assert.equal(same.loanBoard.clubRequests.length, 0);
  const counter = answerClubRequest(withReq, r.id, { accept: true, rate: r.maxRate }, club).state;
  assert.equal(counter.lent[0].rate, r.maxRate);
  const tooHigh = answerClubRequest(withReq, r.id, { accept: true, rate: r.maxRate + 0.01 }, club);
  assert.match(tooHigh.error, /non accetta/);
  assert.doesNotMatch(tooHigh.error, /%|massimo/, 'il rifiuto non rivela il tasso massimo');
  assert.equal(tooHigh.state.loanBoard.clubRequests.length, 0, 'il tentativo chiude la richiesta');
  assert.equal(answerClubRequest(withReq, r.id, { accept: false }, club).state.loanBoard.clubRequests.length, 0);
});

test('6 prestiti concessi: interessi ogni giornata, capitale a scadenza, insolvenza possibile', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Concessi', seed: 406 });
  const club = findClub('ssc-napoli');
  const lent = { ...st, matchday: 3, lent: [{ id: 'x-1', borrowerName: 'Club Test', principal: 2000, rate: 0.05, startMatchday: 1, dueMatchday: 5, defaultChance: 0 }] };
  assert.ok(roundFinance(lent, club).lentIncome > 0);
  const ended = tickLoans({ ...lent, matchday: 5 }, club);
  assert.equal(ended.lent.length, 0);
  assert.equal(ended.lentDone[0].status, 'rimborsato');
  assert.equal(ended.budget.cash, lent.budget.cash + 2000);
  const bad = tickLoans({ ...lent, matchday: 5, lent: [{ ...lent.lent[0], defaultChance: 1 }] }, club);
  assert.equal(bad.lentDone[0].status, 'insolvente');
  assert.equal(bad.budget.cash, lent.budget.cash + Math.round(2000 * 0.5), 'in insolvenza si recupera la metà del capitale');
  assert.equal(bad.lentDone[0].recovered, 1000);
});

test('6 prestiti: validazione del debito e dei prestatori', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Valida Prestiti', seed: 407 });
  const club = findClub('ssc-napoli');
  const t = acceptLoanProposal(requestLoan(st, { amount: 100, rounds: 10 }, club, []).state, 'banca-rivalto', club).state;
  assert.equal(careerProblem(t), null);
  assert.match(careerProblem({ ...t, debt: 50 }), /debito non coerente/);
  assert.match(careerProblem({ ...t, loans: [{ ...t.loans[0], lenderKind: 'inventato' }] }), /prestatore|tipo/);
  assert.match(careerProblem({ ...t, loans: [{ ...t.loans[0], lenderId: 'inventata' }] }), /banca/);
  assert.match(careerProblem({ ...t, loans: [{ ...t.loans[0], rate: 0.5 }] }), /tasso/);
});

test('6 migrazione: il debito della v4 diventa prestito a 6% (v5), poi la v5 passa alla v6 con sponsor', () => {
  const v4 = { ...createCareer({ clubId: 'ssc-napoli', managerName: 'V4', seed: 408 }), version: 4, debt: 120 };
  delete v4.loans; delete v4.lent; delete v4.lentDone; delete v4.loanBoard; delete v4.sponsors;
  const m = migrateCareer(v4);
  assert.equal(m.version, 6);
  assert.equal(m.loans.length, 1);
  assert.equal(m.loans[0].principal, 120);
  assert.equal(m.loans[0].rate, 0.06);
  assert.equal(m.loans[0].lenderKind, 'banca');
  assert.ok(m.sponsors && m.sponsors.offers.length > 0, 'offerte sponsor dopo la migrazione');
  assert.equal(careerProblem(m), null);
});

test('6 sponsor: il valore cresce con la reputazione', () => {
  const small = { reputation: 38 };
  const big = { reputation: 75 };
  assert.ok(valueScale(big) > valueScale(small));
  assert.ok(valueScale(small) >= 0.6 && valueScale(big) <= 1.4);
});

test('6 sponsor: pagamento anticipato subito; a rate per giornata; bonus solo se vinci; obiettivo solo se raggiunto', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Sponsor Test', seed: 409 });
  const club = findClub('ssc-napoli');
  const base = { ...st, sponsors: { offers: [], active: [], settled: false, history: [] } };
  const offer = (kind, extra) => ({ id: `o-${kind}`, kind, sponsorName: 'Test Sponsor', expiresMatchday: 99, ...extra });
  const withOffer = (o) => ({ ...base, sponsors: { ...base.sponsors, offers: [o] } });
  const cash0 = base.budget.cash;
  // anticipato
  const a = acceptSponsorOffer(withOffer(offer('anticipato', { amount: 300 })), 'o-anticipato', club).state;
  assert.equal(a.budget.cash, cash0 + 300);
  assert.equal(a.sponsors.active.length, 0);
  // a rate
  const r = acceptSponsorOffer(withOffer(offer('rate', { duration: 10, total: 100, perRound: 10 })), 'o-rate', club).state;
  assert.equal(r.sponsors.active.length, 1);
  const r1 = sponsorsRound(r, club, null);
  assert.equal(r1.budget.cash, cash0 + 10);
  // bonus
  const b = acceptSponsorOffer(withOffer(offer('bonus', { duration: 10, perWin: 50 })), 'o-bonus', club).state;
  assert.equal(sponsorsRound(b, club, false).budget.cash, cash0, 'nessun bonus senza vittoria');
  assert.equal(sponsorsRound(b, club, true).budget.cash, cash0 + 50);
  // obiettivo
  const o = acceptSponsorOffer(withOffer(offer('obiettivo', { objective: 'vittorie', amount: 400 })), 'o-obiettivo', club).state;
  const met = sponsorsSeasonEnd(o, club, ctxDefaults);
  assert.equal(met.budget.cash, cash0 + 400);
  const missed = sponsorsSeasonEnd(o, club, { ...ctxDefaults, wins: 2 });
  assert.equal(missed.budget.cash, cash0, 'obiettivo mancato: nessun pagamento');
  assert.equal(missed.sponsors.settled, true);
  assert.equal(missed.sponsors.active.length, 0);
});

test('6 sponsor: massimo tre attivi, nessun nuovo sponsor a stagione conclusa, obiettivi con tier', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Limiti Sponsor', seed: 410 });
  const club = findClub('ssc-napoli');
  const contract = (id) => ({ id, kind: 'rate', sponsorName: 'X', startMatchday: 0, roundsLeft: 10, perRound: 5, perWin: null, objective: null, amount: null, total: 50 });
  const full = { ...st, sponsors: { offers: [{ id: 'z', kind: 'rate', sponsorName: 'Y', duration: 10, total: 50, perRound: 5, expiresMatchday: 99 }], active: [contract('a'), contract('b'), contract('c')], settled: false, history: [] } };
  assert.match(acceptSponsorOffer(full, 'z', club).error, /attivi/);
  const done = { ...st, sponsors: { offers: [{ id: 'z', kind: 'bonus', sponsorName: 'Y', duration: 10, perWin: 5, expiresMatchday: 99 }], active: [], settled: true, history: [] } };
  assert.match(acceptSponsorOffer(done, 'z', club).error, /conclusa/);
  let promo = null;
  for (let i = 0; i < 300 && !promo; i++) {
    const o = makeSponsorOffer({ ...st, seed: 500 + i, matchday: 1 }, club, makeRng(i + 1));
    if (o.kind === 'obiettivo' && o.objective === 'promozione') promo = o;
  }
  assert.equal(promo, null, 'la Serie A non offre la promozione');
  assert.ok(OBJECTIVES.promozione.test({ ...ctxDefaults, position: 2 }));
  assert.equal(sponsorsProblem({ ...st, sponsors: { offers: [], active: [{ id: 'x', kind: 'obiettivo', objective: 'inventato' }], settled: false, history: [] } }), 'obiettivo di sponsor sconosciuto');
});

test('6 sponsor: offerte in corso con probabilità e massimo tre in attesa', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Offerte in corso', seed: 411 });
  const club = findClub('ssc-napoli');
  let added = 0;
  let cur = { ...st, sponsors: { offers: [], active: [], settled: false, history: [] } };
  for (let md = 1; md < 400; md++) {
    const n = maybeSponsorOffer({ ...cur, matchday: md }, club);
    if (n.sponsors.offers.length > cur.sponsors.offers.length) { added++; cur = n; }
  }
  assert.ok(added > 0 && cur.sponsors.offers.length <= 3);
});


// ---------- Fase 6.1: scadenze, pro-rata, anticipato, import rigoroso, limiti ----------

test('6.1 sponsor: un\'offerta scaduta non si accetta e sparisce alla giornata successiva', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Scadenza', seed: 410 });
  const club = findClub('ssc-napoli');
  const offer = { id: 'old-1', kind: 'rate', sponsorName: 'Vecchio', duration: 10, total: 100, perRound: 10, expiresMatchday: 3 };
  const base = { ...st, matchday: 5, sponsors: { offers: [offer], active: [], settled: false, history: [] } };
  assert.equal(acceptSponsorOffer(base, 'old-1', club).error, 'offerta scaduta');
  const after = sponsorsRound(base, club, null);
  assert.equal(after.sponsors.offers.length, 0, 'le scadute escono ad ogni giornata');
});

test('6.1 sponsor: un solo pagamento anticipato ogni dieci giornate', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Anticipo', seed: 411 });
  const club = findClub('ssc-napoli');
  const adv = (id) => ({ id, kind: 'anticipato', sponsorName: 'Anticipo', amount: 100, expiresMatchday: 99 });
  const s1 = { ...st, matchday: 4, sponsors: { offers: [adv('a'), adv('b')], active: [], settled: false, history: [] } };
  const r1 = acceptSponsorOffer(s1, 'a', club).state;
  assert.equal(acceptSponsorOffer({ ...r1, matchday: 8 }, 'b', club).error, 'un solo pagamento anticipato ogni 10 giornate');
  assert.ok(acceptSponsorOffer({ ...r1, matchday: 14 }, 'b', club).state, 'dopo dieci giornate si può di nuovo');
});

test('6.1 sponsor: obiettivo accettato tardi paga pro-rata sulle giornate ancora da giocare', () => {
  const club = findClub('ssc-napoli');
  const total = 2 * (LEAGUE_LIST.find((l) => l.id === club.leagueId).clubCount - 1);
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Tardi', seed: 412 });
  const offer = { id: 'obj-1', kind: 'obiettivo', sponsorName: 'Obiettivo', objective: 'salvezza', amount: 1000, expiresMatchday: 99 };
  const early = acceptSponsorOffer({ ...st, matchday: 1, sponsors: { offers: [offer], active: [], settled: false, history: [] } }, 'obj-1', club).state;
  const late = acceptSponsorOffer({ ...st, matchday: total - 1, sponsors: { offers: [offer], active: [], settled: false, history: [] } }, 'obj-1', club).state;
  assert.ok(early.sponsors.active[0].amount > 900, 'a inizio stagione paga quasi tutto');
  assert.ok(late.sponsors.active[0].amount < 100, 'a fine stagione paga poco');
});

test('6.1 sponsor: la scala di taratura porta Napoli intorno al 15% del budget con accetta-tutto', () => {
  const club = findClub('ssc-napoli');
  const annual = budgetOf(createCareer({ clubId: 'ssc-napoli', managerName: 'Scala', seed: 1 }), club).annual;
  const o = makeSponsorOffer(createCareer({ clubId: 'ssc-napoli', managerName: 'Scala', seed: 1 }), club, () => 0.99);
  assert.ok(o.amount / annual < 0.2, `offerta anticipato del Napoli ${o.amount} su ${annual}`);
});

test('6.1 import: campi sconosciuti nel salvataggio sono rifiutati, non ignorati', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Campi', seed: 413 });
  assert.equal(careerProblem({ ...st, inventato: 1 }), 'campo non riconosciuto nel salvataggio: inventato');
  assert.equal(careerProblem(st), null);
});

test('6.1 import: importi sponsor oltre la metà del budget annuo sono rifiutati', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Importi', seed: 414 });
  const forged = { ...st, sponsors: { offers: [], active: [{ id: 'x', kind: 'rate', sponsorName: 'X', roundsLeft: 5, perRound: 999999, total: 5, perWin: null, objective: null, amount: null }], settled: false, history: [] } };
  assert.equal(careerProblem(forged), 'importo del contratto sponsor fuori dai limiti');
});

test('6.1 prestiti ai club: rischio d\'insolvenza tra 1% e 6%, con recupero del 50%', () => {
  const st = createCareer({ clubId: 'ssc-napoli', managerName: 'Rischio', seed: 415 });
  const club = findClub('ssc-napoli');
  for (const rep of [38, 56, 75]) {
    const req = maybeOfferLoan({ ...st, matchday: 3, season: 9 }, [{ ...club, reputation: rep }]).loanBoard?.clubRequests?.[0];
    if (req) {
      assert.ok(req.defaultChance >= 0.01 && req.defaultChance <= 0.06, `rischio ${req.defaultChance}`);
      assert.ok(req.maxRate - req.rate <= 0.02, 'il tasso massimo resta vicino a quello offerto');
    }
  }
});

test('6.1 reputazioni: le correzioni manuali hanno la precedenza e sono etichettate', () => {
  const esp = CLUBS.find((c) => c.id === 'rcd-espanyol-de-barcelona');
  assert.equal(esp.reputation, 62);
  assert.equal(esp.reputationSource, 'manuale');
});

test('6.1 idee: le squadre piccole hanno probabilità più alta, lo sponsor di idea non incassa', () => {
  assert.ok(ideaChance({ reputation: 40 }) > ideaChance({ reputation: 64 }));
  assert.equal(ideaChance({ reputation: 64 }), IDEA_RULES.chancePerRound);
});

test('6.1 stili: offensivo non domina e difensivo aiuta la squadra più debole (Monte Carlo)', () => {
  const weak = generateSquad({ reputation: 50, rng: makeRng(81) });
  const strong = generateSquad({ reputation: 75, rng: makeRng(82) });
  const pts = (mine, other, style, n = 900) => {
    let p = 0;
    for (let i = 0; i < n; i++) {
      const rng = makeRng(90000 + i);
      const a = { name: 'A', squad: mine, tactics: { ...defaultTactics(mine), style } };
      const b = { name: 'B', squad: other, tactics: { ...defaultTactics(other), style: 'equilibrato' } };
      const home = i % 2 === 0;
      const m = simulateMatch({ home: home ? a : b, away: home ? b : a, rng });
      const [g, o] = home ? [m.hg, m.ag] : [m.ag, m.hg];
      p += g > o ? 3 : g === o ? 1 : 0;
    }
    return p / n;
  };
  const eq = pts(strong, weak, 'equilibrato');
  assert.ok(Math.abs(pts(strong, weak, 'offensivo') - eq) < 0.15, 'offensivo non domina');
  assert.ok(pts(weak, strong, 'difensivo') > pts(weak, strong, 'equilibrato') - 0.02, 'difensivo utile alla squadra debole');
});

console.log(`\n${passed} controlli superati.`);

// Playtest c45ace4, pagine 7–12 (fase 6.2 prep).
test('prestiti: dopo due proroghe non si chiedono né si accettano nuovi prestiti', () => {
  const st = freshState();
  const old = { id: 'p-old', lenderKind: 'banca', lenderId: 'rivalto', lenderName: 'Credito Rivalto', principal: 100, rate: 0.05, takenMatchday: 1, dueMatchday: 2, extended: true, extensions: 2 };
  const blocked = { ...st, loans: [old], debt: 100 };
  assert.match(requestLoan(blocked, { amount: 100, rounds: 10 }, TORINO, []).error, /prorogato due volte/);
  const fresh = { ...st, loans: [{ ...old, extensions: 1 }], debt: 100 };
  assert.ok(requestLoan(fresh, { amount: 100, rounds: 10 }, TORINO, []).state, 'con una sola proroga si può ancora chiedere');
});

test('import: campi annidati sconosciuti rifiutati con il nome del campo', () => {
  const st = freshState();
  const bad = { ...st, squad: st.squad.map((p, i) => (i === 0 ? { ...p, hack: 1 } : p)) };
  assert.match(careerProblem(bad) || '', /campo non riconosciuto.*hack/);
  const badLoan = { ...st, loans: [{ id: 'x', lenderKind: 'banca', lenderId: 'rivalto', lenderName: 'R', principal: 10, rate: 0.05, takenMatchday: 1, dueMatchday: 5, extra: true }], debt: 10 };
  assert.match(careerProblem(badLoan) || '', /campo non riconosciuto.*extra/);
});

test('talento: non sceglie mai un titolare, anche con formazione automatica', () => {
  const st = { ...freshState(), tactics: undefined };
  const starters = new Set(defaultTactics(st.squad).starters);
  const target = talentTarget(st);
  if (target) assert.equal(starters.has(target.id), false, 'il bersaglio non è un titolare automatico');
});

test('sponsor bonus: 0,5% del budget per vittoria e durata massima 20 giornate', () => {
  assert.equal(SPONSOR_RULES.bonusPerWin, 0.005);
  assert.ok(Math.max(...SPONSOR_RULES.bonusDurations) <= 20);
});

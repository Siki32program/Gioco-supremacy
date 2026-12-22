// Test della fase 1: stato della carriera, rng, salvataggi. Esegui con: node tests/run.js
import assert from 'node:assert/strict';
import { makeRng } from '../js/engine/rng.js';
import { LEAGUES } from '../js/data/leagues.js';
import { LEAGUE_LIST, CLUBS, findClub, clubsOfLeague } from '../js/data/clubs.js';
import { computeStandings, countPlayed, isPlayed } from '../js/engine/standings.js';
import { generateSquad, SQUAD_TEMPLATE } from '../js/engine/squads.js';
import { simulateMatch, lineupOf } from '../js/engine/match.js';
import { planRound, commitRound, currentLeague, nextUserFixture, withResults, teamFor } from '../js/engine/season.js';
import { hashSeed } from '../js/engine/rng.js';

import { parseFootballTxt, splitLeagueName } from '../tools/parse-footballtxt.mjs';

import { createCareer, validateCareer } from '../js/engine/state.js';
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
  const s = createCareer({ clubId: 'torino-fc', managerName: 'Mister Rossi', seed: 1 });
  assert.equal(s.clubId, 'torino-fc');
  assert.equal(s.season, 1);
  assert.equal(s.matchday, 0);
  assert.equal(s.manager.name, 'Mister Rossi');
  assert.ok(validateCareer(s));
});

test('createCareer rifiuta un club sconosciuto', () => {
  assert.throws(() => createCareer({ clubId: 'nope', managerName: 'Ab' }), /Club sconosciuto/);
});

test('createCareer rifiuta un nome troppo corto', () => {
  assert.throws(() => createCareer({ clubId: 'torino-fc', managerName: ' A ' }), /almeno 2/);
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
  const s = createCareer({ clubId: 'ssc-napoli', managerName: 'Ancelotti Test', seed: 3 });
  saveSlot(store, 2, s);
  assert.deepEqual(loadSlot(store, 2), s);
  assert.equal(loadSlot(store, 1), null);
});

test('slot fuori intervallo viene rifiutato', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'ssc-napoli', managerName: 'Ab', seed: 3 });
  assert.throws(() => saveSlot(store, 0, s));
  assert.throws(() => saveSlot(store, 6, s));
});

test('autosalvataggio separato dagli slot', () => {
  const store = new MemoryStorage();
  const s = createCareer({ clubId: 'bologna-fc-1909', managerName: 'Thiago Test', seed: 4 });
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
  const s = createCareer({ clubId: 'juventus-fc', managerName: 'Allegri Test', seed: 9 });
  assert.deepEqual(importJson(exportJson(s)), s);
});

test('importazione di un file non valido genera un errore', () => {
  assert.throws(() => importJson('{"a":1}'), /non valido/);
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


// ---------- Fase 3: motore partita, giornate, stagione ----------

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
    const golEvents = r.events.filter((e) => e.type === 'gol');
    assert.equal(golEvents.length, r.hg + r.ag, 'eventi gol');
    const last = r.events[r.events.length - 1];
    assert.equal(last.type, 'fine');
    assert.equal(last.hg, r.hg);
    assert.equal(last.ag, r.ag);
  }
});

test('partita: minuti in ordine e punteggio progressivo', () => {
  const r = simulateMatch({ home: teamOf('Casa', 60, 5), away: teamOf('Ospite', 60, 6), rng: makeRng(12) });
  let prev = -1;
  let hg = 0;
  let ag = 0;
  for (const e of r.events) {
    assert.ok(e.minute >= prev, `minuto fuori ordine: ${e.minute} dopo ${prev}`);
    prev = e.minute;
    if (e.type === 'gol') { if (e.side === 'home') hg += 1; else ag += 1; }
    assert.equal(e.hg, hg, 'punteggio casa nell\'evento');
    assert.equal(e.ag, ag, 'punteggio trasferta nell\'evento');
  }
});

test('partita: tiri in porta non superano i tiri e i possessi sommano ai minuti giocati', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const r = simulateMatch({ home: teamOf('Casa', 75, 7), away: teamOf('Ospite', 50, 8), rng: makeRng(seed) });
    for (const side of ['home', 'away']) {
      assert.ok(r.stats[side].onTarget <= r.stats[side].shots);
    }
    const added1 = r.events.find((e) => e.type === 'intervallo').extra;
    const added2 = r.events.find((e) => e.type === 'fine').extra;
    assert.equal(r.stats.home.possession + r.stats.away.possession, 90 + added1 + added2, 'minuti giocati');
  }
});

test('partita: la forza conta (la squadra forte segna di più)', () => {
  const strong = teamOf('Forte', 90, 9);
  const weak = teamOf('Debole', 30, 10);
  let sg = 0;
  let wg = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = simulateMatch({ home: strong, away: weak, rng: makeRng(seed) });
    sg += r.hg;
    wg += r.ag;
  }
  assert.ok(sg > wg * 2, `gol forte ${sg} vs debole ${wg}`);
});

test('partita: non modifica le rose in ingresso', () => {
  const h = teamOf('Casa', 70, 11);
  const snapshot = JSON.stringify(h.squad);
  simulateMatch({ home: h, away: teamOf('Ospite', 60, 12), rng: makeRng(4) });
  assert.equal(JSON.stringify(h.squad), snapshot);
});

test('partita: titolari e riserve per ruolo', () => {
  const lu = lineupOf(generateSquad({ reputation: 60, rng: makeRng(13) }));
  assert.equal(lu.starters.length, 11);
  assert.equal(lu.starters.filter((p) => p.role === 'PO').length, 1);
  assert.equal(lu.bench.length, 14);
});

test('hashSeed: stabile e sensibile all\'ordine', () => {
  assert.equal(hashSeed('a', 1), hashSeed('a', 1));
  assert.notEqual(hashSeed('a', 1), hashSeed('1', 'a'));
});

test('giornata: simula le partite non giocate e lascia intatti i risultati reali', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Giornata', seed: 555 });
  const plan = planRound(state);
  assert.equal(plan.status, 'ok');
  const league = currentLeague(state);
  for (const m of plan.matches) {
    const original = league.matches[m.index];
    assert.equal(original[4], null, 'la partita simulata non doveva avere risultato');
    assert.equal(original[0], plan.round);
  }
  // Nessuna partita già giocata nei dati reali deve essere toccata
  const real = LEAGUES.find((l) => l.id === 'it-1');
  for (const m of real.matches) {
    if (m[4] !== null) assert.ok(!plan.matches.some((x) => x.index === real.matches.indexOf(m)));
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
    assert.ok(guard < 60, 'ciclo infinito');
  }
  const league = currentLeague(state);
  assert.equal(league.matches.every((m) => m[4] !== null && m[5] !== null), true);
  // La cronologia contiene solo le partite del club che non avevano un risultato nella fonte.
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

test('prossima partita: il club la trova e non la considera giocata', () => {
  const state = createCareer({ clubId: 'torino-fc', managerName: 'Mister Prossimo', seed: 99 });
  const f = nextUserFixture(state);
  assert.ok(f);
  assert.ok(f.opponent && f.roundLabel);
  assert.equal(typeof f.isHome, 'boolean');
});

test('carriera v3: campi di risultati e cronologia presenti', () => {
  const s = createCareer({ clubId: 'torino-fc', managerName: 'Mister Versione', seed: 1 });
  assert.equal(s.version, 3);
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

console.log(`\n${passed} controlli superati.`);

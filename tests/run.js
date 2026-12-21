#!/usr/bin/env node
/* Atlante del Potere — test automatici e simulazioni massive (nessuna dipendenza) */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..');
globalThis.AP = {};
require(path.join(ROOT, 'js/util.js'));
require(path.join(ROOT, 'data/geo.js'));
require(path.join(ROOT, 'data/countries.js'));
require(path.join(ROOT, 'js/data.js'));
require(path.join(ROOT, 'js/engine.js'));
require(path.join(ROOT, 'js/events.js'));
require(path.join(ROOT, 'js/actions.js'));
require(path.join(ROOT, 'js/orgs.js'));
require(path.join(ROOT, 'js/diplomacy.js'));
require(path.join(ROOT, 'js/war.js'));
require(path.join(ROOT, 'js/ai.js'));

const U = AP.util, E = AP.engine, A = AP.actions;

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✔ ' + name); }
  else { fail++; console.log('  ✘ ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function finiteCountries(state) {
  for (const id in state.countries) {
    const c = state.countries[id];
    for (const k of ['gdp', 'growth', 'unemployment', 'inflation', 'approval', 'stability', 'debt', 'dev', 'freedom', 'poverty', 'gini', 'carbon', 'revenue', 'spend', 'deficit']) {
      if (!isFinite(c[k])) return id + '.' + k + '=' + c[k];
    }
    if (!isFinite(c._appeal) || !isFinite(c.tourism.arrivals) || !isFinite(c.tourism.revenue)) return id + '.tourism';
  }
  return null;
}
function runYears(state, years, autoChoice) {
  const days = Math.round(365.25 * years);
  for (let i = 0; i < days; i++) {
    E.tick(state);
    if (state.choices) {
      if (autoChoice) state.choices.options[0].apply(state);
      state.choices = null;
    }
  }
  return state;
}

console.log('=== 1. Avvio partita (Capo di Stato) ===');
{
  const st = E.newGame({ countryId: 'IT', role: 'capo', seed: 42, difficulty: 'normale' });
  check('36 paesi giocabili', Object.keys(st.countries).length === 36, Object.keys(st.countries).length);
  check('paesi IA presenti', Object.keys(st.aiCountries).length > 150, Object.keys(st.aiCountries).length);
  check('aziende generate', Object.keys(st.companies).length > 80, Object.keys(st.companies).length);
  check('giocatore capo', st.player.role === 'capo' && st.player.countryId === 'IT');
  check('valori iniziali finiti', finiteCountries(st) === null, finiteCountries(st));
  check('PIL Italia in miliardi', st.countries.IT.gdp > 1000 && st.countries.IT.gdp < 5000, st.countries.IT.gdp);
  check('PIL pro capite plausibile', st.countries.IT.gdpPC > 20 && st.countries.IT.gdpPC < 90, st.countries.IT.gdpPC);
  check('disavanzo iniziale plausibile', Math.abs(st.countries.IT.deficitPct) < 6, st.countries.IT.deficitPct);
}

console.log('=== 2. Avvio partita (CEO) ===');
{
  const st = E.newGame({ role: 'ceo', seed: 7 });
  const p = st.player, co = st.companies[p.companyId];
  check('giocatore CEO con azienda', p.role === 'ceo' && !!co);
  check('azienda del giocatore marcata', co.player === true);
  check('salario positivo', p.salary > 0 && p.salary < 100, p.salary);
  check('patrimonio iniziale plausibile', p.wealth > 1 && p.wealth < 1000, p.wealth);
}

console.log('=== 3. Simulazione 20 anni (Capo di Stato, Italia) ===');
{
  const t0 = Date.now();
  const st = runYears(E.newGame({ countryId: 'IT', role: 'capo', seed: 123, difficulty: 'normale' }), 20, true);
  const ms = Date.now() - t0;
  check('nessun NaN dopo 20 anni', finiteCountries(st) === null, finiteCountries(st));
  check('tempo di calcolo ragionevole (< 5 s)', ms < 5000, ms + ' ms');
  const c = st.countries.IT;
  check('PIL cresciuto', c.gdp > 2400, c.gdp.toFixed(0));
  check('crescita entro limiti', c.growth > -5 && c.growth < 8, c.growth);
  check('disoccupazione entro limiti', c.unemployment > 1 && c.unemployment < 40, c.unemployment);
  check('inflazione entro limiti', c.inflation > -3 && c.inflation < 30, c.inflation);
  check('popolarità entro 0-100', c.approval >= 0 && c.approval <= 100, c.approval);
  check('stabilità entro 0-100', c.stability >= 0 && c.stability <= 100, c.stability);
  check('debito/PIL non esploso', c.debtPct < 400, c.debtPct);
  // tutti i paesi restano sani
  let worst = null;
  for (const id in st.countries) { const x = st.countries[id]; if (x.debtPct > 400 || Math.abs(x.growth) > 20) { worst = id + ' debt ' + x.debtPct.toFixed(0) + ' growth ' + x.growth.toFixed(1); break; } }
  check('nessun paese esploso (debito/crescita)', worst === null, worst);
  console.log('  · esempio Italia 2046: PIL ' + c.gdp.toFixed(0) + ' Mld, crescita ' + c.growth.toFixed(2) + '%, disocc. ' + c.unemployment.toFixed(1) + '%, debito ' + c.debtPct.toFixed(0) + '%, popolarità ' + c.approval.toFixed(0));
}

console.log('=== 4. Simulazione 20 anni (CEO) ===');
{
  const st = E.newGame({ role: 'ceo', seed: 99 });
  const p = st.player;
  runYears(st, 20, true);
  check('nessun NaN dopo 20 anni', finiteCountries(st) === null, finiteCountries(st));
  const co = st.companies[p.companyId];
  check('azienda sopravvissuta o fallita in modo pulito', co === undefined || (isFinite(co.revenue) && co.revenue > 0));
  check('patrimonio plausibile', isFinite(p.wealth) && p.wealth > 0, p.wealth);
  if (co) console.log('  · esempio CEO: ' + co.name + ' fatturato ' + co.revenue.toFixed(1) + ' Mld, quota ' + (co.share * 100).toFixed(1) + '%, margine ' + (co.margin * 100).toFixed(1) + '%, patrimonio ' + p.wealth.toFixed(0) + ' Mln');
}

console.log('=== 5. Azioni del giocatore ===');
{
  const st = E.newGame({ countryId: 'IT', role: 'capo', seed: 5 });
  const c = st.countries.IT;
  const rev0 = c.revenue;
  const r1 = A.setTax(st, 'irpef', 50);
  check('alzare le tasse aumenta il gettito', c.revenue > rev0, rev0.toFixed(0) + ' -> ' + c.revenue.toFixed(0));
  check('alzare le tasse riduce la popolarità', c.approval < 50, c.approval);
  A.setTax(st, 'irpef', 40);
  const sp0 = c.spend;
  A.setSpending(st, 'ricerca', 4.0);
  check('alzare la spesa aumenta la spesa totale', c.spend > sp0);
  // legge con popolarità alta
  c.approval = 70; c.parties[c.incumbentParty].support = 45;
  const r2 = A.toggleLaw(st, 'istruzioneGratis');
  check('legge approvata con consenso alto', /approvata/i.test(r2), r2);
  // diplomazia
  const rel0 = E.getRelation(st, 'IT', 'US');
  const r3 = A.diplomacy(st, 'migliora', 'US');
  check('missione diplomatica migliora le relazioni', E.getRelation(st, 'IT', 'US') > rel0, rel0 + ' -> ' + E.getRelation(st, 'IT', 'US'));
  // guerra: serve ostilità
  const r4 = A.diplomacy(st, 'guerra', 'US');
  check('guerra non dichiarabile senza ostilità', /Serve una relazione molto tesa/i.test(r4), r4);
  // patrimonio
  st.player.wealth = 10;
  A.buyLuxury(st, 'auto');
  check('acquisto di lusso riduce il patrimonio', st.player.wealth < 10 && st.player.assets.length === 1);
  // CEO
  const stc = E.newGame({ role: 'ceo', seed: 11 });
  stc.player.wealth = 50;
  stc.companies[stc.player.companyId].cash = 100000;
  const r5 = A.ceoAction(stc, 'expand');
  check('espansione aziendale funziona', /Espansione/i.test(r5), r5);
  const r6 = A.buyLuxury(stc, 'quadro');
  check('acquisto opera d\'arte', /Acquistato/i.test(r6), r6);
}

console.log('=== 6. Eventi e scelte ===');
{
  let choices = 0, applied = 0, errors = 0;
  const st = E.newGame({ countryId: 'IT', role: 'capo', seed: 2026, difficulty: 'difficile' });
  for (let i = 0; i < 365 * 12; i++) {
    E.tick(st);
    if (st.choices) {
      choices++;
      const opt = st.choices.options[st.day % st.choices.options.length];
      try { opt.apply(st); applied++; } catch (e) { errors++; console.log('    errore scelta:', e.message); }
      st.choices = null;
    }
  }
  check('eventi generati nell\'arco di 12 anni', choices > 0, choices);
  check('scelte applicate senza errori', errors === 0, errors);
  check('nessun NaN dopo gli eventi', finiteCountries(st) === null, finiteCountries(st));
  console.log('  · ' + choices + ' decisioni affrontate in 12 anni (difficoltà difficile)');
}

console.log('=== 7. Elezioni e cambio di potere ===');
{
  const st = E.newGame({ countryId: 'IT', role: 'capo', seed: 77 });
  // simula finché ci sono elezioni registrate
  for (let i = 0; i < 365 * 8 && st.elections.length < 2; i++) { E.tick(st); if (st.choices) { st.choices.options[0].apply(st); st.choices = null; } }
  check('elezioni tenute nei primi 8 anni', st.elections.length >= 1, st.elections.length);
  if (st.elections.length) {
    const e = st.elections[0];
    const tot = e.results.reduce(function (a, r) { return a + r.pct; }, 0);
    check('percentuali elettorali sommano ~100', Math.abs(tot - 100) < 1, tot);
    console.log('  · ' + e.country + ' ' + U.dateStr(e.date) + ': ' + e.results.map(function (r) { return r.short + ' ' + r.pct.toFixed(1); }).join(' | '));
  }
  // forzatura: fai crollare la popolarità e verifica l'opposizione
  const st2 = E.newGame({ countryId: 'IT', role: 'capo', seed: 78 });
  st2.countries.IT.electionDate = { y: 2026, m: 2, d: 1 };
  st2.countries.IT.approval = 5; st2.countries.IT.parties[st2.countries.IT.incumbentParty].support = 3;
  for (let i = 0; i < 45; i++) { E.tick(st2); if (st2.choices) { st2.choices.options[0].apply(st2); st2.choices = null; } }
  check('perdita del potere alle elezioni', st2.player.inPower === false, 'inPower=' + st2.player.inPower);
  check('da opposizione si può tornare al potere (azione disponibile)', typeof A.runForOffice === 'function');
}

console.log('=== 8. Robustezza: 10 partite casuali da 10 anni ===');
{
  let ok = 0, problems = [];
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const countries = ['IT', 'US', 'CN', 'NG', 'IN'];
  for (let i = 0; i < seeds.length; i++) {
    const role = i % 2 === 0 ? 'capo' : 'ceo';
    const opts = { role: role, seed: seeds[i], difficulty: ['facile', 'normale', 'difficile'][i % 3] };
    if (role === 'capo') opts.countryId = countries[i % countries.length];
    try {
      const st = runYears(E.newGame(opts), 10, true);
      const bad = finiteCountries(st);
      if (bad) problems.push('seed ' + seeds[i] + ': ' + bad);
      else ok++;
    } catch (e) { problems.push('seed ' + seeds[i] + ': eccezione ' + e.message); }
  }
  check('tutte le 10 partite stabili', ok === 10, problems.join('; '));
}

console.log('=== 9. Prestazioni ===');
{
  const st = E.newGame({ countryId: 'US', role: 'capo', seed: 3 });
  const t0 = Date.now();
  for (let i = 0; i < 365 * 10; i++) { E.tick(st); if (st.choices) { st.choices.options[0].apply(st); st.choices = null; } }
  const ms = Date.now() - t0;
  check('10 anni simulati in meno di 2 secondi', ms < 2000, ms + ' ms');
  const t1 = Date.now();
  for (let d = 0; d < 30; d++) E.tick(st);
  console.log('  · un giorno simulato costa circa ' + ((Date.now() - t1) / 30).toFixed(3) + ' ms');
}

console.log('\n========================================');
console.log('RISULTATO: ' + pass + ' test superati, ' + fail + ' falliti');
console.log('========================================');
process.exit(fail ? 1 : 0);

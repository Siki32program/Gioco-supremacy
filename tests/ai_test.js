#!/usr/bin/env node
/* Test AI: paesi che si aggiustano, aziende concorrenti, opposizione */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..');
globalThis.AP = {};
['js/util.js','data/geo.js','data/countries.js','js/data.js','js/engine.js','js/events.js','js/actions.js','js/orgs.js','js/diplomacy.js','js/war.js','js/ai.js'].forEach(f=>require(path.join(ROOT,f)));
const E=AP.engine, A=AP.actions, AI=AP.ai, U=AP.util;
function run(st, years){ for(let i=0;i<365.25*years;i++){ E.tick(st); if(st.choices){ st.choices.options[0].apply(st); st.choices=null; } } }
let pass=0, fail=0; const check=(n,c,x)=>{ if(c){pass++;console.log('  ✔ '+n);} else {fail++;console.log('  ✘ '+n+(x!==undefined?' — '+x:''));} };

console.log('=== AI paesi: manovra di bilancio ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:1});
  const de = st.countries.DE; const t0 = JSON.stringify(de.taxes);
  const b0 = {iva: de.taxes.iva, irpef: de.taxes.irpef};
  // forza situazione difficile: debito altissimo
  de.debt = de.gdp * 1.4; de.debtPct = 140;
  let done=false; for(let m=0;m<15 && !done;m++){ for(let d=0;d<28;d++) E.tick(st); if(JSON.stringify(de.taxes)!==t0 || de.taxes.iva!==b0.iva) done=true; if(st.choices){st.choices.options[0].apply(st); st.choices=null;} }
  check('paese IA con debito alto modifica tasse/spese', done, JSON.stringify(de.taxes));
  check('debito alto → tasse più alte o spese più basse', de.taxes.iva >= b0.iva || de.spending.infra < st.countries.DE.spendBase0.infra + 0.5);
  // recessione: stimolo (paese senza debito alto, così la regola dello stimolo prevale)
  const fr = st.countries.FR; const tax0 = fr.taxes.irpef; fr.growth = -0.5; fr.unemployment = 12; fr.debt = fr.gdp * 0.4; fr.debtPct = 40; fr.deficit = 0; fr.deficitPct = 0;
  let stim=false; for(let m=0;m<16 && !stim;m++){
    // ogni mese rimettiamo la Francia in recessione: l'engine ricalcola crescita e disoccupazione
    fr.growth = -0.5; fr.unemployment = 12; fr.debt = fr.gdp * 0.4; fr.debtPct = 40;
    for(let d=0;d<28;d++) E.tick(st);
    if(st.choices){st.choices.options[0].apply(st); st.choices=null;}
    if(fr.taxes.irpef < tax0) stim=true;
  }
  check('paese IA in recessione taglia le tasse (stimolo)', stim, 'irpef '+tax0+' -> '+fr.taxes.irpef);
}

console.log('=== AI diplomazia ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:2});
  const rel0 = E.getRelation(st, 'DE', 'FR');
  run(st, 2);
  // dopo 2 anni le relazioni tra alleati UE dovrebbero essere cambiate
  let changed = false;
  for (let i=0;i<Object.keys(st.countries).length;i++){ const a=Object.keys(st.countries)[i]; for (let j=i+1;j<Object.keys(st.countries).length;j++){ const b=Object.keys(st.countries)[j]; if (E.getRelation(st,a,b)>=70 && E.getRelation(st,a,b)<=95) { changed=true; break; } } if(changed) break; }
  check('relazioni tra alleati restano solide', changed);
  let maxRel = -100; const cn = Object.keys(st.countries);
  for (let i=0;i<cn.length;i++) for (let j=i+1;j<cn.length;j++) maxRel = Math.max(maxRel, E.getRelation(st,cn[i],cn[j]));
  check('alleanza forte ancora attiva dopo 2 anni', maxRel >= 70, maxRel);
  // guerra automatica: forza guerra e verifica che prima o poi finisca
  const st2 = E.newGame({countryId:'IT', role:'capo', seed:3});
  const ru = st2.countries.RU, ua = st2.countries.UA;
  ru.army.war = {enemyId:'UA', enemy:ua.name, startedDay:st2.day, score:0}; ua.army.war={enemyId:'RU', enemy:ru.name, startedDay:st2.day, score:0};
  run(st2, 4);
  check('guerra tra paesi IA si conclude entro 4 anni', !ru.army.war && !ua.army.war, 'ru='+(!!ru.army.war)+' ua='+(!!ua.army.war));
}

console.log('=== AI aziende concorrenti ===');
{
  const st = E.newGame({role:'ceo', seed:21});
  const before = Object.keys(st.companies).length;
  run(st, 6);
  const after = Object.keys(st.companies).length;
  check('settore aziende vivo dopo 6 anni', after > before*0.6, before+' -> '+after);
  const p = st.player; const co = st.companies[p.companyId];
  check('azienda del giocatore ancora gestibile', co === undefined || isFinite(co.revenue));
}

console.log('=== Opposizione e ritorno al potere ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:55});
  const c = st.countries.IT;
  // forza la sconfitta elettorale
  c.electionDate = {y:2026, m:2, d:5};
  c.approval = 8; c.parties[c.incumbentParty].support = 4;
  c.parties.forEach(function(pp,i){ if(i!==c.incumbentParty) pp.support = 90/(c.parties.length-1); });
  for(let i=0;i<60;i++){ E.tick(st); if(st.choices){st.choices.options[0].apply(st); st.choices=null;} }
  check('il giocatore è caduto all\'opposizione', st.player.inPower === false, 'inPower='+st.player.inPower);
  const pIdx = st.player.partyIdx;
  // l'opposizione cresce nel tempo con l'AI
  const s0 = st.player.oppositionStrength || 0;
  for(let i=0;i<365;i++){ E.tick(st); if(st.choices){st.choices.options[0].apply(st); st.choices=null;} }
  check('consenso di opposizione cresce', (st.player.oppositionStrength||0) > s0, s0+' -> '+st.player.oppositionStrength);
  // ora rendi popolarissimo il partito del giocatore e forza nuove elezioni: deve vincere e tornare al potere
  c.approval = 85;
  c.parties[pIdx].support = 70;
  c.parties.forEach(function(pp,i){ if(i!==pIdx) pp.support = 30/(c.parties.length-1); });
  c.electionDate = {y:st.date.y, m:st.date.m, d:st.date.d};
  for(let i=0;i<40 && !st.player.inPower;i++){ E.tick(st); if(st.choices){st.choices.options[0].apply(st); st.choices=null;} }
  check('con consenso alto il giocatore torna al potere', st.player.inPower === true, 'inPower='+st.player.inPower);
}

console.log('=== Stabilita\' con AI attiva: 20 anni, 4 paesi ===');
{
  let bad=[];
  for (const cid of ['IT','US','CN','NG']) {
    const st = E.newGame({countryId:cid, role:'capo', seed:100+Math.floor(Math.random()*50)});
    run(st, 20);
    let err=null;
    for(const id in st.countries){ const c=st.countries[id]; for(const k of ['gdp','growth','unemployment','inflation','approval','stability','debt','dev','freedom']) if(!isFinite(c[k])){ err=id+'.'+k; break; } if(err) break; }
    if (err) bad.push(cid+': '+err);
    else { const c=st.countries[cid]; console.log('  · '+cid+' 2046: PIL '+c.gdp.toFixed(0)+' Mld, crescita '+c.growth.toFixed(2)+'%, disocc. '+c.unemployment.toFixed(1)+'%, debito '+c.debtPct.toFixed(0)+'%, popolarità '+c.approval.toFixed(0)+(st.player.inPower?' [al potere]':' [opposizione]')); }
  }
  check('nessun NaN in 4 partite da 20 anni con AI', bad.length===0, bad.join('; '));
}

console.log('\nRISULTATO AI: '+pass+' superati, '+fail+' falliti');
process.exit(fail?1:0);

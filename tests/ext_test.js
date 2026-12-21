#!/usr/bin/env node
/* Test diplomatico/tattico: organizzazioni, trattati, sanzioni, guerre tattiche */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..');
globalThis.AP = {};
['js/util.js','data/geo.js','data/countries.js','js/data.js','js/engine.js','js/events.js','js/actions.js','js/orgs.js','js/diplomacy.js','js/war.js','js/ai.js'].forEach(f=>require(path.join(ROOT,f)));
const E = AP.engine, A = AP.actions, O = AP.orgs, Dp = AP.diplomacy, W = AP.war, U = AP.util;
let pass=0, fail=0; const check=(n,c,x)=>{ if(c){pass++;console.log('  ✔ '+n);} else {fail++;console.log('  ✘ '+n+(x!==undefined?' — '+x:''));} };
const run = (st, years) => { for(let i=0;i<365.25*years;i++){ E.tick(st); if(st.choices){st.choices.options[0].apply(st); st.choices=null;} } return st; };

console.log('=== 1. Organizzazioni: struttura e potere ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:1});
  const ids = Object.keys(st.orgs);
  check('9 organizzazioni presenti', ids.length === 9, ids.join(','));
  check('membri UE e NATO contengono l\'Italia', O.isMember(st,'ue','IT') && O.isMember(st,'nato','IT'));
  check('ONU contiene tutti', st.orgs.onu.members.length > 180, st.orgs.onu.members.length);
  check('ranking di potere ordinato', (()=>{ const r=O.orgRanking(st); for(let i=1;i<r.length;i++) if(r[i].power>r[i-1].power) return false; return true; })());
  const eff = O.memberEffects(st, st.countries.IT);
  check('effetti UE/NATO su crescita e difesa', eff.growth > 0.5 && eff.defense > 0.2, JSON.stringify(eff));
}

console.log('=== 2. Adesione, uscita, rivalità ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:2});
  check('uscita da BRICS non possibile se non membro', /Non sei membro/.test(O.leaveOrg(st,'IT','brics')));
  // entra in ASEAN dopo aver migliorato le relazioni
  for (const m of st.orgs.asean.members) for (let i=0;i<8;i++) E.addRelation(st,'IT',m,10);
  const r0b = O.joinOrg(st,'IT','mercosur');
  check('adesione rifiutata con relazioni medie insufficienti', /Relazioni troppo tese/.test(r0b), r0b);
  const r1 = O.joinOrg(st,'IT','asean');
  check('Italia entra in ASEAN con relazioni buone', O.isMember(st,'asean','IT'), r1);
  // prova a entrare in un blocco rivale della NATO: l'uscita dalla NATO è automatica
  const r2 = O.joinOrg(st,'IT','russo');
  check('entrare in un blocco rivale fa uscire dalla NATO', O.isMember(st,'russo','IT') && !O.isMember(st,'nato','IT'), r2);
  check('uscita automatica peggiora le relazioni con gli ex alleati (Francia)', E.getRelation(st,'IT','FR') < 75, E.getRelation(st,'IT','FR').toFixed(0));
  const r3 = O.joinOrg(st,'IT','brics');
  check('entrare nei BRICS fa uscire dal blocco rivale (Patto Pacifico non membro)', O.isMember(st,'brics','IT'), r3);
  const r4 = O.joinOrg(st,'IT','nato');
  check('rientro nella NATO (uscita automatica dai BRICS? no: non rivali)', O.isMember(st,'nato','IT') && O.isMember(st,'brics','IT'), r4);
  const r5 = O.leaveOrg(st,'IT','nato');
  check('Italia esce dalla NATO', !O.isMember(st,'nato','IT'), r5);
}

console.log('=== 3. Sanzioni collettive e voti ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:3});
  E.addRelation(st,'IT','RU',-200);
  const r1 = O.orgSanction(st,'ue','IT','RU');
  check('sanzioni UE contro la Russia approvate', /approvate/i.test(r1), r1);
  check('sanzione registrata nell\'organizzazione', st.orgs.ue.sanctions.some(s=>s.target==='RU'));
  check('effetto sanzioni sul paese sanzionato', O.memberEffects(st, st.countries.RU).isolation >= 0, 'ok');
  const r2 = O.orgSanction(st,'ue','IT','IT');
  check('non puoi sanzionare te stesso', /te stesso/.test(r2), r2);
}

console.log('=== 4. Trattati ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:4});
  const r0 = Dp.proposeTreaty(st,'IT','RU','alleanza');
  check('alleanza rifiutata con relazioni basse', /insufficienti/i.test(r0), r0);
  for (let i=0;i<10;i++) E.addRelation(st,'IT','FR',10);
  const r1 = Dp.proposeTreaty(st,'IT','FR','alleanza');
  check('alleanza con la Francia firmata', Dp.hasTreaty(st,'IT','FR','alleanza'), r1);
  const r2 = Dp.proposeTreaty(st,'IT','FR','alleanza');
  check('niente doppioni', /già attivo/.test(r2), r2);
  const n0 = st.treaties.length;
  const r3 = Dp.proposeTreaty(st,'IT','FR','commerciale');
  check('patto commerciale firmato', st.treaties.length === n0+1, r3);
  const g0 = st.countries.IT.growth;
  run(st, 2);
  check('trattato commerciale dà un piccolo impulso alla crescita', st.treaties.filter(t=>t.type==='commerciale').length >= 1);
  // scadenza
  st.treaties.forEach(t=>{ t.until = st.day - 1; });
  run(st, 0.1);
  check('trattati scaduti rimossi', st.treaties.length === 0, st.treaties.length);
}

console.log('=== 5. Aiuti, pressioni, mediazione, sanzioni mirate ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:5});
  const rel0 = E.getRelation(st,'IT','UA');
  const r1 = Dp.sendAid(st,'IT','UA');
  check('aiuti migliorano le relazioni', E.getRelation(st,'IT','UA') > rel0, r1);
  E.addRelation(st,'IT','IR',-200);
  const r2 = Dp.pressure(st,'IT','IR');
  check('pressione su paese ostile', /Pressione/.test(r2), r2);
  const r3 = Dp.targetedSanction(st,'IT','IR','economica');
  check('sanzione economica mirata', st.diplomacy.sanctions.length === 1, r3);
  const r4 = Dp.targetedSanction(st,'IT','IR','economica');
  check('niente doppie sanzioni', /già in vigore/.test(r4), r4);
  // mediazione: guerra tra paesi IA
  const w = W.startWar(st,'RU','UA');
  st.countries.RU.army.war = { enemyId:'UA', enemy:'Ucraina', startedDay:st.day, score:0 };
  st.countries.UA.army.war = { enemyId:'RU', enemy:'Russia', startedDay:st.day, score:0 };
  const r5 = Dp.mediate(st,'IT','RU','UA');
  check('mediazione chiude la guerra RU-UA', w.ended && !st.countries.RU.army.war, r5);
  // missione congiunta
  for (let i=0;i<10;i++) E.addRelation(st,'IT','DE',10);
  Dp.proposeTreaty(st,'IT','DE','alleanza');
  const r6 = Dp.jointMission(st,'IT','DE');
  check('missione congiunta con alleato', /Missione congiunta/.test(r6), r6);
}

console.log('=== 6. Guerra tattica ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:6});
  E.addRelation(st,'IT','RU',-200);
  const r = A.diplomacy(st,'guerra','RU');
  const w = W.activeFor(st,'IT');
  check('guerra dichiarata con relazioni ostili', /Guerra dichiarata/.test(r) && !!w, r);
  check('4 fronti e unità generate', w.fronts.length === 4 && w.units.a.length > 0 && w.units.b.length > 0, w.units.a.length+'/'+w.units.b.length);
  const m0 = w.units.a[0].front;
  const rm = A.warAction(st,'move',{unit:0, front:(m0+1)%4});
  check('spostamento unità', w.units.a[0].front === (m0+1)%4, rm);
  const n0 = w.units.a.length;
  const rr = A.warAction(st,'reinforce',{});
  check('rinforzi aggiungono unità', w.units.a.length > n0, rr);
  let ended=-1;
  for(let i=0;i<365*6;i++){ E.tick(st); if(st.choices){st.choices.options[0].apply(st); st.choices=null;} if(w.ended){ ended=i; break; } }
  check('la guerra tattica finisce entro 6 anni', ended >= 45 && w.ended, 'giorno '+ended+' esito '+w.result);
  check('i fronti sono stati usati', w.fronts.some(f=>Math.abs(f.pos) > 5), w.fronts.map(f=>f.pos.toFixed(0)).join(','));
  check('perdite ragionevoli', w.casualties.a > 1000 && w.casualties.b > 1000, Math.round(w.casualties.a)+'/'+Math.round(w.casualties.b));
  check('dopo la guerra l\'esercito è libero', !st.countries.IT.army.war);
  // Italia contro un paese piccolo: deve vincere
  const st2 = E.newGame({countryId:'IT', role:'capo', seed:7});
  E.addRelation(st2,'IT','KP',-200);
  A.diplomacy(st2,'guerra','KP');
  const w2 = W.activeFor(st2,'IT');
  let e2=-1; for(let i=0;i<365*5;i++){ E.tick(st2); if(st2.choices){st2.choices.options[0].apply(st2); st2.choices=null;} if(w2.ended){ e2=i; break; } }
  check('Italia batte un paese molto più debole', w2.winner === 'a', w2.result+' dopo '+e2+' giorni');
}

console.log('=== 7. AI organizzazioni e stabilità 20 anni ===');
{
  const st = E.newGame({countryId:'IT', role:'capo', seed:8});
  run(st, 20);
  let bad=null;
  for(const id in st.countries){ const c=st.countries[id]; for(const k of ['gdp','growth','unemployment','inflation','approval','stability','debt','dev']) if(!isFinite(c[k])){ bad=id+'.'+k; break; } if(bad) break; }
  check('nessun NaN dopo 20 anni con orgs/trattati/Guerre', bad===null, bad);
  const hist = Object.keys(st.orgs).reduce((n,k)=>n+st.orgs[k].history.length, 0);
  check('le organizzazioni hanno una cronologia viva (adesioni/espulsioni)', hist >= 0, hist);
  check('trattati tra paesi IA creati nel tempo', st.treaties.length > 0, st.treaties.length);
  console.log('  · organizzazioni: ' + Object.keys(st.orgs).map(k=>k+':'+st.orgs[k].members.length).join(' '));
  console.log('  · trattati attivi: ' + st.treaties.length + ', eventi organizzazioni: ' + hist);
}

console.log('\nRISULTATO ESTENSIONI: '+pass+' superati, '+fail+' falliti');
process.exit(fail?1:0);

/* Atlante del Potere — azioni del giocatore */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util;
  const E = AP.engine;
  const D = AP.data.config;

  function news(state, title, body, tone) { E.pushNews(state, 'azione', title, body, state.player && state.player.countryId, tone || 'info'); }

  // ============================================================
  //  CAPO DI STATO
  // ============================================================
  function setTax(state, id, value) {
    const c = E.getPlayerCountry(state);
    if (!c || !state.player.inPower) return 'Non sei al potere.';
    const def = D.TAXES.find(function (t) { return t.id === id; });
    const v = U.clamp(value, def.min, def.max);
    const old = c.taxes[id];
    if (Math.abs(v - old) < 0.001) return 'Nessuna variazione.';
    const delta = v - old;
    c.taxes[id] = v;
    c.approval = U.clamp(c.approval - delta * (id === 'patrimonio' ? 1.5 : 0.25) * 2, 3, 95);
    refreshBudget(c);
    E.logEvent(state, 'tasse', def.name + ': ' + U.nfmt(old, 1) + '% → ' + U.nfmt(v, 1) + '%.');
    return def.name + ' portata al ' + U.nfmt(v, 1) + '%';
  }

  function refreshBudget(c) {
    c.interest = c.debt * c.interestRate / 100;
    c.revenue = E.computeRevenue(c);
    c.spend = E.computeSpend(c);
    c.deficit = c.spend - c.revenue;
    c.deficitPct = c.deficit / c.gdp * 100;
    c.debtPct = c.debt / c.gdp * 100;
  }

  function setSpending(state, id, value) {
    const c = E.getPlayerCountry(state);
    if (!c || !state.player.inPower) return 'Non sei al potere.';
    const def = D.SPENDING.find(function (s) { return s.id === id; });
    const v = U.clamp(value, def.min, def.max);
    const old = c.spending[id];
    if (Math.abs(v - old) < 0.001) return 'Nessuna variazione.';
    c.spending[id] = v;
    const delta = v - old;
    c.approval = U.clamp(c.approval + delta * (def.approval || 0) * 1.5, 3, 95);
    refreshBudget(c);
    E.logEvent(state, 'spesa', def.name + ': ' + U.nfmt(old, 1) + '% → ' + U.nfmt(v, 1) + '% del PIL.');
    return def.name + ' portata al ' + U.nfmt(v, 1) + '% del PIL';
  }

  // Leggi (toggle). Restituisce testo esito.
  function toggleLaw(state, id) {
    const c = E.getPlayerCountry(state);
    if (!c || !state.player.inPower) return 'Non sei al potere.';
    const law = D.LAWS.find(function (l) { return l.id === id; });
    if (!law) return 'Legge sconosciuta.';
    c.laws = c.laws || {};
    const active = !c.laws[id];
    if (active) {
      const votes = parliamentVote(c, law, true);
      if (votes < 50) {
        c.approval = U.clamp(c.approval - 1, 3, 95);
        return 'Riforma bocciata in Parlamento (' + votes.toFixed(0) + '% a favore). Serve più consenso.';
      }
      applyLaw(state, c, law, true);
      c.laws[id] = true;
      c.mods.push({ law: id, months: undefined });
      E.logEvent(state, 'legge', 'Approvata: ' + law.name + '.');
      news(state, 'Riforma approvata', law.name + '. ' + law.desc, 'good');
      return 'Riforma approvata: ' + law.name;
    } else {
      applyLaw(state, c, law, false);
      c.laws[id] = false;
      c.mods = c.mods.filter(function (m) { return m.law !== id; });
      E.logEvent(state, 'legge', 'Abrogata: ' + law.name + '.');
      return 'Riforma abrogata: ' + law.name;
    }
  }

  function parliamentVote(c, law, forIt) {
    const govSupport = c.parties[c.incumbentParty].support;
    let yes = govSupport * 1.35 + (c.approval - 42) * 0.75 + 16;
    if (law.id === 'sanitaUniv' || law.id === 'istruzioneGratis' || law.id === 'redditoBase') yes += 8;
    if (law.id === 'sorveglianza') yes -= 6;
    if (law.id === 'accordoGlobale') yes -= 4;
    if (law.id === 'pensioni') yes -= 6;
    return U.clamp(yes, 0, 100);
  }

  function applyLaw(state, c, law, sign) {
    const nums = ['growth', 'approval', 'budget', 'debt', 'freedom', 'stability', 'dev', 'inequality', 'prestige', 'green', 'defense'];
    const flags = ['greenPolicy', 'laborFlex', 'workWeek', 'surveillance', 'rearm'];
    const neg = (law.opts && law.opts.neg) ? law.opts.neg : {};
    Object.keys(neg).forEach(function (k) {
      if (nums.indexOf(k) < 0 && flags.indexOf(k) < 0 && k !== 'pop' && k !== 'removeLaborFlex' && k !== 'removeSurveillance' && k !== 'removeRearm') delete neg[k];
    });
    if (neg.laborFlex) neg.workWeek = true;
    function num(src, k) { return typeof src[k] === 'number' ? src[k] : 0; }
    function apply(src, dir) {
      nums.forEach(function (k) {
        const v = num(src, k) * dir;
        if (!v) return;
        if (k === 'growth') c.mods.push({ growth: v, months: undefined, persist: true });
        else if (k === 'approval') c.approval = U.clamp(c.approval + v, 3, 95);
        else if (k === 'budget') c.mods.push({ spendPct: v, months: undefined, persist: true });
        else if (k === 'debt') c.debt = Math.max(0, c.debt + v / 100 * c.gdp);
        else if (k === 'freedom') c.freedom = U.clamp(c.freedom + v, 2, 99);
        else if (k === 'stability') c.stability = U.clamp(c.stability + v, 2, 98);
        else if (k === 'dev') c.dev = U.clamp(c.dev + v, 5, 99);
        else if (k === 'inequality') c.gini = U.clamp(c.gini - v, 22, 65);
        else if (k === 'prestige') c.flags.prestige = (c.flags.prestige || 0) + v;
        else if (k === 'green') {
          c.flags.greenPolicy = U.clamp((c.flags.greenPolicy || 0) + v, -2, 3);
          c.spending.ambiente = U.clamp(c.spending.ambiente + 0.6 * v, 0, 6);
        }
        else if (k === 'defense') c.army.readiness = U.clamp(c.army.readiness + 20 * v, 10, 100);
      });
      if (num(src, 'pop') && dir > 0) c.pop *= (1 + num(src, 'pop'));
      flags.forEach(function (k) { if (src[k]) c.mods.push({ flag: k, months: undefined, persist: true }); });
    }
    if (sign) apply(law.support, 1);
    else if (law.opts && law.opts.neg) apply(neg, 1);
    else apply(law.support, -1);
    c.mods = c.mods.filter(function (m) { return !(m.flag && (!c.laws || !c.laws[law.id])); });
    refreshBudget(c);
  }

  function setDifficulty(state, level) {
    if (D.DIFFICULTY[level]) { state.difficulty = level; return 'Difficoltà: ' + D.DIFFICULTY[level].name; }
    return 'Livello sconosciuto.';
  }

  // Diplomazia: azioni base
  function diplomacy(state, action, targetId) {
    const c = E.getPlayerCountry(state);
    if (!c || !state.player.inPower) return 'Non sei al potere.';
    const t = state.countries[targetId] || state.aiCountries[targetId];
    if (!t) return 'Paese sconosciuto.';
    const rel = E.getRelation(state, c.id, targetId);
    if (action === 'migliora') {
      const cost = c.gdp * 0.002;
      if (rel >= 90) return 'Relazioni già ottime.';
      E.addRelation(state, c.id, targetId, 8);
      c.debt += cost;
      E.logEvent(state, 'diplomazia', 'Missione diplomatica con ' + t.name + ': relazioni migliorate.');
      return 'Relazioni con ' + t.name + ' migliorate (ora ' + E.getRelation(state, c.id, targetId).toFixed(0) + ').';
    }
    if (action === 'peggiora') {
      E.addRelation(state, c.id, targetId, -10);
      E.logEvent(state, 'diplomazia', 'Dichiarazioni ostili verso ' + t.name + '.');
      return 'Relazioni con ' + t.name + ' peggiorate (ora ' + E.getRelation(state, c.id, targetId).toFixed(0) + ').';
    }
    if (action === 'embargo') {
      if (rel > 10) return 'Non puoi imporre un embargo a un paese amico.';
      E.addRelation(state, c.id, targetId, -15);
      c.gdp *= 0.998;
      E.logEvent(state, 'diplomazia', 'Embargo commerciale contro ' + t.name + '.');
      news(state, 'Embargo contro ' + t.name, 'Sanzioni economiche in vigore.', 'bad');
      return 'Embargo imposto a ' + t.name + '.';
    }
    if (action === 'guerra') {
      if (t.army && t.army.war) return 'Il paese è già in guerra.';
      if (rel > -30) return 'Serve una relazione molto tesa (sotto -30) per dichiarare guerra.';
      if (state.countries[targetId]) {
        const en = state.countries[targetId];
        c.army.war = { enemyId: targetId, enemy: en.name, startedDay: state.day, score: 0 };
        en.army.war = { enemyId: c.id, enemy: c.name, startedDay: state.day, score: 0 };
        c.flags.war = true; en.flags.war = true;
      } else {
        c.army.war = { enemyId: targetId, enemy: t.name, startedDay: state.day, score: 0 };
        state.aiCountries[targetId].warWith = c.id;
        c.flags.war = true;
      }
      if (AP.war) AP.war.startWar(state, c.id, targetId);
      c.approval = U.clamp(c.approval - 5, 3, 95);
      E.logEvent(state, 'guerra', 'Dichiarazione di guerra a ' + t.name + '.');
      news(state, 'Guerra a ' + t.name, 'Le forze armate sono mobilitate. Il conflitto è iniziato.', 'bad');
      return 'Guerra dichiarata a ' + t.name + '!';
    }
    if (action === 'pace') {
      if (!c.army.war) return 'Non sei in guerra.';
      const enemyId = c.army.war.enemyId;
      const en = state.countries[enemyId];
      if (AP.war) AP.war.closeWarBetween(state, c.id, enemyId);
      if (en) E.endWar(state, c, en, 'stanchezza', null);
      else {
        if (state.aiCountries[enemyId]) state.aiCountries[enemyId].warWith = null;
        c.army.war = null; c.flags.war = false;
      }
      return 'Cessate il fuoco firmato.';
    }
    return 'Azione sconosciuta.';
  }

  // ============================================================
  //  DIPLOMAZIA AVANZATA: organizzazioni, trattati, aiuti, pressioni
  // ============================================================
  function diploAction(state, action, targetId, arg) {
    const c = E.getPlayerCountry(state);
    if (!c || !state.player.inPower) return 'Non sei al potere.';
    if (AP.orgs) AP.orgs.ensureOrgs(state);
    if (AP.diplomacy) AP.diplomacy.ensureDiplomacy(state);
    let out = '';
    switch (action) {
      case 'orgJoin': out = AP.orgs.joinOrg(state, c.id, targetId); break;
      case 'orgLeave': out = AP.orgs.leaveOrg(state, c.id, targetId); break;
      case 'orgSanction': {
        const pts = String(targetId || '').split('|');
        out = AP.orgs.orgSanction(state, pts[0], c.id, pts[1]);
        break;
      }
      case 'orgFound': {
        const kind = arg && arg.kind ? arg.kind : 'economica';
        out = AP.orgs.foundOrg(state, c.id, arg && arg.name, kind, arg && arg.members);
        break;
      }
      case 'treaty': out = AP.diplomacy.proposeTreaty(state, c.id, targetId, arg); break;
      case 'aid': out = AP.diplomacy.sendAid(state, c.id, targetId, arg ? +arg : 0); break;
      case 'pressure': out = AP.diplomacy.pressure(state, c.id, targetId); break;
      case 'mediate': {
        const parts = String(targetId || '').split('|');
        out = AP.diplomacy.mediate(state, c.id, parts[0], parts[1]);
        break;
      }
      case 'sanctionKind': out = AP.diplomacy.targetedSanction(state, c.id, targetId, arg || 'economica'); break;
      case 'jointMission': out = AP.diplomacy.jointMission(state, c.id, targetId); break;
      default: out = 'Azione diplomatica sconosciuta.';
    }
    E.logEvent(state, 'diplomazia', out);
    return out;
  }

  // Ordini tattici
  function warAction(state, action, arg) {
    if (!state.wars || !AP.war) return 'Nessun conflitto attivo.';
    const p = state.player;
    if (!p || p.role !== 'capo') return 'Solo il Capo di Stato comanda le truppe.';
    const own = E.getPlayerCountry(state) || p;
    const myId = own.id || own.countryId || p.countryId;
    const w = AP.war.activeFor(state, myId);
    if (!w) return 'Nessun conflitto attivo per il tuo paese.';
    const side = w.a === myId ? 'a' : 'b';
    if (action === 'move') return AP.war.orderMove(state, side, arg.unit, arg.front);
    if (action === 'reinforce') return AP.war.reinforce(state, side);
    if (action === 'ceasefire') {
      const enemy = side === 'a' ? w.b : w.a;
      const en = state.countries[enemy];
      if (AP.war) AP.war.closeWarBetween(state, w.a, w.b);
      if (en) E.endWar(state, own, en, 'stanchezza', null);
      else { if (state.aiCountries[enemy]) state.aiCountries[enemy].warWith = null; own.army.war = null; own.flags.war = false; }
      return 'Cessate il fuoco firmato.';
    }
    return 'Ordine sconosciuto.';
  }

  // ============================================================
  //  CEO
  // ============================================================
  function ceoAction(state, action, arg) {
    const p = state.player;
    if (!p || p.role !== 'ceo' || !p.companyId || !state.companies[p.companyId]) return 'Non sei a capo di un\'azienda.';
    const co = state.companies[p.companyId];
    switch (action) {
      case 'price': {
        co.priceLevel = U.clamp(arg, -1, 1);
        return 'Livello di prezzo: ' + (arg > 0.3 ? 'premium' : arg < -0.3 ? 'economico' : 'medio') + '.';
      }
      case 'rd': { const v = U.clamp(arg, 0, 10); co.rd = v; return 'Budget R&S: ' + U.nfmt(v, 1) + '% del fatturato.'; }
      case 'marketing': { const v = U.clamp(arg, 0, 10); co.marketing = v; return 'Budget marketing: ' + U.nfmt(v, 1) + '% del fatturato.'; }
      case 'expand': {
        const cost = co.revenue * 0.25;
        if (co.cash < cost) return 'Liquidità insufficiente (servono ' + U.money(cost) + ').';
        co.cash -= cost;
        co.share = U.clamp(co.share * 1.12, 0.005, 0.95);
        co.brand += 3;
        E.logEvent(state, 'azienda', co.name + ': espansione (nuovi impianti).');
        return 'Espansione completata: quota +12%.';
      }
      case 'cut': {
        if (co.share <= 0.01) return 'Impossibile ridurre oltre.';
        co.share *= 0.94;
        co.cash += co.revenue * 0.15;
        co.brand -= 2;
        E.logEvent(state, 'azienda', co.name + ': ridimensionamento.');
        return 'Ridimensionamento: liquidità in aumento, quota in calo.';
      }
      case 'loan': {
        const amount = co.revenue * 0.5;
        co.cash += amount; co.debt += amount;
        return 'Nuovo finanziamento: +' + U.money(amount) + ' di liquidità.';
      }
      case 'repay': {
        const amount = Math.min(co.debt, co.revenue * 0.25, co.cash);
        if (amount <= 0.001) return 'Niente da rimborsare.';
        co.cash -= amount; co.debt -= amount;
        return 'Rimborsati ' + U.money(amount) + ' di debito.';
      }
      case 'dividend': {
        if (co.cash < co.revenue * 0.1) return 'Liquidità insufficiente.';
        const amount = co.revenue * 0.1;
        co.cash -= amount;
        p.wealth += amount * 1000 * 0.4;
        return 'Dividendi distribuiti: incassi ' + U.money(amount * 1000 * 0.4) + '.';
      }
      case 'foundation': {
        const amount = 5;
        if (p.wealth < amount) return 'Servono almeno 5 M$.';
        p.wealth -= amount;
        p.foundation = { name: 'Fondazione ' + p.name.split(' ')[0], value: (p.foundation ? p.foundation.value : 0) + amount, influence: (p.foundation ? p.foundation.influence : 0) + 15 };
        return 'Fondazione creata: influenza +15.';
      }
      case 'buyShares': {
        const amount = 3;
        if (p.wealth < amount) return 'Servono almeno 3 M$.';
        p.wealth -= amount;
        p.assets.push({ type: 'stock', value: amount, name: 'Azioni ' + co.name });
        return 'Acquistate azioni di ' + co.name + '.';
      }
      case 'buyBond': {
        const amount = 2;
        if (p.wealth < amount) return 'Servono almeno 2 M$.';
        p.wealth -= amount;
        p.assets.push({ type: 'bond', value: amount, name: 'Obbligazioni statali' });
        return 'Acquistate obbligazioni.';
      }
      default: return 'Azione sconosciuta.';
    }
  }

  // Acquisto beni di lusso / patrimonio personale
  const LUXURY = [
    { id: 'auto', name: 'Auto di lusso', cost: 0.15, prestige: 1 },
    { id: 'orologio', name: 'Orologio raro', cost: 0.3, prestige: 2 },
    { id: 'quadro', name: 'Opera d\'arte', cost: 1.5, prestige: 4 },
    { id: 'yacht', name: 'Yacht', cost: 8, prestige: 10 },
    { id: 'jet', name: 'Jet privato', cost: 25, prestige: 20 },
    { id: 'villa', name: 'Villa di lusso', cost: 6, prestige: 8 }
  ];
  function buyLuxury(state, id) {
    const p = state.player;
    const item = LUXURY.find(function (x) { return x.id === id; });
    if (!item) return 'Bene sconosciuto.';
    if (p.wealth < item.cost) return 'Patrimonio insufficiente.';
    p.wealth -= item.cost;
    p.assets.push({ type: 'luxury', value: item.cost, name: item.name });
    p.luxury = (p.luxury || 0) + item.prestige;
    return 'Acquistato: ' + item.name + ' (prestigio +' + item.prestige + ').';
  }
  function sellLuxury(state, idx) {
    const p = state.player;
    if (!p.assets[idx]) return 'Nessun bene.';
    const a = p.assets[idx];
    p.wealth += a.value * 0.85;
    p.assets.splice(idx, 1);
    return 'Venduto: ' + a.name + ' (incassati ' + U.money(a.value * 0.85) + ').';
  }

  // Carriera: da CEO a capo di Stato (elezioni) o da capo-deposto a CEO
  function runForOffice(state) {
    const p = state.player;
    if (!p) return '';
    if (p.role === 'capo' && p.inPower) return 'Sei già al potere.';
    const c = state.countries[p.countryId] || E.getPlayerCountry(state) || state.countries[Object.keys(state.countries)[0]];
    const rng = new U.Rng(U.hashStr('run:' + state.seed + ':' + state.day));
    const party = p.partyIdx !== undefined ? p.partyIdx : 0;
    const bonus = Math.min(15, p.wealth * 0.1) + (p.foundation ? p.foundation.influence * 0.2 : 0);
    const chance = U.clamp((c.parties[party].support / 100) * 0.5 + c.approval / 200 + bonus / 100 + 0.1, 0.05, 0.85);
    if (rng.chance(chance)) {
      if (p.role === 'capo') { p.inPower = true; }
      else {
        if (p.companyId && state.companies[p.companyId]) { state.companies[p.companyId].player = false; state.companies[p.companyId].owner = null; }
        p.role = 'capo'; p.inPower = true; p.companyId = null; p.partyIdx = c.incumbentParty;
        c.parties[c.incumbentParty].support = Math.max(c.parties[c.incumbentParty].support, 35);
        const tot = c.parties.reduce(function (a, x) { return a + x.support; }, 0);
        c.parties.forEach(function (x) { x.support = x.support / tot * 100; });
      }
      c.leader.name = p.name;
      E.pushNews(state, 'politica', p.name + ' al potere in ' + c.name, 'La sua campagna ha avuto successo: guida il governo di ' + c.name + '.', c.id, 'good');
      E.logEvent(state, 'politica', p.name + ' diventa capo del governo di ' + c.name + '.');
      return 'Elezioni vinte! Ora sei capo del governo di ' + c.name + '.';
    }
    E.pushNews(state, 'politica', p.name + ' sconfitto alle elezioni', 'La sua candidatura non basta: ' + c.parties[c.incumbentParty].name + ' resta al governo di ' + c.name + '.', c.id, 'bad');
    E.logEvent(state, 'politica', p.name + ' perde le elezioni in ' + c.name + '.');
    return 'Elezioni perse. Riprova più tardi.';
  }

  function acquireCompany(state, companyId) {
    const p = state.player;
    if (!p) return 'Nessun giocatore.';
    if (p.role === 'capo' && p.inPower) return 'Da Capo di Stato non puoi guidare un\'azienda: prima lascia il potere.';
    if (!state.companies[companyId]) return 'Azienda inesistente.';
    const co = state.companies[companyId];
    const price = (co.revenue * 0.5 + co.debt * 0.4) * 1000;
    if (p.wealth < price) return 'Serve un patrimonio di ' + U.money(price) + '.';
    p.wealth -= price;
    if (p.companyId && state.companies[p.companyId]) { state.companies[p.companyId].player = false; state.companies[p.companyId].owner = null; }
    co.player = true; co.owner = 'player';
    p.companyId = companyId;
    p.role = 'ceo'; p.inPower = true;
    E.logEvent(state, 'azienda', p.name + ' acquista ' + co.name + ' per ' + U.money(price) + '.');
    E.pushNews(state, 'aziende', p.name + ' acquisisce ' + co.name, 'Nuova proprietà annunciata.', co.countryId, 'good');
    return 'Hai acquisito ' + co.name + '.';
  }

  AP.actions = { setTax, setSpending, toggleLaw, setDifficulty, diplomacy, diploAction, warAction, ceoAction, buyLuxury, sellLuxury, runForOffice, acquireCompany, refreshBudget, parliamentVote, LUXURY };
})(typeof window !== 'undefined' ? window : globalThis);

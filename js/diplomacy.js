/* ============================================================
   ATLANTE DEL POTERE — js/diplomacy.js
   Trattati, alleanze, patti commerciali, aiuti, mediazione,
   pressioni, missioni di pace. Ogni trattato ha durata e
   conseguenze visibili su economia e relazioni.
   ============================================================ */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util, E = AP.engine;

  const TREATY_TYPES = {
    alleanza: { name: 'Alleanza militare', months: 120, cost: 0.008, rel: 18, desc: 'Difesa reciproca: chi viene attaccato riceve aiuto. Relazioni in forte crescita.' },
    commerciale: { name: 'Patto commerciale', months: 96, cost: 0.004, rel: 12, desc: 'Dazi ridotti e scambi facilitati: crescita per entrambi.' },
    ricerca: { name: 'Accordo di ricerca', months: 84, cost: 0.005, rel: 10, desc: 'Scambio tecnologico: spesa in ricerca più produttiva.' },
    energia: { name: 'Accordo energetico', months: 96, cost: 0.006, rel: 10, desc: 'Forniture stabili: energia più indipendente e prezzi calmierati.' },
    pace: { name: 'Missione di pace', months: 72, cost: 0.01, rel: 16, desc: 'Forze di pace congiunte: prestigio e stabilità.' }
  };

  function ensureDiplomacy(state) {
    if (!state.treaties) state.treaties = [];
    if (!state.diplomacy) state.diplomacy = { aid: [], pressure: {}, mediations: 0, sanctions: [] };
    if (!state.diplomacy.pressure) state.diplomacy.pressure = {};
    if (!state.diplomacy.log) state.diplomacy.log = [];
    if (!state.diplomacy.aid) state.diplomacy.aid = [];
    if (!state.diplomacy.sanctions) state.diplomacy.sanctions = [];
  }

  function countryName(state, id) { return (state.countries[id] || state.aiCountries[id] || { name: id }).name; }

  // trattati attivi tra due paesi
  function treatiesBetween(state, a, b) {
    ensureDiplomacy(state);
    return state.treaties.filter(function (t) {
      const x = t.a === a && t.b === b || t.a === b && t.b === a;
      return x && t.until > state.day;
    });
  }
  function hasTreaty(state, a, b, type) {
    return treatiesBetween(state, a, b).some(function (t) { return !type || t.type === type; });
  }

  // ------------------------------------------------------------
  //  Proporre un trattato (il paese giocatore è a)
  // ------------------------------------------------------------
  function proposeTreaty(state, actorId, targetId, type) {
    ensureDiplomacy(state);
    const c = state.countries[actorId];
    const t = state.countries[targetId] || state.aiCountries[targetId];
    const def = TREATY_TYPES[type];
    if (!c || !t || !def) return 'Dati non validi.';
    if (targetId === actorId) return 'Non puoi firmare un trattato con te stesso.';
    if (hasTreaty(state, actorId, targetId, type)) return 'Trattato già attivo con ' + t.name + '.';
    const rel = E.getRelation(state, actorId, targetId);
    const need = type === 'alleanza' ? 45 : type === 'commerciale' ? 20 : type === 'ricerca' ? 30 : type === 'energia' ? 25 : 0;
    if (rel < need) return 'Relazioni insufficienti con ' + t.name + ' (' + rel.toFixed(0) + '/100, servono ' + need + ').';
    if (t.army && t.army.war) return t.name + ' è in guerra: niente trattati.';
    const cost = Math.max(0.2, c.gdp * def.cost);
    c.debt += cost;
    // la controparte IA accetta se la relazione è sufficiente e non è rivale di un blocco del quale fa parte
    const accept = rel >= need + (type === 'alleanza' ? 0 : -10) || (type === 'pace' && rel > 0);
    if (!accept) return t.name + ' rifiuta la proposta.';
    state.treaties.push({ id: 't' + (state.treaties.length + 1), a: actorId, b: targetId, type: type, from: state.day, until: state.day + def.months * 30.44 });
    E.addRelation(state, actorId, targetId, def.rel);
    // la controparte a sua volta migliora con gli alleati del giocatore?
    E.pushNews(state, 'mondo', (type === 'alleanza' ? 'Alleanza firmata: ' : type === 'commerciale' ? 'Patto commerciale: ' : 'Accordo: ') + c.name + ' — ' + t.name,
      def.name + '. ' + def.desc, actorId, 'good');
    E.logEvent(state, 'diplomazia', def.name + ' tra ' + c.name + ' e ' + t.name + '.');
    return 'Firmato: ' + def.name + ' con ' + t.name + '.';
  }

  // ------------------------------------------------------------
  //  Aiuti economici (una tantum o canale continuo)
  // ------------------------------------------------------------
  function sendAid(state, actorId, targetId, amountB) {
    ensureDiplomacy(state);
    const c = state.countries[actorId];
    const t = state.countries[targetId] || state.aiCountries[targetId];
    if (!c || !t) return 'Dati non validi.';
    const amount = Math.max(0.1, amountB || c.gdp * 0.005);
    if (c.debt + amount > c.gdp * 2.5) return 'Debito troppo alto per inviare aiuti.';
    c.debt += amount;
    if (state.aiCountries[targetId]) {
      state.aiCountries[targetId].gdp += amount * 0.5;
    } else {
      state.countries[targetId].gdp += amount * 0.5;
      state.countries[targetId].debt = Math.max(0, state.countries[targetId].debt - amount * 0.3);
    }
    E.addRelation(state, actorId, targetId, 10);
    c.approval = U.clamp(c.approval - 0.5, 3, 95);
    E.pushNews(state, 'mondo', c.name + ' invia aiuti a ' + t.name, 'Pacchetto da ' + U.money(amount) + '. Relazioni più salde.', actorId, 'info');
    E.logEvent(state, 'diplomazia', 'Aiuti a ' + t.name + ': ' + U.money(amount) + '.');
    return 'Aiuti inviati a ' + t.name + ' (' + U.money(amount) + ').';
  }

  // ------------------------------------------------------------
  //  Pressioni / minacce economiche
  // ------------------------------------------------------------
  function pressure(state, actorId, targetId) {
    ensureDiplomacy(state);
    const c = state.countries[actorId];
    const t = state.countries[targetId] || state.aiCountries[targetId];
    if (!c || !t) return 'Dati non validi.';
    const rel = E.getRelation(state, actorId, targetId);
    if (rel > 20) return 'Le relazioni con ' + t.name + ' sono troppo buone per una pressione.';
    E.addRelation(state, actorId, targetId, -8);
    // pressione: se il target è più debole, cede qualcosa
    const weaker = (t.gdp || 0) < c.gdp * 0.6;
    if (weaker && rel < 0) {
      c.flags.prestige = (c.flags.prestige || 0) + 1;
      if (state.aiCountries[targetId]) state.aiCountries[targetId].gdp *= 0.998;
      E.pushNews(state, 'mondo', c.name + ' mette sotto pressione ' + t.name, 'Minacce economiche e navali: il paese più debole cede.', actorId, 'warn');
      return 'Pressione riuscita: ' + t.name + ' cede terreno.';
    }
    E.pushNews(state, 'mondo', c.name + ' alza la tensione con ' + t.name, 'Scambio di minacce e manovre militari.', actorId, 'warn');
    return 'Pressione su ' + t.name + ': relazioni più tese.';
  }

  // ------------------------------------------------------------
  //  Mediazione (pace tra due paesi in guerra)
  // ------------------------------------------------------------
  function mediate(state, actorId, aId, bId) {
    ensureDiplomacy(state);
    const a = state.countries[aId] || state.aiCountries[aId];
    const b = state.countries[bId] || state.aiCountries[bId];
    if (!a || !b) return 'Dati non validi.';
    const atWar = (a.army && a.army.war && a.army.war.enemyId === bId) || (b.army && b.army.war && b.army.war.enemyId === aId) || (state.aiCountries[aId] && state.aiCountries[aId].warWith === bId);
    if (!atWar) return 'Non sono in guerra tra loro.';
    state.diplomacy.mediations++;
    const c = state.countries[actorId];
    c.flags.prestige = (c.flags.prestige || 0) + 3;
    c.approval = U.clamp(c.approval + 1, 3, 95);
    if (state.countries[aId] && state.countries[aId].army.war) E.endWar(state, state.countries[aId], state.countries[bId] || null, 'stanchezza', null);
    if (state.countries[bId] && state.countries[bId].army.war) E.endWar(state, state.countries[bId], state.countries[aId] || null, 'stanchezza', null);
    if (state.aiCountries[aId]) state.aiCountries[aId].warWith = null;
    if (state.aiCountries[bId]) state.aiCountries[bId].warWith = null;
    E.pushNews(state, 'mondo', 'Mediazione di ' + c.name + ' tra ' + a.name + ' e ' + b.name, 'Cessate il fuoco firmato: prestigio internazionale in crescita.', actorId, 'good');
    return 'Mediazione riuscita: ' + a.name + ' e ' + b.name + ' firmano il cessate il fuoco.';
  }

  // ------------------------------------------------------------
  //  Sanzioni mirate (diplomatiche, economiche, tecnologiche)
  // ------------------------------------------------------------
  function targetedSanction(state, actorId, targetId, kind) {
    ensureDiplomacy(state);
    const c = state.countries[actorId];
    const t = state.countries[targetId] || state.aiCountries[targetId];
    if (!c || !t) return 'Dati non validi.';
    const rel = E.getRelation(state, actorId, targetId);
    if (rel > 10) return 'Relazioni troppo buone per sanzionare ' + t.name + '.';
    const list = state.diplomacy.sanctions;
    if (list.some(function (s) { return s.target === targetId && s.kind === kind && s.until > state.day; })) return 'Sanzione ' + kind + ' già in vigore.';
    list.push({ by: actorId, target: targetId, kind: kind, from: state.day, until: state.day + 365 * 2 });
    E.addRelation(state, actorId, targetId, -9);
    if (kind === 'economica') { c.gdp *= 0.999; if (state.aiCountries[targetId]) state.aiCountries[targetId].gdp *= 0.995; }
    if (kind === 'tecnologica') { c.flags.prestige = (c.flags.prestige || 0) + 1; }
    E.pushNews(state, 'mondo', c.name + ' impone sanzioni ' + kind + ' a ' + t.name, 'Misure restrittive in vigore.', actorId, 'warn');
    return 'Sanzioni ' + kind + ' imposte a ' + t.name + '.';
  }

  // ------------------------------------------------------------
  //  Missione militare congiunta (richiede alleanza)
  // ------------------------------------------------------------
  function jointMission(state, actorId, targetId) {
    const c = state.countries[actorId];
    const t = state.countries[targetId] || state.aiCountries[targetId];
    if (!c || !t) return 'Dati non validi.';
    if (!hasTreaty(state, actorId, targetId, 'alleanza')) return 'Serve un alleanza militare con ' + t.name + '.';
    const cost = Math.max(0.2, c.gdp * 0.004);
    if (c.debt + cost > c.gdp * 2.5) return 'Debito troppo alto.';
    c.debt += cost;
    c.army.readiness = U.clamp(c.army.readiness + 4, 10, 100);
    c.flags.prestige = (c.flags.prestige || 0) + 2;
    E.addRelation(state, actorId, targetId, 6);
    if (state.countries[targetId]) state.countries[targetId].army.readiness = U.clamp(state.countries[targetId].army.readiness + 4, 10, 100);
    E.pushNews(state, 'mondo', 'Esercitazione congiunta ' + c.name + ' — ' + t.name, 'Manovre militari congiunte: prontezza e intesa in crescita.', actorId, 'info');
    return 'Missione congiunta con ' + t.name + ': prontezza +4.';
  }

  // ------------------------------------------------------------
  //  Effetti mensili dei trattati e delle sanzioni
  // ------------------------------------------------------------
  function monthly(state) {
    ensureDiplomacy(state);
    // scadenza trattati
    const expired = state.treaties.filter(function (t) { return t.until <= state.day; });
    if (expired.length) {
      state.treaties = state.treaties.filter(function (t) { return t.until > state.day; });
      expired.forEach(function (t) {
        E.logEvent(state, 'diplomazia', 'Scaduto il trattato ' + TREATY_TYPES[t.type].name.toLowerCase() + ' tra ' + countryName(state, t.a) + ' e ' + countryName(state, t.b) + '.');
      });
    }
    // sanzioni scadute
    state.diplomacy.sanctions = state.diplomacy.sanctions.filter(function (s) { return s.until > state.day; });
    // effetti economici per i paesi giocabili
    Object.keys(state.countries).forEach(function (id) {
      const c = state.countries[id];
      let gBonus = 0;
      state.treaties.forEach(function (t) {
        if (t.until <= state.day) return;
        if (t.a !== id && t.b !== id) return;
        if (t.type === 'commerciale') gBonus += 0.25;
        if (t.type === 'ricerca') gBonus += 0.15;
        if (t.type === 'energia') gBonus += 0.1;
        if (t.type === 'alleanza') gBonus += 0.05;
      });
      state.diplomacy.sanctions.forEach(function (s) {
        if (s.target === id) gBonus -= s.kind === 'economica' ? 0.8 : s.kind === 'tecnologica' ? 0.4 : 0.2;
      });
      if (gBonus !== 0) {
        c.mods.push({ growth: gBonus, months: 1, _tmpDipl: true });
      }
    });
    // pulizia dei modificatori diplomatici temporanei del mese scorso
    Object.keys(state.countries).forEach(function (id) {
      const c = state.countries[id];
      c.mods = c.mods.filter(function (m) { return !m._tmpDipl; });
    });
  }

  // ------------------------------------------------------------
  //  Rapporti d'affari: il giocatore può chiedere un accordo commerciale
  // ------------------------------------------------------------
  function tradeDeal(state, actorId, targetId) { return proposeTreaty(state, actorId, targetId, 'commerciale'); }

  AP.diplomacy = {
    TREATY_TYPES: TREATY_TYPES, ensureDiplomacy: ensureDiplomacy,
    treatiesBetween: treatiesBetween, hasTreaty: hasTreaty,
    proposeTreaty: proposeTreaty, sendAid: sendAid, pressure: pressure,
    mediate: mediate, targetedSanction: targetedSanction, jointMission: jointMission,
    monthly: monthly, tradeDeal: tradeDeal
  };
})(typeof window !== 'undefined' ? window : globalThis);

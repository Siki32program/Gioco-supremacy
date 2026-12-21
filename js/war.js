/* ============================================================
   ATLANTE DEL POTERE — js/war.js
   Conflitti tattici (prima versione):
   - ogni guerra ha 4 fronti (Nord, Centro, Sud, Mare)
   - unità: fanteria, corazzati, artiglieria, aviazione, marina
   - risoluzione giornaliera con logistica, prontezza, tecnologia
   - avanzamento/ritirata dei fronti, occupazione, resa
   - log di battaglia consultabile nella scheda Difesa
   ============================================================ */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util, E = AP.engine;

  const FRONTS = ['Fronte Nord', 'Fronte Centro', 'Fronte Sud', 'Fronte Marittimo'];
  const UNIT_TYPES = {
    fanteria: { name: 'Fanteria', icon: '🪖', cost: 0.4, atk: 1.0, def: 1.1, speed: 1 },
    corazzati: { name: 'Corazzati', icon: '🚜', cost: 1.0, atk: 1.8, def: 1.2, speed: 2 },
    artiglieria: { name: 'Artiglieria', icon: '🎯', cost: 0.8, atk: 1.5, def: 0.8, speed: 0 },
    aviazione: { name: 'Aviazione', icon: '✈️', cost: 1.6, atk: 2.0, def: 1.0, speed: 3 },
    marina: { name: 'Marina', icon: '🚢', cost: 1.4, atk: 1.6, def: 1.3, speed: 2 }
  };

  function ensureWar(state) {
    if (!state.wars) state.wars = {};
  }

  // ------------------------------------------------------------
  //  Creazione di un conflitto tattico
  // ------------------------------------------------------------
  function startWar(state, aId, bId) {
    ensureWar(state);
    const key = aId < bId ? aId + '|' + bId : bId + '|' + aId;
    if (state.wars[key]) return state.wars[key];
    const a = state.countries[aId] || state.aiCountries[aId];
    const b = state.countries[bId] || state.aiCountries[bId];
    if (!a || !b) return null;
    const w = {
      key: key, a: aId, b: bId, started: state.day, day: 0,
      fronts: FRONTS.map(function (f) { return { name: f, pos: 0, aPow: 0, bPow: 0 }; }),
      occupation: { a: 0, b: 0 },
      units: { a: [], b: [] },
      logistics: { a: 70, b: 70 },
      morale: { a: 70, b: 70 },
      casualties: { a: 0, b: 0 },
      log: [], ended: false, winner: null, result: null,
      warCost: { a: 0, b: 0 }
    };
    // unità iniziali proporzionali alle forze armate
    w.units.a = makeUnits(a, true);
    w.units.b = makeUnits(b, false);
    state.wars[key] = w;
    logLine(state, w, 'Inizio delle ostilità tra ' + a.name + ' e ' + b.name + '.');
    return w;
  }

  function makeUnits(c, isA) {
    const size = (c.army && c.army.size) || 1;
    const out = [];
    const composition = [
      ['fanteria', 0.50], ['corazzati', 0.18], ['artiglieria', 0.14], ['aviazione', 0.10], ['marina', 0.08]
    ];
    composition.forEach(function (cp) {
      const n = Math.max(1, Math.round(size * cp[1] * 4));
      for (let i = 0; i < n; i++) {
        out.push({ id: i, type: cp[0], strength: 100, morale: 70 + Math.random() * 20, xp: 2, front: i % 4 });
      }
    });
    out.forEach(function (u, i) { u.id = i; u.front = i % 4; });
    return out;
  }

  function logLine(state, w, text) {
    w.log.unshift({ date: Object.assign({}, state.date), text: text });
    if (w.log.length > 60) w.log.length = 60;
  }

  // ------------------------------------------------------------
  //  Potenza di un lato su un fronte
  // ------------------------------------------------------------
  function powerOnFront(state, w, side, frontIdx) {
    const cid = side === 'a' ? w.a : w.b;
    const c = state.countries[cid] || state.aiCountries[cid];
    if (!c) return 0;
    const units = w.units[side].filter(function (u) { return u.front === frontIdx && u.strength > 0; });
    let p = 0;
    units.forEach(function (u) {
      const def = UNIT_TYPES[u.type];
      const base = def.atk * 0.6 + def.def * 0.4;
      p += (u.strength / 100) * (u.morale / 100) * base * (1 + u.xp * 0.03);
    });
    // modificatori del paese
    const tech = ((c.army && c.army.tech) || 40) / 100;
    const readiness = ((c.army && c.army.readiness) || 50) / 100;
    const logistics = (w.logistics[side] || 60) / 100;
    const occupationBonus = 1 + ((w.occupation[side] || 0) / 100) * 0.35;
    // deterrenza / alleanze: se il paese ha alleati con trattato di alleanza attivo, +bonus
    let allyBonus = 1;
    if (state.diplomacy && state.treaties) {
      const allies = state.treaties.filter(function (t) { return t.until > state.day && t.type === 'alleanza' && (t.a === cid || t.b === cid); });
      allyBonus += Math.min(0.25, allies.length * 0.05);
    }
    // bonus difensivo: chi è attaccato combatte sul proprio territorio (+18%)
    const isAttacker = (side === 'a') === (w.a === cid);
    const defBonus = isAttacker ? 1.0 : 1.18;
    // forza degli alleati nel blocco militare (se membro di un'organizzazione con difesa comune)
    let orgBonus = 1;
    if (AP.orgs) {
      const eff = AP.orgs.memberEffects(state, c);
      orgBonus += (eff.defense || 0) * 0.3 + (eff.deterrence || 0) * 0.2;
    }
    return p * (0.7 + tech * 0.5) * (0.85 + readiness * 0.35) * (0.7 + logistics * 0.5) * occupationBonus * allyBonus * orgBonus * defBonus;
  }

  // ------------------------------------------------------------
  //  Giornata di guerra
  // ------------------------------------------------------------
  function warDay(state) {
    ensureWar(state);
    const keys = Object.keys(state.wars);
    if (!keys.length) return;
    keys.forEach(function (k) {
      const w = state.wars[k];
      if (w.ended) return;
      w.day++;
      const rng = new U.Rng(U.hashStr('twar:' + state.seed + ':' + k + ':' + state.day));
      const ca = state.countries[w.a] || state.aiCountries[w.a];
      const cb = state.countries[w.b] || state.aiCountries[w.b];
      if (!ca || !cb) { w.ended = true; w.result = 'annullata'; return; }

      // 1. fronti
      for (let f = 0; f < w.fronts.length; f++) {
        const fr = w.fronts[f];
        const pa = powerOnFront(state, w, 'a', f);
        const pb = powerOnFront(state, w, 'b', f);
        fr.aPow = pa; fr.bPow = pb;
        const diff = (pa - pb) / Math.max(1, pa + pb);
        // lo squilibrio conta in modo non lineare: un vantaggio schiacciante sfonda, uno lieve logora
        let delta = Math.sign(diff) * Math.pow(Math.abs(diff), 1.5) * 0.55;
        if (fr.name === 'Fronte Marittimo') delta *= 0.6; // il mare è più lento
        delta += (rng.next() - 0.5) * 0.25;
        fr.pos = U.clamp(fr.pos + delta, -100, 100);
        if (fr.pos > 15 && delta > 0 && rng.chance(0.05)) logLine(state, w, ca.name + ' avanza su ' + fr.name + ' (settori occupati ' + fr.pos.toFixed(0) + ').');
        if (fr.pos < -15 && delta < 0 && rng.chance(0.05)) logLine(state, w, cb.name + ' avanza su ' + fr.name + ' (settori occupati ' + fr.pos.toFixed(0) + ').');
      }

      // 2. occupazione e morale
      const avgA = w.fronts.reduce(function (s, f) { return s + Math.max(0, f.pos); }, 0) / 4;
      const avgB = w.fronts.reduce(function (s, f) { return s + Math.max(0, -f.pos); }, 0) / 4;
      w.occupation.a = U.clamp(avgA, 0, 100);
      w.occupation.b = U.clamp(avgB, 0, 100);
      // 3. perdite e logistica
      const lossA = Math.abs(rng.gauss()) * 0.12 * (1 + avgB / 70) + (avgB > 40 ? 0.05 : 0);
      const lossB = Math.abs(rng.gauss()) * 0.12 * (1 + avgA / 70) + (avgA > 40 ? 0.05 : 0);
      w.casualties.a += Math.round(lossA * 1200);
      w.casualties.b += Math.round(lossB * 1200);
      // consumo di forza delle unità
      ['a', 'b'].forEach(function (side) {
        const loss = side === 'a' ? lossA : lossB;
        w.units[side].forEach(function (u) { if (u.strength > 0) { u.strength = Math.max(0, u.strength - loss * (0.5 + rng.next())); u.xp = Math.min(100, u.xp + 0.02); } });
      });
      // 4. logistica e morale
      const cstA = 1 - (w.occupation.a / 100) * 0.1;
      const cstB = 1 - (w.occupation.b / 100) * 0.1;
      w.logistics.a = U.clamp(w.logistics.a + (72 - w.logistics.a) * 0.02 - (avgB > 30 ? 0.22 : 0), 5, 100);
      w.logistics.b = U.clamp(w.logistics.b + (72 - w.logistics.b) * 0.02 - (avgA > 30 ? 0.22 : 0), 5, 100);
      w.morale.a = U.clamp(w.morale.a + (62 - w.morale.a) * 0.02 + (avgA - avgB) * 0.004 - (w.casualties.a > 150000 ? 0.05 : 0), 5, 100);
      w.morale.b = U.clamp(w.morale.b + (62 - w.morale.b) * 0.02 + (avgB - avgA) * 0.004 - (w.casualties.b > 150000 ? 0.05 : 0), 5, 100);
      ['a', 'b'].forEach(function (side) { w.units[side].forEach(function (u) { u.morale = U.clamp(u.morale + (w.morale[side] - u.morale) * 0.05, 5, 100); }); });
      // 5. costi di guerra mensili (accumulati)
      w.warCost.a += (ca.gdp || 1) * 0.0008;
      w.warCost.b += (cb.gdp || 1) * 0.0008;
      // 6. esito
      const frontScore = w.fronts.reduce(function (s, f) { return s + f.pos; }, 0) / 4;
      const minDays = 45;
      if (w.day >= minDays && (frontScore > 58 || w.occupation.a > 72)) return endWarTattico(state, w, 'a');
      if (w.day >= minDays && (frontScore < -58 || w.occupation.b > 72)) return endWarTattico(state, w, 'b');
      if (w.day > 365 * 4) return endWarTattico(state, w, 'tregua');
      if (w.casualties.a > 900000 && w.casualties.b > 900000) return endWarTattico(state, w, 'tregua');
    });
  }

  function endWarTattico(state, w, winner) {
    w.ended = true; w.winner = winner;
    const ca = state.countries[w.a] || state.aiCountries[w.a];
    const cb = state.countries[w.b] || state.aiCountries[w.b];
    let text = '';
    if (winner === 'a') { w.result = ca.name + ' vince la guerra'; text = ca.name + ' vince il conflitto e occupa il territorio nemico.'; }
    else if (winner === 'b') { w.result = cb.name + ' vince la guerra'; text = cb.name + ' vince il conflitto e occupa il territorio nemico.'; }
    else { w.result = 'Tregua per esaurimento'; text = 'Nessuno prevale: tregua dopo anni di scontri.'; }
    const playA = state.countries[w.a], playB = state.countries[w.b];
    // chiude il conflitto semplificato nell'engine (solo per i paesi giocabili)
    if (winner === 'a') {
      if (playA) E.endWar(state, playA, playB || null, 'vittoria', null);
      else if (playB) E.endWar(state, playB, null, 'sconfitta', null);
    } else if (winner === 'b') {
      if (playB) E.endWar(state, playB, playA || null, 'vittoria', null);
      else if (playA) E.endWar(state, playA, null, 'sconfitta', null);
    } else {
      if (playA) E.endWar(state, playA, playB || null, 'stanchezza', null);
      else if (playB) E.endWar(state, playB, null, 'stanchezza', null);
    }
    // paese IA coinvolto: azzera lo stato di guerra
    [w.a, w.b].forEach(function (cid) { if (state.aiCountries[cid]) state.aiCountries[cid].warWith = null; });
    logLine(state, w, text);
    E.pushNews(state, 'guerra', 'Fine della guerra: ' + w.result, text + ' Perdite: ' + ca.name + ' ' + Math.round(w.casualties.a / 1000) + 'k, ' + cb.name + ' ' + Math.round(w.casualties.b / 1000) + 'k.', w.a, 'bad');
    E.logEvent(state, 'guerra', 'Conflitto tattico concluso: ' + w.result + '.');
  }

  // ------------------------------------------------------------
  //  Ordini del giocatore
  // ------------------------------------------------------------
  function myActive(state) {
    // trova il conflitto attivo del paese giocatore
    if (!state.wars) return null;
    const pid = state.player && state.player.countryId;
    const own = (state.countries[pid] && state.countries[pid].id) || pid;
    if (!own) return null;
    return activeFor(state, own) || activeFor(state, pid);
  }
  function orderMove(state, side, unitIdx, frontIdx) {
    const w = myActive(state);
    if (!w) return 'Nessun conflitto attivo.';
    const u = w.units[side] && w.units[side][unitIdx];
    if (!u) return 'Unità inesistente.';
    if (u.strength <= 5) return 'Unità troppo debole.';
    u.front = U.clamp(frontIdx, 0, 3);
    return UNIT_TYPES[u.type].name + ' spostata su ' + FRONTS[u.front] + '.';
  }
  function reinforce(state, side) {
    const w = myActive(state);
    if (!w) return 'Nessun conflitto attivo.';
    const cid = side === 'a' ? w.a : w.b;
    const c = state.countries[cid];
    if (!c) return 'Paese non giocabile.';
    const cost = Math.max(0.3, c.gdp * 0.004);
    if (c.debt + cost > c.gdp * 2.5) return 'Debito troppo alto.';
    c.debt += cost;
    let added = 0;
    ['fanteria', 'corazzati', 'artiglieria'].forEach(function (t) {
      for (let i = 0; i < 3; i++) {
        const n = Math.max(1, Math.round(((c.army && c.army.size) || 1) * 0.016));
        for (let j = 0; j < n; j++) { w.units[side].push({ id: w.units[side].length, type: t, strength: 100, morale: 65, xp: 0, front: (w.day + j) % 4 }); added++; }
      }
    });
    return 'Rinforzi: ' + added + ' nuove unità al fronte.';
  }

  // ------------------------------------------------------------
  //  Vista per la UI
  // ------------------------------------------------------------
  function activeFor(state, countryId) {
    if (!state.wars) return null;
    const keys = Object.keys(state.wars);
    for (let i = 0; i < keys.length; i++) {
      const w = state.wars[keys[i]];
      if (!w.ended && (w.a === countryId || w.b === countryId)) return w;
    }
    return null;
  }
  function closeWarBetween(state, aId, bId) {
    if (!state.wars) return;
    Object.keys(state.wars).forEach(function (k) {
      const w = state.wars[k];
      if (w.ended) return;
      if ((w.a === aId && w.b === bId) || (w.a === bId && w.b === aId)) { w.ended = true; w.winner = 'tregua'; w.result = 'Cessate il fuoco'; }
    });
  }
  function listWars(state) {
    if (!state.wars) return [];
    return Object.keys(state.wars).map(function (k) { return state.wars[k]; }).sort(function (x, y) { return y.started - x.started; });
  }

  AP.war = {
    FRONTS: FRONTS, UNIT_TYPES: UNIT_TYPES, ensureWar: ensureWar, startWar: startWar,
    warDay: warDay, endWarTattico: endWarTattico, powerOnFront: powerOnFront,
    orderMove: orderMove, reinforce: reinforce, activeFor: activeFor, myActive: myActive, listWars: listWars, closeWarBetween: closeWarBetween
  };
})(typeof window !== 'undefined' ? window : globalThis);

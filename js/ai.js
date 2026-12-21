/* ============================================================
   ATLANTE DEL POTERE — js/ai.js
   Intelligenza artificiale offline (nessun LLM, solo regole e RNG).
   - AI dei paesi: aggiustano tasse e spese, fanno diplomazia,
     dichiarano guerre e firmano paci.
   - AI delle aziende: i concorrenti reagiscono (prezzi, marketing, R&S).
   - AI delle opposizioni: se il giocatore perde il potere, gli
     avversari governano e il giocatore deve riconquistare consenso.
   ============================================================ */
(function (root) {
  'use strict';
  const AP = root.AP;
  const U = AP.util, E = AP.engine, D = AP.data.config;

  // ------------------------------------------------------------
  //  Paesi: politiche fiscali automatiche (una volta l'anno)
  // ------------------------------------------------------------
  function aiCountryBudget(state, c, rng) {
    // Obiettivo: tenere il disavanzo sotto controllo senza strangolare la crescita.
    // Regole semplici e leggibili:
    //  - se il debito è alto (>100% PIL) o il disavanzo > 5%: taglia spese e alza tasse
    //  - se c'è recessione o disoccupazione alta: stimola (spende di più, taglia tasse)
    //  - se il paese è ricco e in pace: investe in ricerca e istruzione
    const debtPct = c.debtPct || 0;
    const defPct = c.deficitPct || 0;
    const isRich = c.dev > 70;
    let changed = false;

    const adjustSpend = function (key, delta) {
      const v = c.spending[key] + delta;
      if (v >= 0.5 && v <= 30 && Math.abs(delta) >= 0.05) { c.spending[key] = +v.toFixed(2); changed = true; }
    };
    const adjustTax = function (key, delta) {
      const v = c.taxes[key] + delta;
      const cap = (D.TAXES.find(function (t) { return t.id === key; }) || {}).max || 60;
      if (v >= 0 && v <= cap && Math.abs(delta) >= 0.25) { c.taxes[key] = +v.toFixed(1); changed = true; }
    };

    if (debtPct > 100 || defPct > 5) {
      // consolidamento: tagli moderati
      adjustSpend('welfare', -0.25);
      adjustSpend('infra', -0.1);
      adjustSpend('difesa', -0.08);
      adjustTax('iva', 0.4);
      adjustTax('irpef', 0.4);
      if (debtPct > 130) adjustTax('corp', 0.5);
    } else if (c.growth < 0.5 || c.unemployment > 9) {
      // stimolo
      adjustSpend('infra', 0.25);
      adjustSpend('welfare', 0.2);
      adjustTax('irpef', -0.4);
      adjustTax('iva', -0.3);
    } else if (isRich && !c.army.war) {
      // investimento
      adjustSpend('ricerca', 0.15);
      adjustSpend('istruzione', 0.12);
      adjustSpend('infra', 0.08);
    } else if (c.army.war) {
      adjustSpend('difesa', 0.5);
      adjustTax('corp', 0.3);
    }
    // le spese non possono superare il 150% del valore storico di partenza
    Object.keys(c.spending).forEach(function (k) {
      const base = c.spendBase0 && c.spendBase0[k] ? c.spendBase0[k] : c.spending[k];
      if (c.spending[k] > base * 2.5) c.spending[k] = +(base * 2.5).toFixed(2);
      if (c.spending[k] < base * 0.35) c.spending[k] = +(base * 0.35).toFixed(2);
    });
    if (changed) {
      // aggiorna il bilancio dell'IA (il giocatore passa per AP.actions.refreshBudget)
      if (E.computeRevenue && E.computeSpend) {
        c.revenue = E.computeRevenue(c);
        c.spend = E.computeSpend(c);
        c.deficit = c.spend - c.revenue;
        c.deficitPct = c.gdp > 0 ? c.deficit / c.gdp * 100 : 0;
        c.debtPct = c.gdp > 0 ? c.debt / c.gdp * 100 : 0;
      }
      if (c.player) return; // il giocatore gestisce il proprio paese
      // notizia solo per i paesi più visibili
      if (rng.chance(0.25) && c.gdp > 500) {
        E.pushNews(state, 'economia', 'Manovra di bilancio in ' + c.name,
          'Il governo rivede tasse e spese per tenere il disavanzo al ' + U.nfmt(c.deficitPct, 1) + '% del PIL.', c.id, 'info');
      }
    }
  }

  // ------------------------------------------------------------
  //  Paesi: diplomazia automatica (una volta l'anno)
  // ------------------------------------------------------------
  function aiCountryDiplomacy(state, c, rng) {
    if (c.player) return;
    const ids = Object.keys(state.countries).filter(function (x) { return x !== c.id; });
    // sceglie un partner: chi gli è più vicino o un paese della stessa area
    const target = ids[Math.floor(rng.next() * ids.length)];
    if (!target) return;
    const rel = E.getRelation(state, c.id, target);
    if (c.army.war) {
      // cerca la pace se la guerra è lunga e costosa
      const dur = state.day - (c.army.war.startedDay || state.day);
      const enemy = c.army.war.enemyId && state.countries[c.army.war.enemyId] ? state.countries[c.army.war.enemyId] : null;
      if (dur > 540 && rng.chance(0.3)) {
        E.endWar(state, c, enemy, 'stanchezza', rng);
        return;
      }
    }
    if (rel > 20) {
      E.addRelation(state, c.id, target, 2);
      if (rng.chance(0.15)) {
        E.pushNews(state, 'mondo', 'Intesa tra ' + c.name + ' e ' + state.countries[target].name,
          'I due governi firmano un accordo commerciale. Relazioni più salde.', c.id, 'good');
      }
    } else if (rel < -60 && rng.chance(0.06) && !c.army.war) {
      // escalation diplomatica, non guerra automatica
      E.addRelation(state, c.id, target, -5);
      E.pushNews(state, 'mondo', 'Tensione tra ' + c.name + ' e ' + state.countries[target].name,
        'Scambi di accuse e manovre militari lungo i confini: lo scontro si avvicina.', c.id, 'warn');
    }
  }

  // ------------------------------------------------------------
  //  Aziende concorrenti: reagiscono ai prezzi e agli investimenti
  // ------------------------------------------------------------
  function aiCompanies(state, rng) {
    const ids = Object.keys(state.companies);
    // i concorrenti non-giocatore fanno scelte automatiche annuali
    for (let i = 0; i < ids.length; i++) {
      const co = state.companies[ids[i]];
      if (co.player) continue;
      // se il settore è in forte crescita, investe di più
      const sectorGrowth = state.worldSectorGrowth && state.worldSectorGrowth[co.sector] || 0;
      if (rng.chance(0.10)) {
        // piccoli aggiustamenti: più marketing se il brand è debole, più R&S se la quota cala
        if (co.brand < 45 && co.cash > co.revenue * 0.05) co.marketing *= 1.03;
        if (co.share < 0.01 && co.cash > co.revenue * 0.05) co.rd *= 1.04;
        if (co.priceLevel > 1.15) co.priceLevel *= 0.99;
        if (co.priceLevel < 0.88) co.priceLevel *= 1.01;
        if (sectorGrowth > 4 && co.cash > co.revenue * 0.1) { co.tech += 0.15; co.capacity = (co.capacity || 1) * 1.01; }
      }
      // bancarotta silenziosa per i concorrenti (più rara di quella del giocatore)
      if (co.cash < -co.revenue * 0.5 && co.debt > co.revenue * 2.5 && rng.chance(0.02)) {
        delete state.companies[ids[i]];
      }
    }
  }

  // ------------------------------------------------------------
  //  Opposizione: se il giocatore non è al potere, l'IA governa
  //  e il giocatore deve riguadagnare consenso (azione runForOffice)
  // ------------------------------------------------------------
  function aiOpposition(state, rng) {
    const p = state.player;
    if (!p || p.role !== 'capo' || p.inPower) return;
    const c = state.countries[p.countryId];
    if (!c) return;
    // il consenso del giocatore cresce lentamente se il governo di turno sbaglia
    const inc = c.parties[c.incumbentParty];
    const unpopular = (c.approval < 40) || (c.growth < 0.5) || (c.unemployment > 8);
    if (unpopular) p.oppositionStrength = Math.min(100, (p.oppositionStrength || 0) + 1.5);
    else p.oppositionStrength = Math.max(0, (p.oppositionStrength || 0) + 0.3);
    if (rng.chance(0.04) && c.gdp > 300) {
      E.pushNews(state, 'politica', (p.name || 'Lei') + ' all\'opposizione',
        'Critica il governo su economia e occupazione. Consenso personale: ' + U.nfmt(p.oppositionStrength, 0) + '/100.', c.id, 'info');
    }
  }

  // ------------------------------------------------------------
  //  Meta: cose che non hanno bisogno di AI ma di manutenzione
  // ------------------------------------------------------------
  function monthly(state) {
    if (!state || !state.countries) return;
    const rng = new U.Rng(U.hashStr('ai:' + state.seed + ':' + Math.floor(state.day / 30.44)));
    const ids = Object.keys(state.countries);

    // 1. Politiche fiscali automatiche: una volta l'anno (gennaio) oppure per paesi piccoli ogni 6 mesi
    if (state.date.m === 1 && state.date.d <= 3) {
      for (let i = 0; i < ids.length; i++) {
        aiCountryBudget(state, state.countries[ids[i]], rng);
      }
    }
    // 2. Diplomazia automatica: ogni 4 mesi
    if (state.date.m % 4 === 1 && state.date.d <= 3) {
      for (let i = 0; i < ids.length; i++) {
        aiCountryDiplomacy(state, state.countries[ids[i]], rng);
      }
    }
    // 3. Aziende concorrenti: ogni 6 mesi
    if (state.date.m % 6 === 1 && state.date.d <= 3 && state.companies) {
      aiCompanies(state, rng);
    }
    // 4. Opposizione
    aiOpposition(state, rng);
    // 5. organizzazioni internazionali (espulsioni, adesioni, sanzioni)
    if (AP.orgs) AP.orgs.aiOrgs(state, new U.Rng(U.hashStr('orgs:' + state.seed + ':' + Math.floor(state.day / 30.44))));
    // 6. decisioni automatiche sui trattati: se il paese è membro di un blocco, firma accordi con gli alleati
    if (state.date.m === 3 && state.date.d <= 3 && AP.diplomacy) aiTreaties(state, rng);
  }

  // Trattati e alleanze automatiche tra paesi IA
  function aiTreaties(state, rng) {
    const ids = Object.keys(state.countries);
    for (let i = 0; i < ids.length; i++) {
      const c = state.countries[ids[i]];
      if (c.player) continue;
      // un alleato forte può proporre cooperazione
      const allies = ids.filter(function (x) { return x !== c.id && E.getRelation(state, c.id, x) >= 55 && !AP.diplomacy.hasTreaty(state, c.id, x, 'commerciale'); });
      if (allies.length && rng.chance(0.25)) {
        const t = allies[Math.floor(rng.next() * allies.length)];
        state.treaties.push({ id: 't' + (state.treaties.length + 1), a: c.id, b: t, type: 'commerciale', from: state.day, until: state.day + 96 * 30.44 });
        E.addRelation(state, c.id, t, 4);
      }
    }
  }

  AP.ai = { monthly: monthly, aiCountryBudget: aiCountryBudget, aiCountryDiplomacy: aiCountryDiplomacy, aiCompanies: aiCompanies, aiOpposition: aiOpposition };
})(typeof window !== 'undefined' ? window : globalThis);

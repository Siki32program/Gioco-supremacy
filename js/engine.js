/* Atlante del Potere — motore di simulazione (nessuna grafica) */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util;

  const VERSION = 1;
  const START = { y: 2026, m: 1, d: 1 };

  // ============================================================
  //  CREAZIONE PARTITA
  // ============================================================
  function newGame(opts) {
    const cfg = AP.data.config;
    const diff = (opts && opts.difficulty) || 'normale';
    const seed = (opts && opts.seed) || (hash(JSON.stringify(opts || {})) || 12345);
    const state = {
      v: VERSION,
      seed: seed,
      rngS: (seed >>> 0) || 1,
      date: { y: START.y, m: START.m, d: START.d },
      day: 0,
      difficulty: diff,
      speed: 0,
      player: null,
      countries: {},
      aiCountries: {},
      companies: {},
      relations: {},
      treaties: [],
      wars: {},
      diplomacy: { aid: [], pressure: {}, mediations: 0, sanctions: [] },
      oilPrice: 76,
      gasPrice: 11,
      worldGdp: 0,
      news: [],
      log: [],
      choices: null,
      dialogs: [],
      elections: [],
      stats: { years: 0, gdpStart: 0, approvalMin: 100, approvalMax: 0, wars: 0, laws: 0 },
      nextId: 1
    };

    // ---- paesi giocabili ----
    const defs = AP.data.countries;
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      if (d.playable) state.countries[d.id] = makeCountry(state, d, i);
      else state.aiCountries[d.id] = makeAiCountry(state, d, i);
    }
    computeWorld(state);
    // ---- aziende ----
    makeCompanies(state);
    // ---- organizzazioni ----
    state.orgs = {};
    cfg.ORGS.forEach(function (o) {
      state.orgs[o.id] = { id: o.id, name: o.name, members: o.members === 'all' ? Object.keys(state.countries).concat(Object.keys(state.aiCountries)) : o.members.slice() };
    });
    // ---- relazioni internazionali ----
    makeRelations(state);
    if (AP.orgs) AP.orgs.ensureOrgs(state);
    if (AP.diplomacy) AP.diplomacy.ensureDiplomacy(state);
    if (AP.war) AP.war.ensureWar(state);

    // ---- giocatore ----
    const role = (opts && opts.role) || 'capo';
    if (role === 'ceo') {
      let cid = (opts && opts.companyId) || null;
      if (!cid) { const list = listedCompanies(state); cid = list[0]; }
      state.player = makeCeo(state, cid, opts && opts.name);
    } else {
      const cid = (opts && opts.countryId) || 'IT';
      state.player = makeCapo(state, cid, opts && opts.name);
      const cc = state.countries[cid];
      if (cc && cc.parties && cc.parties.length) {
        state.player.partyIdx = cc.incumbentParty;
        cc.leader = cc.leader || {};
        cc.leader.name = state.player.name;
      }
    }
    state.stats.gdpStart = getPlayerCountry(state) ? getPlayerCountry(state).gdp : 0;

    // notizia d'apertura
    pushNews(state, 'mondo', 'Benvenuto ad Atlante del Potere', 'Inizia la simulazione il ' + U.dateLong(state.date) + '. ' + (state.player.role === 'capo' ? 'Lei guida ' + getPlayerCountry(state).name + '.' : 'Lei è amministratore delegato di ' + state.companies[state.player.companyId].name + '.'));
    if (AP.events) AP.events.setState(state);
    return state;
  }

  let _hashSeed = 0;
  function hash(s) { _hashSeed = (U.hashStr(s) ^ (_hashSeed * 31)) >>> 0; return _hashSeed; }

  function makeCountry(state, d, idx) {
    const rng = new U.Rng(U.hashStr('country:' + d.id + ':' + state.seed));
    const taxes = {}, spending = {};
    AP.data.config.TAXES.forEach(function (t) { taxes[t.id] = d.tax && t.id === 'irpef' ? d.tax : t.def; });
    // correzione: tasse personalizzate per paese (alcune variano in base a reddito/imposte reali)
    taxes.irpef = U.clamp(Math.round(d.tax - 4), 8, 55);
    taxes.soc = U.clamp(Math.round(d.tax - 6), 5, 50);
    taxes.corp = U.clamp(Math.round(22 + (rng.next() - 0.5) * 10), 10, 40);
    taxes.iva = U.clamp(Math.round(16 + (rng.next() - 0.5) * 8), 5, 27);
    taxes.accise = U.clamp(Math.round(8 + (rng.next() - 0.5) * 6), 0, 30);
    taxes.patrimonio = 0.5;
    taxes.dazi = 3;
    taxes.tasseTech = 0;
    AP.data.config.SPENDING.forEach(function (s) {
      spending[s.id] = s.def;
      if (s.id === 'difesa') spending[s.id] = Math.max(0.4, Math.round(d.def * 10) / 10);
      if (s.id === 'sanita') spending[s.id] = d.tier > 75 ? 7.2 : d.tier > 55 ? 5.0 : 2.6;
      if (s.id === 'istruzione') spending[s.id] = d.tier > 75 ? 4.8 : d.tier > 55 ? 3.6 : 2.0;
      if (s.id === 'welfare') spending[s.id] = d.tier > 75 ? 13.0 : d.tier > 55 ? 8.5 : 4.0;
      if (s.id === 'infra') spending[s.id] = d.tier > 75 ? 3.0 : d.tier > 55 ? 3.6 : 2.6;
      if (s.id === 'ricerca') spending[s.id] = d.tier > 75 ? 1.8 : d.tier > 55 ? 1.0 : 0.4;
    });

    const gdp = d.gdp;
    const taxBase = Object.assign({}, taxes);
    const sectorOut = d.dist.map(function (sh) { return sh * gdp; });
    const naturalUnemp = U.clamp(3 + (100 - d.tier) * 0.11, 2.5, 28);

    const c = {
      id: d.id, name: d.name, region: d.region, playable: true, arch: d.arch,
      ind: d.tier, tier: d.tier, tour: d.tour || 0,
      pop: d.pop, gdp: gdp, gdpPC: gdp / d.pop,
      sectorOut: sectorOut, sectorShare: d.dist.slice(),
      growth: U.clamp(1.2 + (d.tier - 50) * 0.03, 0.2, 6.5),
      potentialGrowth: 0,
      inflation: U.clamp(0.5 + (100 - d.tier) * 0.02, 0.2, 30),
      unemployment: naturalUnemp + (rng.next() - 0.5) * 2,
      naturalUnemp: naturalUnemp,
      interestRate: d.ir || 4,
      approval: U.clamp(40 + (d.tier - 50) * 0.25 + (rng.next() - 0.5) * 10, 20, 70),
      stability: d.stab || 50,
      freedom: d.free || 60,
      dev: d.tier,
      corruption: d.cor || 50,
      taxes: taxes, spending: spending, taxBase: taxBase,
      revenue: 0, spend: 0, deficit: 0, interest: 0,
      debt: gdp * d.pct / 100, debtPct: d.pct,
      energy: {
        mix: Object.assign({}, d.energy),
        prod: Object.assign({}, d.prod),
        renewablesTarget: 30
      },
      army: {
        spendPct: d.def, size: d.mil, readiness: 60 + rng.next() * 15, tech: U.clamp(d.tier * 0.7 + rng.next() * 15, 20, 95),
        manpower: Math.round(d.pop * (0.15 + d.mil * 0.02)), // migliaia
        nuclear: (d.prod.nu || 0) > 0 && (d.id === 'US' || d.id === 'RU' || d.id === 'CN' || d.id === 'GB' || d.id === 'FR' || d.id === 'IN' || d.id === 'PK' || d.id === 'IL' || d.id === 'IR' || d.id === 'KR') ? 1 : 0,
        warScore: 0, war: null, casualties: 0
      },
      tourism: { appeal: 50, arrivals: 0, revenue: 0, _init: false },
      parties: makeParties(rng, d),
      incumbentParty: 0,
      electionDate: nextElection(rng, state.date),
      termYears: 4,
      leader: { name: randomName(rng) },
      leaderParty: 0,
      suspicion: 0, // sospetto scandali
      mods: [], // modificatori temporanei
      ledger: [], // spiegazioni ultime variazioni
      flags: { greenPolicy: 0, techTax: 0, privatized: 0, war: false },
      stabilityHistory: [],
      approvalHistory: [],
      gdpHistory: [],
      poverty: U.clamp(24 - (d.tier - 50) * 0.15 - ((d.tier > 75 ? 13.0 : d.tier > 55 ? 8.5 : 4.0) - 12) * 1.1, 1, 60),
      gini: U.clamp(48 - (d.tier - 50) * 0.12 - ((d.tier > 75 ? 13.0 : d.tier > 55 ? 8.5 : 4.0) - 12) * 0.6, 22, 65),
      carbon: U.clamp(7.5 - (d.tier - 50) * 0.04 - d.energy.ren * 0.055, 0.5, 20),
      _appeal: 50,
      renewableShare: d.energy.ren,
      opexp: d.spend || 0
    };
    // calibrazione: la spesa discrezionale viene scalata per centrare un disavanzo iniziale plausibile
    c.revenue = computeRevenue(c);
    {
      const interest0 = c.debt * c.interestRate / 100;
      let discr = 0;
      AP.data.config.SPENDING.forEach(function (sp) { discr += (c.spending[sp.id] || 0) / 100 * c.gdp; });
      const targetDeficit = c.gdp * ((d.tier > 70 ? 2.6 : d.tier > 50 ? 3.5 : 4.5) / 100) * (0.85 + rng.next() * 0.3);
      const wantedDiscr = c.revenue + targetDeficit - interest0;
      let k = wantedDiscr / Math.max(0.001, discr);
      k = U.clamp(k, 0.5, 1.9);
      AP.data.config.SPENDING.forEach(function (sp) { c.spending[sp.id] = U.round((c.spending[sp.id] || 0) * k, 2); });
    }
    c.spendBase0 = Object.assign({}, c.spending);
    c.spend = computeSpend(c);
    c.deficit = c.spend - c.revenue;
    c.deficitPct = c.deficit / c.gdp * 100;
    c.debtPct = c.debt / c.gdp * 100;
    c.incumbentParty = argmax(c.parties.map(function (p) { return p.support; }));
    c.leaderParty = c.incumbentParty;
    if (d.regime === 'autoritario') { c.freedom = Math.min(c.freedom, 40); }
    return c;
  }

  function makeAiCountry(state, d, idx) {
    const rng = new U.Rng(U.hashStr('ai:' + d.id + ':' + state.seed));
    return {
      id: d.id, name: d.name, region: d.region, playable: false, ind: d.tier || 10,
      pop: popForInd(d.tier || 10),
      gdp: d.gdp || 10,
      growth: U.clamp(0.8 + (d.tier - 40) * 0.025 + (rng.next() - 0.5) * 1.2, -1, 8),
      support: (rng.next() * 20 - 4),
      relations: {}, // relazioni con i paesi giocabili (impostate dal default)
      warWith: null
    };
  }

  function popForInd(ind) { return U.clamp(3 + ind * 0.9, 1, 150); }

  function makeParties(rng, d) {
    // supporti iniziali: dipendono da fase politica (autoritario → partito dominante)
    const set = AP.data.config.PARTIES.map(function (p) { return { id: p.id, name: p.name, short: p.short, color: p.color, pos: p.pos, support: 0 }; });
    if (d.regime === 'autoritario') {
      set[0].support = 55; set[1].support = 15; set[2].support = 8; set[3].support = 10; set[4].support = 5; set[5].support = 7;
    } else {
      let raw = set.map(function () { return 5 + rng.next() * 25; });
      const s = raw.reduce(function (a, b) { return a + b; }, 0);
      set.forEach(function (p, i) { p.support = raw[i] / s * 100; });
    }
    return set;
  }
  function nextElection(rng, date) {
    const years = 3 + Math.floor(rng.next() * 3);
    let y = date.y + 1 + Math.floor(rng.next() * Math.max(1, years - 1));
    return { y: y, m: 1 + Math.floor(rng.next() * 12), d: 1 + Math.floor(rng.next() * 20) };
  }
  function randomName(rng) {
    const cfg = AP.data.config;
    return rng.pick(cfg.LEADER_FIRST) + ' ' + rng.pick(cfg.LEADER_LAST);
  }
  function argmax(arr) { let bi = 0; for (let i = 1; i < arr.length; i++) if (arr[i] > arr[bi]) bi = i; return bi; }

  // ---- Aziende ----
  function makeCompanies(state) {
    const cfg = AP.data.config;
    const rng = new U.Rng(U.hashStr('companies:' + state.seed));
    let id = 1;
    const used = {};
    function newName() {
      for (let k = 0; k < 50; k++) {
        const n = rng.pick(cfg.COMPANY_PREFIX) + ' ' + rng.pick(cfg.COMPANY_SUFFIX);
        if (!used[n]) { used[n] = 1; return n; }
      }
      return rng.pick(cfg.COMPANY_PREFIX) + ' ' + rng.pick(cfg.COMPANY_SUFFIX) + ' ' + (id);
    }
    // settori "da aziende" (tutti tranne energia pubblica/acqua)
    const cids = Object.keys(state.countries);
    const sectorIds = AP.data.sectors;
    const weights = [3, 3, 2, 2, 2, 3, 2, 3, 3, 3, 3, 2, 3, 2, 3, 3];
    for (const cid of cids) {
      const c = state.countries[cid];
      const n = c.ind > 75 ? 4 : 3;
      const chosen = [];
      for (let k = 0; k < n; k++) {
        // scegli un settore con quota significativa, pescando tra i più grandi
        let best = -1, bestVal = 0;
        for (let tries = 0; tries < 12; tries++) {
          const si = Math.floor(rng.next() * sectorIds.length);
          if (chosen.indexOf(si) >= 0) continue;
          const v = c.sectorOut[si] * (0.5 + rng.next());
          if (v > bestVal) { bestVal = v; best = si; }
        }
        if (best < 0) best = 0;
        chosen.push(best);
        const si = best;
        const share = 0.008 + rng.next() * 0.04;
        const out = c.sectorOut[si] * share;
        const name = newName();
        const cidC = { id: 'C' + (id++), name: name, countryId: cid, sector: sectorIds[si], sectorIdx: si, share: share,
          revenue: out, costs: out * 0.82, profit: out * 0.18, margin: 0.18,
          employees: Math.round(c.pop * 1000 * 0.35 * share * (si < 4 ? 1.8 : 0.5)) + 50,
          cash: Math.min(out * 0.2, 20) + 0.2, debt: Math.min(out * 0.5, 60), tech: 45 + rng.next() * 35 + (c.ind - 50) * 0.2, brand: 40 + rng.next() * 40,
          priceLevel: 0, // -1 economico, 0 medio, +1 premium
          rd: 2.5, marketing: 2.0, listed: rng.chance(0.45), stockPrice: 0, shares: 100,
          owner: null, player: false, country: cid, age: 0, risk: 0, workers: 1
        };
        cidC.stockPrice = Math.max(0.2, Math.round(out * 2.4 + rng.next() * 5) / 10);
        state.companies[cidC.id] = cidC;
      }
    }
    // giganti globali
    for (let k = 0; k < 10; k++) {
      const cid = cids[Math.floor(rng.next() * cids.length)];
      const c = state.countries[cid];
      const si = [0, 1, 2, 9, 15, 16, 18, 19, 21, 22, 30, 33][Math.floor(rng.next() * 12)];
      const share = 0.04 + rng.next() * 0.06;
      const out = c.sectorOut[si] * share;
      const co = { id: 'C' + (id++), name: newName(), countryId: cid, country: cid, sector: sectorIds[si], sectorIdx: si, share: share,
        revenue: out, costs: out * 0.8, profit: out * 0.2, margin: 0.2,
        employees: Math.round(c.pop * 1000 * 0.4 * share) + 200, cash: Math.min(out * 0.2, 40) + 1, debt: Math.min(out * 0.4, 80),
        tech: 60 + rng.next() * 30, brand: 60 + rng.next() * 30, priceLevel: 0, rd: 3.2, marketing: 2.8,
        listed: true, stockPrice: Math.max(1, Math.round(out * 3) / 10), shares: 100, owner: null, player: false, age: 0, risk: 0, workers: 3 };
      state.companies[co.id] = co;
    }
  }
  function listedCompanies(state) {
    return Object.keys(state.companies).filter(function (id) { return state.companies[id].listed; })
      .sort(function (a, b) { return state.companies[b].revenue - state.companies[a].revenue; });
  }

  // ---- Relazioni ----
  function makeRelations(state) {
    const ids = Object.keys(state.countries);
    const rng = new U.Rng(U.hashStr('rel:' + state.seed));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i; j < ids.length; j++) {
        const a = ids[i], b = ids[j];
        if (a === b) continue;
        state.relations[relKey(a, b)] = Math.round((rng.next() * 60 - 20) / 5) * 5;
      }
    }
    // alleanze: stesse organizzazioni → relazione più alta
    const union = function (orgId, v) {
      const o = state.orgs && state.orgs[orgId];
      if (!o) return;
      for (let i = 0; i < o.members.length; i++) for (let j = i + 1; j < o.members.length; j++) {
        const a = o.members[i], b = o.members[j];
        if (state.countries[a] && state.countries[b]) state.relations[relKey(a, b)] = v + Math.floor(rng.next() * 10);
      }
    };
    union('ue', 70); union('nato', 65); union('brics', 55); union('mercosur', 55); union('asean', 60); union('occidente', 60); union('russo', 62);
    // relazioni tese tra rivali
    const tensions = [['US', 'CN', -25], ['US', 'RU', -45], ['RU', 'UA', -90], ['IR', 'IL', -75], ['IR', 'US', -60], ['IN', 'PK', -65], ['IL', 'PS', -80], ['CN', 'IN', -30], ['CN', 'JP', -25], ['US', 'IR', -55], ['RU', 'PL', -50], ['RU', 'SE', -30], ['TR', 'GR', -25], ['EG', 'ET', -25], ['SA', 'IR', -50], ['US', 'MX', 20], ['CN', 'KR', -10], ['RU', 'DE', -40], ['RU', 'FR', -35], ['RU', 'GB', -45], ['RU', 'IT', -35], ['RU', 'NO', -45], ['RU', 'FI', -40], ['RU', 'BY', 60], ['RU', 'KZ', 40], ['CN', 'TW', -60], ['US', 'KP', -70], ['KP', 'KR', -60], ['CN', 'AU', -20], ['US', 'VE', -50], ['US', 'CU', -55]];
    tensions.forEach(function (t) {
      if (state.countries[t[0]] && state.countries[t[1]]) state.relations[relKey(t[0], t[1])] = t[2];
    });
    // relazioni con paesi IA
    Object.keys(state.aiCountries).forEach(function (aid) {
      const ai = state.aiCountries[aid];
      ids.forEach(function (cid) {
        let r = Math.round((rng.next() * 50 - 15) / 5) * 5;
        if (ai.region === state.countries[cid].region) r += 15;
        ai.relations[cid] = U.clamp(r, -100, 100);
      });
    });
    // azioni di potenza: guerre in corso
    ['RU'].forEach(function (cid) {
      if (state.countries[cid]) { state.countries[cid].flags.war = true; }
    });
  }
  function relKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  function getRelation(state, a, b) {
    if (a === b) return 100;
    if (state.countries[a] && state.countries[b]) return state.relations[relKey(a, b)] || 0;
    if (state.aiCountries[a] && state.countries[b]) return state.aiCountries[a].relations[b] || 0;
    if (state.countries[a] && state.aiCountries[b]) return state.aiCountries[b].relations[a] || 0;
    if (state.aiCountries[a] && state.aiCountries[b]) return 0;
    return 0;
  }
  function setRelation(state, a, b, v) {
    v = U.clamp(v, -100, 100);
    if (state.countries[a] && state.countries[b]) state.relations[relKey(a, b)] = v;
    else if (state.aiCountries[a] && state.countries[b]) state.aiCountries[a].relations[b] = v;
    else if (state.countries[a] && state.aiCountries[b]) state.aiCountries[b].relations[a] = v;
  }
  function addRelation(state, a, b, delta) {
    setRelation(state, a, b, getRelation(state, a, b) + delta);
    // cronologia dei cambiamenti che riguardano il paese del giocatore (per la scheda Diplomazia)
    if (state.player && state.player.role === 'capo' && (a === state.player.countryId || b === state.player.countryId) && Math.abs(delta) >= 4) {
      if (!state.diplomacy) state.diplomacy = { aid: [], pressure: {}, mediations: 0, sanctions: [], log: [] };
      if (!state.diplomacy.log) state.diplomacy.log = [];
      state.diplomacy.log.unshift({ date: Object.assign({}, state.date), a: a, b: b, delta: delta, rel: getRelation(state, a, b) });
      if (state.diplomacy.log.length > 60) state.diplomacy.log.pop();
    }
  }

  // ---- Giocatore ----
  function makeCapo(state, cid, name) {
    if (!cid || !state.countries[cid]) cid = Object.keys(state.countries)[0];
    const c = state.countries[cid];
    return {
      role: 'capo', name: name || randomName(new U.Rng(state.seed + 7)), inPower: true,
      countryId: cid, partyIdx: c.incumbentParty,
      wealth: 2.5, // M$
      assets: [],
      salary: 0.15, // M$/anno
      companyId: null,
      popularityBoost: 0,
      turn: 0
    };
  }
  function makeCeo(state, companyId, name) {
    const co = state.companies[companyId];
    co.player = true;
    co.owner = 'player';
    return {
      role: 'ceo', name: name || randomName(new U.Rng(state.seed + 9)), inPower: true,
      countryId: co.countryId, partyIdx: 0,
      companyId: companyId,
      wealth: 12 + co.revenue * 0.06, assets: [],
      salary: U.clamp(co.revenue * 1.0, 0.5, 30), // M$/anno
      popularityBoost: 0, turn: 0
    };
  }

  function getPlayerCountry(state) {
    if (!state.player) return null;
    if (state.player.role === 'capo') return state.countries[state.player.countryId];
    return null;
  }

  // ============================================================
  //  FISCO
  // ============================================================
  function taxBase(c, id) {
    const g = c.gdp;
    switch (id) {
      case 'irpef': return g * 0.42;
      case 'soc': return g * 0.36;
      case 'corp': return g * 0.075;
      case 'iva': return g * 0.46 * (c.taxes.iva / 22) * (1 - 0.35 * (c.taxes.iva / 22 - 1)); // base si riduce se l'IVA è alta
      case 'accise': return g * 0.035;
      case 'patrimonio': return g * 4.0;
      case 'dazi': return g * 0.3;
      case 'tasseTech': return (c.sectorOut[19] + c.sectorOut[16] + c.sectorOut[21] + c.sectorOut[34]) * 0.5;
      default: return 0;
    }
  }
  function taxRevenue(c, id) {
    const base = taxBase(c, id);
    let r = base * c.taxes[id] / 100;
    if (id === 'iva') {
      // evasione cresce con tassa e corruzione
      const evas = U.clamp((c.taxes.iva - 18) * 0.02 + (100 - c.ind) * 0.0015, 0, 0.35);
      r *= (1 - evas);
    } else if (id === 'irpef' || id === 'soc' || id === 'corp') {
      const evas = U.clamp((100 - c.ind) * 0.0012 + (c.corruption < 50 ? 0.05 : 0), 0, 0.3);
      r *= (1 - evas);
    } else if (id === 'patrimonio') {
      const evas = U.clamp(0.25 + (c.taxes.patrimonio) * 0.05, 0, 0.6);
      r *= (1 - evas);
    }
    return r;
  }
  function computeRevenue(c) {
    let r = 0;
    AP.data.config.TAXES.forEach(function (t) { r += taxRevenue(c, t.id); });
    // entrate non fiscali (tariffe, dividendi, privatizzazioni, aiuti UE)
    r += c.gdp * 0.035;
    if (c.mods.length) for (let i = 0; i < c.mods.length; i++) { const m = c.mods[i]; if (m.rev) r += m.rev * c.gdp / 100; }
    return r;
  }
  function computeSpend(c) {
    let s = 0;
    AP.data.config.SPENDING.forEach(function (sp) { s += (c.spending[sp.id] || 0) / 100 * c.gdp; });
    s += c.debt * c.interestRate / 100;
    if (c.mods.length) for (let i = 0; i < c.mods.length; i++) { const m = c.mods[i]; if (m.spendPct) s += m.spendPct * c.gdp / 100; }
    // costo della guerra
    if (c.army.war) s += c.gdp * 0.015;
    return s;
  }
  function taxFactor(c) { // effetto della variazione delle tasse rispetto all'inizio partita
    let w = 0;
    const base = c.taxBase || {};
    AP.data.config.TAXES.forEach(function (t) {
      const d = c.taxes[t.id] - (base[t.id] !== undefined ? base[t.id] : t.def);
      let f = t.wedge;
      if (t.id === 'irpef') f = 1.0;
      if (t.id === 'soc') f = 1.0;
      if (t.id === 'iva') f = 0.5;
      if (t.id === 'accise') f = 0.25;
      w += d * f * 0.1; // 1 punto di tassa in più = 0.1% di crescita annua in meno
    });
    return w; // punti percentuali di crescita persi (i default sono 0)
  }

  // ============================================================
  //  ECONOMIA MENSILE
  // ============================================================
  function monthlyEconomy(state) {
    const cfg = AP.data.config;
    // prezzi energia globali (shock lenti, mean-reverting)
    const gRng = new U.Rng(U.hashStr('glob:' + state.seed + ':' + state.day));
    const opecBias = AP.orgs && AP.orgs.oilPriceEffect ? AP.orgs.oilPriceEffect(state) : 0;
    state.oilPrice = U.clamp(state.oilPrice + (76 * (1 + opecBias) - state.oilPrice) * 0.02 + gRng.gauss() * 1.4, 35, 160);
    state.gasPrice = U.clamp(state.gasPrice + (11 - state.gasPrice) * 0.02 + gRng.gauss() * 0.18 + (state.oilPrice - 76) * 0.01, 3, 40);
    const oilFactor = (state.oilPrice - 76) / 76; // scostamento % dal prezzo base
    const gasFactor = (state.gasPrice - 11) / 11;
    const globalGrowth = 2.6;

    // ---- paesi giocabili ----
    const ids = Object.keys(state.countries);
    for (const id of ids) {
      const c = state.countries[id];
      const rng = new U.Rng(U.hashStr('eco:' + state.seed + ':' + id + ':' + Math.floor(state.day / 30.44)));
      economyCountry(state, c, rng, oilFactor, gasFactor, globalGrowth);
    }
    // ---- paesi IA (aggregati) ----
    const aiIds = Object.keys(state.aiCountries);
    for (const id of aiIds) {
      const ai = state.aiCountries[id];
      const rng = new U.Rng(U.hashStr('aie:' + state.seed + ':' + id + ':' + Math.floor(state.day / 30.44)));
      ai.growth = U.clamp(ai.growth + (U.clamp(0.8 + (ai.ind - 40) * 0.022 - oilFactor * 0.4, -1.5, 7) - ai.growth) * 0.1 + (rng.next() - 0.5) * 0.5, -2, 9);
      ai.gdp = Math.max(0.002, ai.gdp * (1 + ai.growth / 1200) );
      if (ai.warWith) ai.gdp *= 0.996;
    }
    computeWorld(state);
    state.stats.years = Math.max(state.stats.years, (state.day / 365));
    // trattati e sanzioni: effetti mensili
    if (AP.diplomacy) AP.diplomacy.monthly(state);
  }

  function economyCountry(state, c, rng, oilFactor, gasFactor, globalGrowth) {
    const cfg = AP.data.config;
    const yearFrac = 1 / 12;
    const difMul = state.difficulty === 'difficile' ? 1.5 : state.difficulty === 'facile' ? 0.6 : 1;
    const tourAppeal = isFinite(c._appeal) ? c._appeal : (isFinite(c.tourism.appeal) && c.tourism.appeal > 0 ? c.tourism.appeal : 50);

    // ---- 1. crescita potenziale (punti percentuali annui) ----
    // convergenza: i paesi poveri crescono più in fretta, ma non oltre un tetto ragionevole
    const conv = (100 - c.dev) * 0.045;
    let g = 0.55 + conv;
    g += (c.spending.infra - (c.spendBase0 ? c.spendBase0.infra : 3)) * 0.35
      + (c.spending.ricerca - (c.spendBase0 ? c.spendBase0.ricerca : 1.5)) * 0.4
      + (c.spending.istruzione - (c.spendBase0 ? c.spendBase0.istruzione : 4.2)) * 0.25;
    g -= taxFactor(c) * 0.6;
    g += (c.stability - 55) * 0.04 + (c.freedom - 60) * 0.02;
    g -= Math.max(0, c.debtPct - 90) * 0.04;
    if (c.army.war) g -= 3.5;
    if ((c.flags.greenPolicy || 0) > 0) g -= 1.0;
    c.mods.forEach(function (md) { if (md.growth) g += md.growth; });
    // organizzazioni internazionali: mercato unico, aiuti, isolamento
    let orgEff = { growth: 0, trade: 0, defense: 0, deterrence: 0, readiness: 0, aid: 0, isolation: 0 };
    if (AP.orgs) orgEff = AP.orgs.memberEffects(state, c);
    g += orgEff.growth;
    if (orgEff.isolation > 0) g -= orgEff.isolation * 0.6;
    // i patti commerciali/energetici firmati riducono il costo dell'energia importata
    if (state.treaties) {
      state.treaties.forEach(function (t) {
        if (t.until > state.day && t.type === 'energia' && (t.a === c.id || t.b === c.id)) g += 0.15;
      });
    }
    const impShare = energyImportShare(c);
    g -= impShare * (oilFactor * 3 + gasFactor * 2);
    c.potentialGrowth = g;

    // ---- 2. crescita effettiva (smoothing + shock + tetto di convergenza) ----
    c.growth = U.clamp(c.growth + (g - c.growth) * 0.2, -12, 10);
    c.growth += rng.gauss() * 0.35 * difMul;
    c.growth = U.clamp(c.growth, -14, 12);

    // ---- 2b. tetto di convergenza: il vantaggio di arretratezza svanisce man mano che si sale ----
    const cap = 2.0 + (100 - c.dev) * 0.075;
    if (c.growth > cap) c.growth = cap + (c.growth - cap) * 0.25;

    // ---- 3. settori (ogni settore cresce con il proprio motore) ----
    const baseG = c.growth;
    const techG = (c.spending.ricerca - 1.5) * 0.3 + 0.15 + (c.spending.istruzione - 4.2) * 0.1;
    const tourG = (tourAppeal - 50) * 0.09 + (c.spending.cultura - 0.5) * 0.4;
    const energyG = 0.1 + ((c.flags.greenPolicy || 0) > 0 ? 0.4 : 0);
    const defG = (c.spending.difesa - 2) * 0.4 + (c.army.war ? 2.0 : 0);
    const constrG = (c.spending.infra - 3) * 0.4 + 0.1;
    const renG = (c.flags.greenPolicy || 0) > 0 ? 0.6 : 0.2;
    let gdp = 0;
    for (let i = 0; i < c.sectorOut.length; i++) {
      const name = AP.data.sectors[i];
      let sg = baseG;
      if (name === 'ict' || name === 'elettronica' || name === 'farma' || name === 'macchinari') sg += techG;
      if (name === 'turismo' || name === 'trasporti') sg += tourG;
      if (name === 'energia' || name === 'rinnovabili') sg += energyG + (name === 'rinnovabili' ? renG : 0);
      if (name === 'difesa') sg += defG;
      if (name === 'edilizia' || name === 'metalli' || name === 'acqua') sg += constrG;
      if (name === 'petrolio' || name === 'gas' || name === 'carbone') sg += oilFactor * 5;
      if (name === 'raffinazione' || name === 'chimica') sg -= (oilFactor * 2 + gasFactor * 1.5);
      if (name === 'agricoltura' || name === 'allevamento') sg += (rng.next() - 0.5) * 1.0;
      if (name === 'auto') sg += 0.05 - (oilFactor > 0.3 ? 0.4 : 0);
      if (name === 'finanza') sg += (c.interestRate - 4) * 0.02;
      c.sectorOut[i] = Math.max(0.00005, c.sectorOut[i] * (1 + (sg / 100) * yearFrac));
      gdp += c.sectorOut[i];
    }
    if (c.army.war) c.sectorOut[22] = Math.max(0.00005, c.sectorOut[22] * (1 + 0.01));
    c.gdp = gdp;
    c.gdpPC = c.gdp / c.pop;
    const tot = c.sectorOut.reduce(function (a, b) { return a + b; }, 0);
    c.sectorShare = c.sectorOut.map(function (v) { return v / tot; });

    // ---- 4. inflazione ----
    let infl = 2.0 + (c.taxes.accise - 12) * 0.03 + oilFactor * 2 + (Math.max(0, c.deficitPct || 0) - 3) * 0.03;
    infl += (c.unemployment < 4 ? (4 - c.unemployment) * 0.2 : 0);
    infl -= (c.growth - 2) * 0.05;
    infl += (c.mods.some(function (md) { return md.inflation; }) ? 0.4 : 0);
    c.inflation = U.clamp(c.inflation + (infl - c.inflation) * 0.15 + rng.gauss() * 0.06, -3, 120);

    // ---- 5. disoccupazione (Okun semplificato) ----
    let uStar = 3 + (100 - c.dev) * 0.09;
    if (c.spending.welfare > 10) uStar += 0.6;
    if (hasFlag(c, 'laborFlex')) uStar -= 1.2;
    if (hasFlag(c, 'workWeek')) uStar += 0.5;
    c.naturalUnemp = U.clamp(uStar, 2, 30);
    let du = -0.06 * (c.growth - c.potentialGrowth);
    du += (c.naturalUnemp - c.unemployment) * 0.08;
    c.unemployment = U.clamp(c.unemployment + du + rng.gauss() * 0.05, 1.5, 50);
    c.youthUnemp = U.clamp(c.unemployment * 2.1, 2, 70);

    // ---- 6. conti pubblici ----
    c.interestRate = U.clamp(2.2 + Math.max(0, c.debtPct - 60) * 0.035 + (c.inflation - 2) * 0.25 + (c.ind < 50 ? 2 : 0) + (c.army.war ? 1.5 : 0), 0.5, 40);
    c.revenue = computeRevenue(c);
    c.interest = c.debt * c.interestRate / 100;
    c.spend = computeSpend(c);
    c.deficit = c.spend - c.revenue; // positivo = disavanzo
    // accesso al credito: i paesi emergenti con debito alto non possono finanziarsi all'infinito
    const mktAccess = U.clamp(1 - Math.max(0, (c.debtPct - 70) / 110), 0.1, 1);
    c.debt = Math.max(0, c.debt + c.deficit * yearFrac * mktAccess);
    if (mktAccess < 0.9) { c.approval -= (1 - mktAccess) * 1.2; c.stability -= (1 - mktAccess) * 1.5; }
    c.debtPct = c.debt / c.gdp * 100;
    c.deficitPct = c.deficit / c.gdp * 100;

    // ---- 7. popolarità ----
    let target = 46 + (c.growth - 2) * 2.5 - (c.inflation - 2) * 1.6 - (c.unemployment - 6) * 1.2
      + (c.dev - 50) * 0.06 + (c.freedom - 60) * 0.06;
    const tBase = c.taxBase || {};
    AP.data.config.TAXES.forEach(function (t) {
      const d = c.taxes[t.id] - (tBase[t.id] !== undefined ? tBase[t.id] : t.def);
      target -= d * (t.id === 'patrimonio' ? 2.0 : 0.35);
    });
    const sBase = c.spendBase0 || {};
    target += (c.spending.sanita - (sBase.sanita !== undefined ? sBase.sanita : 6.5)) * 0.6
      + (c.spending.istruzione - (sBase.istruzione !== undefined ? sBase.istruzione : 4.2)) * 0.5
      + (c.spending.welfare - (sBase.welfare !== undefined ? sBase.welfare : 12)) * 0.5;
    c.mods.forEach(function (md) { if (md.approval) target += md.approval * 10; else target += (md.approvalAdd || 0) / 12; });
    if (c.army.war) target -= 6;
    target = U.clamp(target, 5, 92);
    c.approval = U.clamp(c.approval + (target - c.approval) * 0.14 + rng.gauss() * 0.35, 3, 95);

    // ---- 8. stabilità ----
    let stabT = 55 + (c.approval - 50) * 0.5 - (c.unemployment - 6) * 1.0 + (c.spending.sicurezz - 1) * 4 + (c.freedom - 60) * 0.1;
    stabT -= c.army.war ? 12 : 0;
    if (c.debt > c.gdp * 1.6) stabT -= 8;
    if (c.inflation > 8) stabT -= (c.inflation - 8) * 1.0;
    c.mods.forEach(function (md) { if (md.stabilityAdd) stabT += md.stabilityAdd; });
    c.stability = U.clamp(c.stability + (stabT - c.stability) * 0.12 + rng.gauss() * 0.4, 2, 98);

    // ---- 9. sviluppo / libertà / disuguaglianza ----
    { const sb = c.spendBase0 || {};
      const dDev = ((c.spending.istruzione - (sb.istruzione || 4.2)) * 0.004
        + (c.spending.sanita - (sb.sanita || 6.5)) * 0.003
        + (c.spending.ricerca - (sb.ricerca || 1.5)) * 0.003
        + (c.growth - 2) * 0.012) * yearFrac * 10;
      c.dev = U.clamp(c.dev + dDev, 5, 99); }
    c.freedom = U.clamp(c.freedom + (hasFlag(c, 'surveillance') ? -0.15 : 0) + (hasFlag(c, 'freeSpeech') ? 0.1 : 0), 2, 99);
    c.gini = U.clamp(48 - (c.dev - 50) * 0.12 - (c.spending.welfare - 12) * 0.6 + (c.taxes.patrimonio > 1 ? -1.5 : 0) + (c.taxes.irpef < 20 ? 3 : 0), 22, 65);
    c.poverty = U.clamp(24 - (c.dev - 50) * 0.15 - (c.spending.welfare - 12) * 1.1 - (c.unemployment - 6) * 0.5 + (c.inflation - 2) * 0.4, 1, 60);

    // ---- 10. energia e ambiente ----
    let ren = c.energy.mix.ren;
    ren = U.clamp(ren + ((c.spending.ambiente - 0.8) * 0.35 + ((c.flags.greenPolicy || 0) > 0 ? 0.5 : 0.1)) * yearFrac * 6, 1, 90);
    const shareDiv = 100 - ren;
    const curSum = c.energy.mix.oil + c.energy.mix.gas + c.energy.mix.coal + c.energy.mix.nucl;
    if (curSum > 0) {
      c.energy.mix.oil = c.energy.mix.oil / curSum * shareDiv;
      c.energy.mix.gas = c.energy.mix.gas / curSum * shareDiv;
      c.energy.mix.coal = c.energy.mix.coal / curSum * shareDiv;
      c.energy.mix.nucl = c.energy.mix.nucl / curSum * shareDiv;
    }
    c.energy.mix.ren = ren;
    c.carbon = U.clamp(7.5 - (c.dev - 50) * 0.04 - ren * 0.055 - ((c.flags.greenPolicy || 0) > 0 ? 0.8 : 0) + (c.growth > 4 ? 0.2 : 0), 0.5, 20);
    c.renewableShare = ren;

    // ---- 11. turismo ----
    let appeal = 42 + (c.dev - 50) * 0.15 + (c.spending.cultura - 0.5) * 4 + (c.spending.infra - 3) * 1.5
      + (c.stability - 55) * 0.25 + (c.freedom - 60) * 0.12 - (c.inflation - 2) * 0.3 - (c.army.war ? 25 : 0) - (c.unemployment > 12 ? 5 : 0);
    c.mods.forEach(function (md) { if (md.tourism) appeal += md.tourism; });
    c._appeal = U.clamp(appeal, 5, 100);
    c.tourism.appeal = c._appeal;
    const baseArr = c.pop * (0.25 + c._appeal / 100 * 0.9 + c.tour / 100);
    if (!c.tourism._init) { c.tourism.arrivals = baseArr; c.tourism.revenue = baseArr * (0.75 + c._appeal / 100 * 0.9); c.tourism._init = true; }
    c.tourism.arrivals = Math.max(0.1, c.tourism.arrivals + (baseArr - c.tourism.arrivals) * 0.1);
    c.tourism.revenue = c.tourism.arrivals * (0.75 + c._appeal / 100 * 0.9); // Mld$

    // ---- 12. forze armate ----
    c.army.spendPct = c.spending.difesa;
    c.army.readiness = U.clamp(c.army.readiness + ((40 + c.spending.difesa * 12 + (hasFlag(c, 'rearm') ? 20 : 0) + (orgEff.readiness || 0)) - c.army.readiness) * 0.1, 10, 100);
    c.army.tech = U.clamp(c.army.tech + (c.spending.ricerca - 1.5) * 0.01 + (c.dev > 70 ? 0.02 : 0), 10, 100);

    // ---- 13. storico ----
    pushHist(c);
  }

  function hasFlag(c, f) { for (let i = 0; i < c.mods.length; i++) if (c.mods[i].flag === f || c.mods[i][f]) return true; return false; }

  function energyImportShare(c) {
    const p = c.energy.prod;
    const prodTotal = (p.oil || 0) + (p.gas || 0) + (p.coal || 0) * 0.5 + (p.nu || 0) * 0.3;
    const mix = c.energy.mix;
    const need = (mix.oil + mix.gas + mix.coal) / 100 * 2.5; // scala arbitraria
    const imp = U.clamp(1 - prodTotal / Math.max(0.5, need), 0, 1);
    return imp;
  }

  function pushHist(c) {
    c.gdpHistory.push(+U.round(c.gdp, 3));
    if (c.gdpHistory.length > 120) c.gdpHistory.shift();
    c.approvalHistory.push(+U.round(c.approval, 1));
    if (c.approvalHistory.length > 120) c.approvalHistory.shift();
    c.stabilityHistory.push(+U.round(c.stability, 1));
    if (c.stabilityHistory.length > 120) c.stabilityHistory.shift();
    // memoria dei valori del mese precedente (per le variazioni)
    c.prev = c.prev || {};
    c.prev2 = c.prev;
    c.prev = { gdp: c.gdp, approval: c.approval, inflation: c.inflation, unemployment: c.unemployment, debtPct: c.debtPct, stability: c.stability, dev: c.dev };
  }

  function computeWorld(state) {
    let g = 0, p = 0;
    Object.keys(state.countries).forEach(function (id) { g += state.countries[id].gdp; p += state.countries[id].pop; });
    Object.keys(state.aiCountries).forEach(function (id) { g += state.aiCountries[id].gdp; p += state.aiCountries[id].pop; });
    state.worldGdp = g; state.worldPop = p;
  }

  // ============================================================
  //  POLITICA, ELEZIONI, DIPLOMAZIA
  // ============================================================
  function monthlyPolitics(state) {
    const ids = Object.keys(state.countries);
    for (const id of ids) {
      const c = state.countries[id];
      const rng = new U.Rng(U.hashStr('pol:' + state.seed + ':' + id + ':' + Math.floor(state.day / 30.44)));
      // supporti dei partiti: si spostano verso il partito di governo in base alla popolarità
      const inc = c.parties[c.incumbentParty];
      const targetInc = U.clamp(c.approval * 0.9 - 6, 5, 80);
      inc.support += (targetInc - inc.support) * 0.12 + rng.gauss() * 0.4;
      // gli altri si aggiustano proporzionalmente
      let others = 0;
      for (let i = 0; i < c.parties.length; i++) if (i !== c.incumbentParty) others += c.parties[i].support;
      const want = Math.max(4, 100 - inc.support);
      if (others > 0) for (let i = 0; i < c.parties.length; i++) if (i !== c.incumbentParty) c.parties[i].support *= want / others;
      c.parties.forEach(function (p) { p.support = Math.max(0.5, p.support); });
      const tot = c.parties.reduce(function (a, p) { return a + p.support; }, 0);
      c.parties.forEach(function (p) { p.support = p.support / tot * 100; });
      // elezioni?
      if (state.date.y > c.electionDate.y || (state.date.y === c.electionDate.y && state.date.m > c.electionDate.m) || (state.date.y === c.electionDate.y && state.date.m === c.electionDate.m && state.date.d >= c.electionDate.d && (c.lastElectionDay !== state.day))) {
        runElection(state, c, rng);
      }
      // colpo di stato se la stabilità crolla
      if (c.stability < 14 && c.army.size > 1) {
        const pCoup = 0.04 + (14 - c.stability) * 0.006;
        if (rng.chance(pCoup)) coupDEtat(state, c, rng);
      }
      // rischio scandalo
      if (c.suspicion > 0) c.suspicion = Math.max(0, c.suspicion - 1);
    }
    // relazioni: deriva verso la neutralità e verso gli alleati
    const rids = Object.keys(state.countries);
    for (let i = 0; i < rids.length; i++) {
      for (let j = i + 1; j < rids.length; j++) {
        const a = rids[i], b = rids[j];
        const k = relKey(a, b);
        let r = state.relations[k] || 0;
        r += (r > 0 ? -0.15 : 0.1);
        state.relations[k] = U.clamp(r, -100, 100);
      }
    }
    // paesi IA: crescita relazioni/flags
    Object.keys(state.aiCountries).forEach(function (aid) {
      const ai = state.aiCountries[aid];
      rids.forEach(function (cid) {
        let r = ai.relations[cid] || 0;
        r += (r > 0 ? -0.1 : 0.05);
        ai.relations[cid] = U.clamp(r, -100, 100);
      });
      if (ai.warWith && ai.gdp < 0.005) ai.warWith = null;
    });
  }

  function runElection(state, c, rng) {
    c.lastElectionDay = state.day;
    // percentuali con rumore
    const votes = c.parties.map(function (p) {
      return Math.max(0.2, p.support + (rng.next() - 0.5) * 5 + (p.support > 30 ? (c.approval - 45) * 0.3 : 0));
    });
    const tot = votes.reduce(function (a, b) { return a + b; }, 0);
    const pctVotes = votes.map(function (v) { return v / tot * 100; });
    let winner = 0;
    for (let i = 1; i < pctVotes.length; i++) if (pctVotes[i] > pctVotes[winner]) winner = i;
    // soglia di sbarramento 4%
    const results = pctVotes.map(function (v, i) { return { party: c.parties[i].name, short: c.parties[i].short, pct: +U.round(v, 1), seats: v < 4 ? 0 : Math.round(v * 4) }; });
    const prevIncumbent = c.incumbentParty;
    const playerHere = !!(state.player && state.player.role === 'capo' && state.player.countryId === c.id);
    const playerParty = playerHere && state.player.inPower ? prevIncumbent : (playerHere ? state.player.partyIdx : -1);
    // il leader del paese resta il giocatore solo se il suo partito vince
    const changed = winner !== prevIncumbent;
    const playerWins = playerHere && !state.player.inPower && winner === playerParty;
    // nuovo parlamento: seggi normalizzati sui partiti sopra soglia
    const sumSeats = results.reduce(function (a, r) { return a + r.seats; }, 0) || 1;
    results.forEach(function (r) { r.seats = Math.round(r.seats / sumSeats * 100); });
    c.parties.forEach(function (p, i) { p.support = pctVotes[i]; });
    c.incumbentParty = winner;
    c.leaderParty = winner;
    const newLeaderName = randomName(rng);
    if (playerHere) {
      if (state.player.inPower) {
        if (changed) {
          // il giocatore perde il potere → opposizione
          state.player.inPower = false;
          state.player.partyIdx = prevIncumbent;
          pushNews(state, 'politica', 'Elezioni in ' + c.name + ': sconfitta!', 'Il suo partito (' + c.parties[prevIncumbent].name + ') perde le elezioni. ' + c.parties[winner].name + ' forma il nuovo governo guidato da ' + newLeaderName + '. Lei è ora leader dell\'opposizione.', c.id, 'bad');
          logEvent(state, 'elezione', 'Elezioni in ' + c.name + ': ' + c.parties[winner].name + ' vince con ' + U.nfmt(pctVotes[winner], 1) + '%.');
        } else {
          pushNews(state, 'politica', 'Elezioni in ' + c.name + ': rieletto!', 'Il suo partito vince le elezioni con il ' + U.nfmt(pctVotes[winner], 1) + '%. Nuovo mandato.', c.id, 'good');
          logEvent(state, 'elezione', 'Elezioni in ' + c.name + ': vince il partito del governo.');
        }
      } else if (playerWins) {
        // il giocatore, candidato dell'opposizione, vince: torna al potere
        state.player.inPower = true;
        state.player.partyIdx = winner;
        pushNews(state, 'politica', 'Elezioni in ' + c.name + ': ritorno al potere!', 'Il suo partito (' + c.parties[winner].name + ') vince con il ' + U.nfmt(pctVotes[winner], 1) + '%. Lei è di nuovo Capo di Stato.', c.id, 'good');
        logEvent(state, 'elezione', 'Elezioni in ' + c.name + ': ' + c.parties[winner].name + ' vince e lei torna al governo.');
      } else {
        pushNews(state, 'politica', 'Elezioni in ' + c.name, c.parties[winner].name + ' vince con il ' + U.nfmt(pctVotes[winner], 1) + '%. Il suo partito resta all\'opposizione.', c.id, 'bad');
        logEvent(state, 'elezione', 'Elezioni in ' + c.name + ': ' + c.parties[winner].name + ' vince con il ' + U.nfmt(pctVotes[winner], 1) + '%.');
      }
    } else {
      pushNews(state, 'politica', 'Elezioni in ' + c.name, c.parties[winner].name + ' vince con il ' + U.nfmt(pctVotes[winner], 1) + '%. ' + (changed ? 'Cambio di governo.' : 'Confermato il governo uscente.'), c.id, changed ? 'info' : 'good');
      logEvent(state, 'elezione', 'Elezioni in ' + c.name + ': vince ' + c.parties[winner].name + ' (' + U.nfmt(pctVotes[winner], 1) + '%).');
    }
    if (!playerHere || !state.player.inPower) c.leader.name = newLeaderName;
    // nuovo mandato
    c.electionDate = { y: state.date.y + c.termYears, m: state.date.m, d: state.date.d };
    // risultato dettagliato
    state.elections.unshift({ date: Object.assign({}, state.date), countryId: c.id, country: c.name, results: results, winner: winner });
    if (state.elections.length > 20) state.elections.pop();
  }

  function coupDEtat(state, c, rng) {
    const prev = c.incumbentParty;
    c.stability = 55;
    c.freedom = Math.max(5, c.freedom - 25);
    c.approval = 42;
    c.incumbentParty = (c.incumbentParty + 1 + Math.floor(rng.next() * 3)) % c.parties.length;
    c.parties.forEach(function (p, i) { if (i === c.incumbentParty) p.support = 45; });
    const tot = c.parties.reduce(function (a, p) { return a + p.support; }, 0);
    c.parties.forEach(function (p) { p.support = p.support / tot * 100; });
    c.leader.name = randomName(rng);
    pushNews(state, 'politica', 'Colpo di Stato in ' + c.name, 'I militari rovesciano il governo. Il paese è sotto controllo delle forze armate.', c.id, 'bad');
    logEvent(state, 'colpo', 'Colpo di Stato in ' + c.name + '.');
    if (state.player && state.player.role === 'capo' && state.player.countryId === c.id && state.player.inPower) {
      state.player.inPower = false;
      state.player.partyIdx = prev;
      pushNews(state, 'politica', 'Lei è stato deposto', 'Un colpo di Stato la rimuove dal potere. Ora è un privato cittadino: può cercare di tornare al potere o dedicarsi ai suoi affari.', c.id, 'bad');
    }
  }

  // ============================================================
  //  TICK GIORNALIERO
  // ============================================================
  function tick(state) {
    state.day += 1;
    state.date = U.addDays(state.date, 1);
    // modificatori temporanei scaduti
    Object.keys(state.countries).forEach(function (id) {
      const c = state.countries[id];
      if (c.mods.length) {
        c.mods = c.mods.filter(function (md) { return md.until === undefined || md.until > state.day || md.persist; });
      }
      // guerra
      if (c.army.war) warDay(state, c);
    });
    // conflitti tattici (giornalieri)
    if (AP.war) AP.war.warDay(state);
    // eventi giornalieri
    if (AP.events) AP.events.daily(state);
    // mensile?
    if (state.date.d === 1) {
      monthlyEconomy(state);
      monthlyPolitics(state);
      monthlyCompanies(state);
      monthlyWar(state);
      monthlyPlayer(state);
      if (AP.ai) AP.ai.monthly(state);
      if (AP.events) AP.events.monthly(state);
      state.news = state.news.slice(0, 90);
      state.log = state.log.slice(0, 200);
    }
  }

  // ============================================================
  //  GUERRA (semplificata, mensile)
  // ============================================================
  function warDay(state, c) {
    // nessuna operazione giornaliera: gestita in monthlyWar
  }
  function monthlyWar(state) {
    const ids = Object.keys(state.countries);
    for (const id of ids) {
      const c = state.countries[id];
      if (!c.army.war) continue;
      const t = c.army.war;
      const enemy = t.enemyId && state.countries[t.enemyId] ? state.countries[t.enemyId] : null;
      // evita di processare due volte la stessa guerra quando entrambi i paesi sono giocabili
      if (enemy && id > enemy.id) continue;
      const rng = new U.Rng(U.hashStr('war:' + state.seed + ':' + id + ':' + state.day));
      const power = function (x) {
        return x.army.size * 1.0 + x.spending.difesa * 0.04 + x.army.tech * 0.02 + x.army.readiness * 0.01 + (x.army.nuclear ? 2 : 0) + rng.next() * 0.2;
      };
      const pC = power(c);
      const pE = enemy ? power(enemy) : 0.4;
      const delta = (pC - pE) * 3;
      t.score += delta;
      c.army.warScore = t.score;
      c.gdp *= 0.997;
      c.approval -= 0.5;
      c.army.casualties += Math.round(Math.abs(rng.gauss()) * 400 + 100);
      if (enemy) {
        enemy.gdp *= 0.997;
        enemy.approval -= 0.5;
        if (!enemy.army.war) enemy.army.war = { enemyId: id, enemy: c.name, startedDay: t.startedDay, score: -t.score };
        else enemy.army.war.score = -t.score;
        enemy.army.casualties += Math.round(Math.abs(rng.gauss()) * 400 + 100);
      }
      // esito (per il punto di vista di c)
      // se c'è un conflitto tattico attivo, l'esito è deciso da quello: qui si applicano solo logistica/costi
      const hasTattico = !!(state.wars && Object.keys(state.wars).some(function (k) { const w = state.wars[k]; if (w.ended) return false; const other = w.a === id ? w.b : (w.b === id ? w.a : null); return other !== null && enemy && w.b === enemy.id && w.a === id || other !== null && w.b === id && w.a === (enemy ? enemy.id : id) || (other !== null && (other === (t.enemyId || '') )); }));
      if (hasTattico) { c.gdp *= 0.999; continue; }
      if (t.score >= 30) { endWar(state, c, enemy, 'vittoria', rng); continue; }
      if (t.score <= -30 || c.army.readiness < 15) { endWar(state, c, enemy, 'sconfitta', rng); continue; }
      if (state.day - t.startedDay > 365 * 3) { endWar(state, c, enemy, 'stanchezza', rng); continue; }
    }
  }

  function endWar(state, c, enemy, outcome, rng) {
    const t = c.army.war;
    c.army.war = null; c.army.warScore = 0;
    if (enemy) { enemy.army.war = null; enemy.army.warScore = 0; }
    const isPlayer = state.player && state.player.role === 'capo' && state.player.countryId === c.id;
    let txt = '';
    if (outcome === 'vittoria') {
      c.approval = U.clamp(c.approval + 8, 3, 95); c.stability = U.clamp(c.stability + 5, 2, 98);
      c.army.readiness = U.clamp(c.army.readiness + 5, 10, 100);
      c.flags.prestige = (c.flags.prestige || 0) + 5;
      txt = 'Vittoria: ' + c.name + ' esce vincitrice dal conflitto.';
      if (enemy) { enemy.approval = U.clamp(enemy.approval - 12, 3, 95); enemy.stability = U.clamp(enemy.stability - 10, 2, 98); }
    } else if (outcome === 'sconfitta') {
      c.approval = U.clamp(c.approval - 12, 3, 95); c.stability = U.clamp(c.stability - 12, 2, 98);
      c.flags.prestige = (c.flags.prestige || 0) - 6;
      txt = 'Sconfitta: ' + c.name + ' è costretta a ritirarsi dal conflitto.';
      if (enemy) { enemy.approval = U.clamp(enemy.approval + 6, 3, 95); }
    } else {
      txt = 'Il conflitto si conclude per stanchezza: tregua senza vincitori.';
      c.approval = U.clamp(c.approval - 3, 3, 95); c.stability = U.clamp(c.stability - 3, 2, 98);
      if (enemy) enemy.approval = U.clamp(enemy.approval - 3, 3, 95);
    }
    c.flags.war = false;
    if (enemy) enemy.flags.war = false;
    // chiudi l'eventuale conflitto tattico collegato (senza ricorsione)
    if (state.wars) {
      Object.keys(state.wars).forEach(function (k) {
        const w = state.wars[k];
        if (w.ended) return;
        if ((w.a === c.id && w.b === (enemy ? enemy.id : '')) || (w.b === c.id && w.a === (enemy ? enemy.id : ''))) {
          w.ended = true; w.winner = outcome === 'vittoria' ? (w.a === c.id ? 'a' : 'b') : (outcome === 'sconfitta' ? (w.a === c.id ? 'b' : 'a') : 'tregua');
          w.result = outcome === 'vittoria' ? c.name + ' vince' : outcome === 'sconfitta' ? (enemy ? enemy.name + ' vince' : 'sconfitta') : 'tregua';
        }
      });
      // occupazione e riparazioni
      const win = outcome === 'vittoria' ? c : (outcome === 'sconfitta' ? enemy : null);
      const lose = outcome === 'vittoria' ? enemy : (outcome === 'sconfitta' ? c : null);
      if (win && lose) {
        win.gdp *= 1.008; win.flags.prestige = (win.flags.prestige || 0) + 3;
        lose.gdp *= 0.992; lose.stability = U.clamp(lose.stability - 6, 2, 98);
        pushNews(state, 'guerra', 'Dopo la guerra: riparazioni', win.name + ' impone riparazioni a ' + lose.name + '. Il paese vinto paga un prezzo economico.', lose.id, 'bad');
      }
    }
    pushNews(state, 'guerra', 'Fine della guerra: ' + outcome, txt, c.id, outcome === 'vittoria' ? 'good' : 'bad');
    logEvent(state, 'guerra', 'Guerra ' + c.name + (enemy ? ' vs ' + enemy.name : '') + ': ' + outcome + '.');
    if (isPlayer) state.player.lastWar = { outcome: outcome, enemy: enemy ? enemy.name : t.enemy };

    // dopo la guerra: per i paesi giocabili piccoli, alleggerisce il fardello (ricostruzione)
    // nessun ritiro automatico di "freno": il morale e l'economia pagano già il costo.
  }

  // ============================================================
  //  AZIENDE (mensile)
  // ============================================================
  function monthlyCompanies(state) {
    const ids = Object.keys(state.companies);
    for (const id of ids) {
      const co = state.companies[id];
      const c = state.countries[co.countryId];
      if (!c) continue;
      const rng = new U.Rng(U.hashStr('co:' + state.seed + ':' + id + ':' + state.day));
      const sectorOut = c.sectorOut[co.sectorIdx] || 0.001;
      // fatturato ANNUO obiettivo = quota del settore × aggiustamento di prezzo
      const priceMult = 1 + co.priceLevel * 0.12;
      const targetRev = Math.max(0.0005, sectorOut * co.share * priceMult);
      if (!isFinite(co.revenue) || co.revenue <= 0) co.revenue = targetRev;
      co.revenue = co.revenue * 0.85 + targetRev * 0.15;
      // costi annui
      const wage = c.unemployment < 5 ? 1.04 : 1.0;
      const baseCost = co.revenue * (0.80 - (co.tech - 50) * 0.0012) * wage;
      co.rdSpend = co.revenue * co.rd / 100;
      co.mktSpend = co.revenue * co.marketing / 100;
      co.interest = co.debt * (c.interestRate + 1.5) / 100;
      co.costs = baseCost + co.rdSpend + co.mktSpend + co.interest;
      co.profit = co.revenue - co.costs;
      co.margin = co.profit / co.revenue;
      const corpTax = c.taxes ? (c.taxes.corp || 20) / 100 : 0.2;
      co.cash += (co.profit > 0 ? co.profit * (1 - corpTax) * 0.55 : co.profit) / 12;
      // quota: competitività (prezzo, tech, brand, R&D, marketing)
      let comp = -co.priceLevel * 0.008 + (co.tech - 50) * 0.0012 + (co.brand - 50) * 0.0006 + (co.rd - 2.5) * 0.006 + (co.marketing - 2) * 0.007 + (rng.next() - 0.5) * 0.003;
      co.share = U.clamp(co.share * (1 + comp / 12), 0.005, 0.60);
      co.tech = U.clamp(co.tech + (co.rd * 0.02 + (rng.next() - 0.5) * 0.15) / 12, 5, 100);
      co.brand = U.clamp(co.brand + (co.marketing * 0.05 - 0.04) / 12, 5, 100);
      // rischio bancarotta
      if (co.cash < 0 && co.debt > co.revenue * 3) {
        co.risk++;
        if (co.risk > 4) { bankrupt(state, co, rng); continue; }
      } else co.risk = 0;
      // quotazione
      if (co.listed) {
        const book = Math.max(0.05, co.revenue * (co.margin > 0 ? 1.4 : 0.7) + co.cash);
        co.stockPrice = co.stockPrice * 0.85 + book * 0.15;
      }
      co.age += 1;
    }
    // concorrenza: normalizza le quote per gruppo (paese+settore) così che la somma resti ≤ 0,55 del settore
    const groups = {};
    ids.forEach(function (id) {
      const co = state.companies[id];
      if (!co) return;
      const k = co.countryId + '|' + co.sectorIdx;
      (groups[k] = groups[k] || []).push(co);
    });
    Object.keys(groups).forEach(function (k) {
      const g = groups[k];
      let tot = 0;
      for (let i = 0; i < g.length; i++) tot += g[i].share;
      const cap = 0.55;
      if (tot > cap) {
        const f = cap / tot;
        for (let i = 0; i < g.length; i++) g[i].share = Math.max(0.004, g[i].share * f);
      }
    });
  }

  function bankrupt(state, co, rng) {
    const c = state.countries[co.countryId];
    pushNews(state, 'aziende', 'Bancarotta: ' + co.name, 'La società ' + co.name + ' (' + (c ? c.name : '') + ') è stata dichiarata fallita.', co.countryId, 'bad');
    logEvent(state, 'azienda', 'Bancarotta di ' + co.name + '.');
    if (state.player && state.player.companyId === co.id) {
      state.player.companyId = null;
      state.player.bankrupt = true;
      pushNews(state, 'aziende', 'La sua azienda è fallita', 'Lei non è più a capo di ' + co.name + '. Può ricominciare da un\'altra azienda.', co.countryId, 'bad');
    }
    delete state.companies[co.id];
  }

  // ---- reddito del giocatore ----
  function monthlyPlayer(state) {
    const p = state.player;
    if (!p) return;
    if (p.role === 'ceo' && p.companyId && state.companies[p.companyId]) {
      const co = state.companies[p.companyId];
      p.wealth += p.salary / 12;
      // dividendi dal pacchetto azionario
      p.wealth += Math.max(0, co.profit * 1000 * 0.03) / 12 * 0.3;
    } else if (p.role === 'capo') {
      if (p.inPower) p.wealth += p.salary / 12;
      else p.wealth += 0.02; // rendita privata
    }
    // patrimonio: rendimento degli asset
    p.assets.forEach(function (a) { if (a.type === 'bond') p.wealth += a.value * 0.03 / 12; if (a.type === 'stock') { const r = 0.004 + (state.worldGdp > 0 ? 0 : 0); a.value *= (1 + r + (state.oilPrice - 76) * 0.0001); } });
    if (p.foundation) p.foundation.value *= 1.002;
  }

  // ============================================================
  //  NOTIZIE / LOG
  // ============================================================
  function pushNews(state, cat, title, body, countryId, tone) {
    state.news.unshift({ date: Object.assign({}, state.date), cat: cat, title: title, body: body || '', countryId: countryId || null, tone: tone || 'info' });
    if (state.news.length > 120) state.news.length = 120;
  }
  function logEvent(state, type, text) {
    state.log.unshift({ date: Object.assign({}, state.date), type: type, text: text });
    if (state.log.length > 250) state.log.length = 250;
  }

  // esporto
  AP.engineInternal = { warDay: warDay, setRelation: setRelation, addRelation: addRelation, relKey: relKey, runElection: runElection, monthlyWar: monthlyWar, endWar: endWar, pushNews: pushNews, logEvent: logEvent };
  AP.engine = {
    VERSION, newGame, tick, monthlyEconomy, monthlyPolitics, monthlyCompanies, monthlyPlayer, monthlyWar,
    getPlayerCountry, getRelation, setRelation, addRelation, relKey, taxRevenue, taxBase, computeRevenue, computeSpend, taxFactor,
    pushNews, logEvent, runElection, madeElection: runElection, listedCompanies, computeWorld, endWar,
    makeCapo, makeCeo, monthlyEconomyForTest: economyCountry
  };
})(typeof window !== 'undefined' ? window : globalThis);

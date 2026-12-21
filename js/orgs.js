/* ============================================================
   ATLANTE DEL POTERE — js/orgs.js
   Organizzazioni internazionali dinamiche:
   - adesione, uscita, espulsione, sospensione
   - voti pesati (per PIL, per popolazione o uguali)
   - proposte, risoluzioni, sanzioni collettive
   - effetti economici/militari sui membri (mercato unico, difesa comune...)
   - riforme delle organizzazioni
   ============================================================ */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util, E = AP.engine;

  // ------------------------------------------------------------
  //  Helper
  // ------------------------------------------------------------
  function cfgOrg(id) {
    const list = AP.data.config.ORGS || [];
    for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function getOrg(state, id) { return state.orgs && state.orgs[id] ? state.orgs[id] : null; }
  function allOrgIds() { return (AP.data.config.ORGS || []).map(function (o) { return o.id; }); }

  // Ricostruisce i dati di partenza (per save vecchi / altri usi)
  function ensureOrgs(state) {
    if (!state.orgs) state.orgs = {};
    allOrgIds().forEach(function (id) {
      const def = cfgOrg(id);
      if (!state.orgs[id]) {
        state.orgs[id] = {
          id: id, name: def.name, short: def.short || def.name, kind: def.kind, color: def.color || '#5b8def',
          weight: def.weight || 'equal',
          members: def.members === 'all' ? Object.keys(state.countries).concat(Object.keys(state.aiCountries)) : def.members.slice(),
          def: def.members === 'all' ? 'all' : def.members.slice(),
          leader: null, suspended: {}, sanctions: [], founded: 1945,
          proposals: 0, votes: 0, history: []
        };
      } else {
        // completa campi mancanti in salvataggi vecchi
        const o = state.orgs[id];
        if (!o.short) o.short = def.short || def.name;
        if (!o.kind) o.kind = def.kind;
        if (!o.color) o.color = def.color;
        if (!o.weight) o.weight = def.weight || 'equal';
        if (!o.suspended) o.suspended = {};
        if (!o.sanctions) o.sanctions = [];
        if (!o.history) o.history = [];
        if (def.members !== 'all' && !o.def) o.def = def.members.slice();
      }
    });
  }

  function isMember(state, orgId, countryId) {
    const org = getOrg(state, orgId);
    return !!(org && org.members.indexOf(countryId) >= 0);
  }
  function isSuspended(state, orgId, countryId) {
    const org = getOrg(state, orgId);
    return !!(org && org.suspended && org.suspended[countryId] > state.day);
  }
  function activeMember(state, orgId, countryId) { return isMember(state, orgId, countryId) && !isSuspended(state, orgId, countryId); }

  function countryName(state, id) {
    return (state.countries[id] || state.aiCountries[id] || { name: id }).name;
  }
  function countryGdp(state, id) {
    const c = state.countries[id] || state.aiCountries[id];
    return c ? c.gdp : 0;
  }
  function countryPop(state, id) {
    const p = state.countries[id]; if (p) return p.pop;
    const q = state.countries[id] || state.aiCountries[id];
    return q ? q.pop : 1;
  }

  // peso di un membro per i voti
  function voteWeight(state, orgId, countryId) {
    const org = getOrg(state, orgId);
    if (!org) return 0;
    if (org.weight === 'gdp') return Math.max(1, countryGdp(state, countryId));
    if (org.weight === 'pop') return Math.max(1, countryPop(state, countryId));
    return 1;
  }
  function totalWeight(state, orgId) {
    const org = getOrg(state, orgId);
    if (!org) return 1;
    let tot = 0;
    org.members.forEach(function (id) { if (!isSuspended(state, orgId, id)) tot += voteWeight(state, orgId, id); });
    return Math.max(1, tot);
  }

  // ------------------------------------------------------------
  //  Potere dell'organizzazione
  // ------------------------------------------------------------
  function orgPower(state, orgId) {
    const org = getOrg(state, orgId);
    if (!org) return 0;
    let p = 0, n = 0;
    org.members.forEach(function (id) {
      if (isSuspended(state, orgId, id)) return;
      const c = state.countries[id] || state.aiCountries[id];
      if (!c) return;
      let v = Math.log10(10 + c.gdp) * (c.army && c.army.size ? (1 + c.army.size * 0.1) : 1);
      if (state.countries[id]) v *= 1 + (state.countries[id].flags.prestige || 0) * 0.002;
      p += v; n++;
    });
    return n ? p : 0;
  }
  function orgRanking(state) {
    return allOrgIds().map(function (id) { return { id: id, power: orgPower(state, id) }; })
      .sort(function (a, b) { return b.power - a.power; });
  }

  // ------------------------------------------------------------
  //  Effetti economici/militari delle organizzazioni
  //  (chiamati da engine durante il calcolo mensile)
  // ------------------------------------------------------------
  // bonus/malus per il paese: growth (% annua), trade, defense, deterrenza
  function memberEffects(state, c) {
    const eff = { growth: 0, defense: 0, deterrence: 0, readiness: 0, aid: 0, isolation: 0, trade: 0 };
    if (!state.orgs) return eff;
    Object.keys(state.orgs).forEach(function (id) {
      const org = state.orgs[id];
      const def = cfgOrg(id) || {};
      const inMember = org.members.indexOf(c.id) >= 0;
      const susp = org.suspended && org.suspended[c.id] > state.day;
      if (!inMember) return;
      if (susp) { eff.isolation += 1; return; }
      const r = def.rules || {};
      if (r.growth) eff.growth += r.growth;
      if (r.trade) eff.trade += r.trade;
      if (r.defense) eff.defense += r.defense;
      if (r.deterrence) eff.deterrence += r.deterrence;
      if (r.readiness) eff.readiness += r.readiness;
      if (r.aid) eff.aid += r.aid;
    });
    // sanzioni collettive attive contro il paese
    Object.keys(state.orgs).forEach(function (id) {
      const org = state.orgs[id];
      (org.sanctions || []).forEach(function (s) {
        if (s.target === c.id && s.until > state.day) { eff.isolation += 1; eff.trade -= 0.25; eff.growth -= 0.8; }
      });
    });
    return eff;
  }

  // effetto sul prezzo del petrolio (OPEC+ influenza)
  function oilPriceEffect(state) {
    const op = state.orgs && state.orgs.opec;
    if (!op) return 0;
    let w = 0;
    op.members.forEach(function (id) { if (!isSuspended(state, 'opec', id)) w += countryGdp(state, id); });
    const target = 0.12 * Math.min(1, w / Math.max(1, 6000)); // proporzionale al peso del cartello
    return target;
  }

  // ------------------------------------------------------------
  //  Adesione / uscita / espulsione / sospensione
  // ------------------------------------------------------------
  function joinCost(state, c, orgId) {
    const def = cfgOrg(orgId);
    if (!def) return 0.5;
    const k = def.kind === 'militare' ? 0.012 : def.kind === 'economica' ? 0.008 : 0.004;
    return Math.max(0.2, c.gdp * k); // mld $
  }

  function joinOrg(state, countryId, orgId) {
    const org = getOrg(state, orgId), def = cfgOrg(orgId);
    const c = state.countries[countryId];
    if (!org || !def || !c) return 'Dati non validi.';
    if (org.members.indexOf(countryId) >= 0) return 'Sei già membro di ' + org.name + '.';
    const cap = def.maxMembers || 0;
    if (cap && org.members.length >= cap) return org.name + ' è al completo (' + cap + ' membri).';
    // rivalità: non puoi stare in due blocchi rivali. Per entrarne in uno devi uscire dall'altro
    // (l'uscita è automatica e costa relazioni con gli ex alleati).
    if (def.rivalOf) {
      const riv = cfgOrg(def.rivalOf);
      if (riv) {
        const other = state.orgs[def.rivalOf];
        if (other && other.members.indexOf(countryId) >= 0 && !(other.suspended && other.suspended[countryId] > state.day)) {
          leaveOrg(state, countryId, def.rivalOf);
        }
      }
    }
    // condizione: relazioni medie con i membri
    const members = org.members.filter(function (id) { return id !== countryId && (state.countries[id] || state.aiCountries[id]); });
    let sum = 0;
    members.forEach(function (id) { sum += E.getRelation(state, countryId, id); });
    const avg = members.length ? sum / members.length : 0;
    const need = def.kind === 'militare' ? 20 : def.kind === 'economica' ? 15 : 10;
    if (avg < need) return 'Relazioni troppo tese con i membri (' + avg.toFixed(0) + '): serve almeno ' + need + '.';
    const cost = joinCost(state, c, orgId);
    if (state.player && state.player.role === 'capo' && state.player.countryId === countryId) {
      if (c.debt + cost > c.gdp * 2.5) return 'Debito troppo alto per pagare il costo di adesione (' + U.money(cost) + ').';
    }
    c.debt += cost;
    org.members.push(countryId);
    delete org.suspended[countryId];
    // avvicina agli altri membri
    members.forEach(function (id) { E.addRelation(state, countryId, id, 6); });
    org.history.push({ date: Object.assign({}, state.date), type: 'adesione', text: countryName(state, countryId) + ' aderisce a ' + org.name + '.' });
    E.pushNews(state, 'mondo', countryName(state, countryId) + ' entra in ' + org.name,
      'Adesione ufficiale a ' + org.name + '. Nuovi diritti e doveri per il paese.', countryId, 'good');
    E.logEvent(state, 'organizzazione', countryName(state, countryId) + ' entra in ' + org.name + '.');
    return c.name + ' è membro di ' + org.name + '.';
  }

  function leaveOrg(state, countryId, orgId) {
    const org = getOrg(state, orgId), def = cfgOrg(orgId);
    const c = state.countries[countryId];
    if (!org || !c) return 'Dati non validi.';
    if (org.members.indexOf(countryId) < 0) return 'Non sei membro di ' + org.name + '.';
    org.members = org.members.filter(function (x) { return x !== countryId; });
    delete org.suspended[countryId];
    // conseguenze: relazioni peggiori con gli altri membri
    org.members.forEach(function (id) { E.addRelation(state, countryId, id, -12); });
    if (countryId === 'RU' || countryId === 'US' || countryId === 'CN') {
      // pesa molto sull'immagine
      c.approval = U.clamp(c.approval - 3, 3, 95);
    }
    org.history.push({ date: Object.assign({}, state.date), type: 'uscita', text: countryName(state, countryId) + ' esce da ' + org.name + '.' });
    E.pushNews(state, 'mondo', countryName(state, countryId) + ' lascia ' + org.name,
      'Uscita ufficiale da ' + org.name + '. Relazioni più tese con gli ex alleati.', countryId, 'warn');
    E.logEvent(state, 'organizzazione', countryName(state, countryId) + ' esce da ' + org.name + '.');
    return c.name + ' ha lasciato ' + org.name + '.';
  }

  function expelOrg(state, orgId, targetId) {
    const org = getOrg(state, orgId);
    if (!org) return 'Organizzazione inesistente.';
    if (org.members.indexOf(targetId) < 0) return 'Il paese non è membro.';
    if (targetId === 'US' && (orgId === 'nato' || orgId === 'onu')) return 'Nessuno può espellere gli Stati Uniti da ' + org.name + '.';
    org.members = org.members.filter(function (x) { return x !== targetId; });
    org.members.forEach(function (id) { E.addRelation(state, targetId, id, -10); });
    org.history.push({ date: Object.assign({}, state.date), type: 'espulsione', text: countryName(state, targetId) + ' espulso da ' + org.name + '.' });
    E.pushNews(state, 'mondo', countryName(state, targetId) + ' espulso da ' + org.name,
      'Decisione del consiglio: ' + countryName(state, targetId) + ' non è più membro.', targetId, 'bad');
    E.logEvent(state, 'organizzazione', countryName(state, targetId) + ' espulso da ' + org.name + '.');
    return countryName(state, targetId) + ' è stato espulso da ' + org.name + '.';
  }

  function suspendOrg(state, orgId, targetId, months) {
    const org = getOrg(state, orgId);
    if (!org) return 'Organizzazione inesistente.';
    if (org.members.indexOf(targetId) < 0) return 'Il paese non è membro.';
    org.suspended[targetId] = state.day + Math.round((months || 12) * 30.44);
    org.history.push({ date: Object.assign({}, state.date), type: 'sospensione', text: countryName(state, targetId) + ' sospeso da ' + org.name + ' per ' + (months || 12) + ' mesi.' });
    E.pushNews(state, 'mondo', countryName(state, targetId) + ' sospeso da ' + org.name, 'Sospensione dei diritti di voto e dei benefici per ' + (months || 12) + ' mesi.', targetId, 'bad');
    return countryName(state, targetId) + ' è stato sospeso da ' + org.name + '.';
  }

  // ------------------------------------------------------------
  //  Voti
  // ------------------------------------------------------------
  // conta i voti di chi è favorevole in base a una stima (relazioni, rivalità, interessi)
  function estimateVotes(state, orgId, targetId, favor, weightFn) {
    const org = getOrg(state, orgId);
    if (!org) return { yes: 0, no: 0, abst: 0, total: 1, members: [] };
    const wf = weightFn || function (id) { return voteWeight(state, orgId, id); };
    let yes = 0, no = 0, abst = 0;
    const details = [];
    org.members.forEach(function (id) {
      if (id === targetId) return; // chi propone non vota
      if (isSuspended(state, orgId, id)) return;
      const w = wf(id);
      let p = 0.5;
      const rel = E.getRelation(state, targetId, id);
      if (favor) {
        p = 0.42 + rel / 200;            // più vicini → più favorevoli
        if (org.kind === 'militare') p = 0.4 + rel / 150;
        if (org.kind === 'economica') p = 0.45 + rel / 180;
      } else {
        p = 0.58 - rel / 200;
      }
      p = U.clamp(p, 0.05, 0.95);
      if (p > 0.52) yes += w * (p - 0.5) * 2 + w * 0.5;
      else if (p < 0.42) no += w * (0.5 - p) * 2 + w * 0.5;
      else abst += w;
      details.push({ id: id, name: countryName(state, id), weight: w, p: p });
    });
    const tot = yes + no + abst;
    if (tot <= 0) return { yes: 0, no: 0, abst: 0, total: 1, pct: 50, details: details };
    // normalizza in percentuale dei votanti (esclusi gli astenuti)
    const cast = yes + no;
    return { yes: cast > 0 ? yes / cast * 100 : 50, no: cast > 0 ? no / cast * 100 : 50, abst: abst, total: tot, details: details };
  }

  function proposalThreshold(state, orgId, def) {
    const rules = (cfgOrg(orgId) || {}).rules || {};
    if (orgId === 'onu') return 55;           // risoluzioni ONU
    if (rules.mutualDefense) return 60;      // decisioni militari
    if (def && def.kind === 'economica') return 55;
    return 55;
  }

  // ------------------------------------------------------------
  //  Sanzioni collettive
  // ------------------------------------------------------------
  function sanctionCost(state, c, orgId) {
    return Math.max(0.3, c.gdp * 0.006);
  }

  function orgSanction(state, orgId, actorId, targetId) {
    const org = getOrg(state, orgId), def = cfgOrg(orgId);
    const actor = state.countries[actorId];
    if (!org || !def || !actor) return 'Dati non validi.';
    if (!isMember(state, orgId, actorId)) return 'Devi essere membro di ' + org.name + ' per proporre sanzioni.';
    if (targetId === actorId) return 'Non puoi sanzionare te stesso.';
    const rel = E.getRelation(state, actorId, targetId);
    if (rel > 0) return 'Le relazioni con ' + countryName(state, targetId) + ' sono troppo buone per sanzionarlo.';
    const votes = estimateVotes(state, orgId, actorId, true);
    const need = proposalThreshold(state, orgId, def);
    if (votes.yes < need) {
      org.votes = (org.votes || 0) + 1;
      return 'Proposta bocciata: ' + votes.yes.toFixed(0) + '% a favore, serve il ' + need + '%.';
    }
    const cost = sanctionCost(state, actor, orgId);
    actor.debt += cost;
    org.sanctions.push({ target: targetId, by: actorId, from: state.day, until: state.day + 365 * 3, kind: 'sanzioni' });
    org.votes = (org.votes || 0) + 1;
    org.history.push({ date: Object.assign({}, state.date), type: 'sanzioni', text: org.name + ' sanziona ' + countryName(state, targetId) + '.' });
    E.addRelation(state, actorId, targetId, -12);
    org.members.forEach(function (id) {
      if (id !== targetId && id !== actorId) E.addRelation(state, id, targetId, -4);
      if (id !== actorId) E.addRelation(state, id, actorId, 1);
    });
    E.pushNews(state, 'mondo', org.name + ' sanziona ' + countryName(state, targetId),
      'Sanzioni collettive approvate con il ' + votes.yes.toFixed(0) + '% dei voti. Commercio e crescita sotto pressione.', targetId, 'bad');
    E.logEvent(state, 'organizzazione', 'Sanzioni di ' + org.name + ' contro ' + countryName(state, targetId) + '.');
    return 'Sanzioni approvate: ' + votes.yes.toFixed(0) + '% dei voti a favore.';
  }

  // ------------------------------------------------------------
  //  Voti del paese giocatore su una proposta (per l'IA)
  // ------------------------------------------------------------
  // Azioni automatiche dell'IA sulle organizzazioni (una volta l'anno)
  function aiOrgs(state, rng) {
    ensureOrgs(state);
    // 1. pulizia: membri fantasma, sospensioni scadute
    Object.keys(state.orgs).forEach(function (id) {
      const o = state.orgs[id];
      o.members = o.members.filter(function (m) { return !!(state.countries[m] || state.aiCountries[m]); });
      if (o.suspended) Object.keys(o.suspended).forEach(function (k) { if (o.suspended[k] <= state.day) delete o.suspended[k]; });
      if (o.sanctions) o.sanctions = o.sanctions.filter(function (s) { return s.until > state.day; });
    });
    // 2. espulsioni: un membro con relazioni pessime con gli altri può essere espulso
    Object.keys(state.orgs).forEach(function (id) {
      if (id === 'onu') return;
      const o = state.orgs[id];
      if (o.members.length < 4) return;
      o.members.forEach(function (m) {
        if (!state.aiCountries[m] && state.player && state.player.countryId === m) return; // mai espellere il giocatore senza voto
        const others = o.members.filter(function (x) { return x !== m; });
        let sum = 0; others.forEach(function (x) { sum += E.getRelation(state, m, x); });
        const avg = sum / Math.max(1, others.length);
        if (avg < -55 && rng.chance(0.10)) {
          expelOrg(state, id, m);
        } else if (avg < -35 && rng.chance(0.04)) {
          suspendOrg(state, id, m, 12);
        }
      });
    });
    // 3. adesioni: paesi vicini a un blocco possono chiedere di entrare
    const candidates = Object.keys(state.countries).concat(Object.keys(state.aiCountries));
    Object.keys(state.orgs).forEach(function (id) {
      const def = cfgOrg(id); const o = state.orgs[id];
      if (!def || id === 'onu' || def.kind === 'militare' && id !== 'nato') return;
      if (def.maxMembers && o.members.length >= def.maxMembers) return;
      if (!rng.chance(0.08)) return;
      const outside = candidates.filter(function (x) { return o.members.indexOf(x) < 0 && !state.orgs[id].suspended[x]; });
      if (!outside.length) return;
      const pick = outside[Math.floor(rng.next() * outside.length)];
      if (state.player && state.player.role === 'capo' && state.player.countryId === pick) return; // il giocatore decide da sé
      if (def.rivalOf && state.orgs[def.rivalOf] && state.orgs[def.rivalOf].members.indexOf(pick) >= 0) return; // non rompere alleanze storiche in automatico
      let sum = 0; o.members.forEach(function (m) { sum += E.getRelation(state, pick, m); });
      const avg = sum / Math.max(1, o.members.length);
      if (avg > 25) {
        const defMax = def.maxMembers || 0;
        if (!defMax || o.members.length < defMax) {
          o.members.push(pick);
          o.history.push({ date: Object.assign({}, state.date), type: 'adesione', text: countryName(state, pick) + ' entra in ' + o.name + '.' });
          E.pushNews(state, 'mondo', countryName(state, pick) + ' entra in ' + o.name, 'Nuovo membro ammesso con il consenso degli alleati.', pick, 'info');
        }
      }
    });
    // 4. sanzioni collettive: contro chi è in guerra o ha relazioni pessime con i membri
    Object.keys(state.orgs).forEach(function (id) {
      if (id === 'onu') return;
      const def = cfgOrg(id); const o = state.orgs[id];
      if (!def || def.kind === 'militare') return;
      if (!rng.chance(0.05)) return;
      const bad = Object.keys(state.countries).concat(Object.keys(state.aiCountries)).filter(function (x) {
        if (o.members.indexOf(x) >= 0) return false;
        if (o.sanctions.some(function (s) { return s.target === x; })) return false;
        const c = state.countries[x] || state.aiCountries[x];
        return c && ((c.army && c.army.war) || (state.countries[x] && state.countries[x].flags && state.countries[x].flags.war));
      });
      if (!bad.length) return;
      const target = bad[Math.floor(rng.next() * bad.length)];
      o.sanctions.push({ target: target, by: 'consiglio', from: state.day, until: state.day + 365 * 2, kind: 'sanzioni' });
      o.history.push({ date: Object.assign({}, state.date), type: 'sanzioni', text: o.name + ' sanziona ' + countryName(state, target) + '.' });
      E.pushNews(state, 'mondo', o.name + ' sanziona ' + countryName(state, target), 'Sanzioni collettive contro il paese in conflitto.', target, 'warn');
    });
  }

  // ------------------------------------------------------------
  //  Riforma / creazione di una nuova organizzazione (solo giocatore)
  // ------------------------------------------------------------
  function foundOrg(state, actorId, name, kind, members) {
    const c = state.countries[actorId];
    if (!c) return 'Paese non valido.';
    if (!name || name.length < 3) return 'Nome troppo corto.';
    const cost = Math.max(2, c.gdp * 0.01);
    if (c.debt + cost > c.gdp * 2.5) return 'Debito troppo alto.';
    const id = 'co' + (Object.keys(state.orgs).length + 1) + '_' + U.hashStr(name) % 10000;
    const mem = ['actor'];
    const memList = [actorId];
    (members || []).forEach(function (m) { if (m !== actorId && (state.countries[m] || state.aiCountries[m]) && memList.indexOf(m) < 0 && E.getRelation(state, actorId, m) > 15) memList.push(m); });
    state.orgs[id] = { id: id, name: name, short: name.slice(0, 6).toUpperCase(), kind: kind || 'economica', color: '#ffd166', weight: 'gdp',
      members: memList, def: [], leader: actorId, suspended: {}, sanctions: [], founded: state.date.y, proposals: 0, votes: 0, history: [] };
    // registra la definizione perché gli effetti economici funzionino
    AP.data.config.ORGS.push({ id: id, name: name, short: state.orgs[id].short, kind: kind || 'economica', color: '#ffd166', weight: 'gdp',
      members: memList.slice(), maxMembers: 40, rivalOf: null, rules: { growth: 0.2, trade: 0.1, vote: true }, desc: 'Organizzazione fondata da ' + c.name + '.' });
    c.debt += cost;
    memList.forEach(function (m) { memList.forEach(function (o2) { if (m !== o2) E.addRelation(state, m, o2, 8); }); });
    E.pushNews(state, 'mondo', c.name + ' fonda ' + name, 'Nuova organizzazione internazionale con ' + memList.length + ' paesi fondatori.', actorId, 'good');
    E.logEvent(state, 'organizzazione', c.name + ' fonda ' + name + '.');
    return 'Fondata ' + name + ' con ' + memList.length + ' membri.';
  }

  // ------------------------------------------------------------
  //  Espone
  // ------------------------------------------------------------
  AP.orgs = {
    ensureOrgs: ensureOrgs, cfgOrg: cfgOrg, getOrg: getOrg, allOrgIds: allOrgIds,
    isMember: isMember, isSuspended: isSuspended, activeMember: activeMember,
    voteWeight: voteWeight, totalWeight: totalWeight, orgPower: orgPower, orgRanking: orgRanking,
    memberEffects: memberEffects, oilPriceEffect: oilPriceEffect,
    joinOrg: joinOrg, leaveOrg: leaveOrg, expelOrg: expelOrg, suspendOrg: suspendOrg,
    joinCost: joinCost, sanctionCost: sanctionCost, orgSanction: orgSanction,
    estimateVotes: estimateVotes, proposalThreshold: proposalThreshold,
    aiOrgs: aiOrgs, foundOrg: foundOrg, countryName: countryName
  };
})(typeof window !== 'undefined' ? window : globalThis);

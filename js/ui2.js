/* ============================================================
   ATLANTE DEL POTERE — js/ui2.js
   Schede estese: Diplomazia (trattati, aiuti, pressioni, sanzioni),
   Organizzazioni (adesione, uscita, voti, sanzioni collettive, nuova org),
   Difesa tattica (fronti, unità, ordini, log di battaglia).
   Si aggancia a js/ui.js tramite AP.uiExt.
   ============================================================ */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util, E = AP.engine, D = AP.data.config, A = AP.actions;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function bar(v, max, cls) {
    const p = U.clamp((v / (max || 100)) * 100, 0, 100);
    return '<div class="bar ' + (cls || '') + '"><i style="width:' + p.toFixed(1) + '%"></i></div>';
  }
  function toneOf(v, good, bad, invert) { if (invert) return v <= good ? 'good' : (v >= bad ? 'bad' : 'warn'); return v >= good ? 'good' : (v <= bad ? 'bad' : 'warn'); }
  function uiRef() { return AP.uiInternal; }
  function curState() { return AP.uiInternal.getState(); }
  function st() { return curState(); }

  // ============================================================
  //  DIPLOMAZIA
  // ============================================================
  function capoDiplomazia(c) {
    if (!AP.diplomacy) return '<div class="card">Modulo diplomazia non caricato.</div>';
    AP.diplomacy.ensureDiplomacy(st());
    const state = st();
    const others = Object.keys(state.countries).filter(function (x) { return x !== c.id; });
    const allies = others.filter(function (id) { return E.getRelation(state, c.id, id) >= 25; }).sort(function (a, b) { return E.getRelation(state, c.id, b) - E.getRelation(state, c.id, a); }).slice(0, 14);
    const foes = others.filter(function (id) { return E.getRelation(state, c.id, id) <= -20; }).sort(function (a, b) { return E.getRelation(state, c.id, a) - E.getRelation(state, c.id, b); }).slice(0, 10);
    const activeTreaties = state.treaties.filter(function (t) { return t.until > state.day; });
    const activeSanctions = state.diplomacy.sanctions.filter(function (s) { return s.until > state.day; });

    let h = '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-k">Trattati attivi</div><div class="kpi-v">' + activeTreaties.length + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Sanzioni in vigore</div><div class="kpi-v">' + activeSanctions.length + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Prestigio</div><div class="kpi-v">' + U.nfmt(c.flags.prestige || 0, 0) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Alleati (rel. ≥ 25)</div><div class="kpi-v">' + allies.length + '</div></div>' +
      '</div>';

    // partner consigliati: paesi con relazioni buone e senza trattato
    h += '<div class="card"><h3>🤝 Partner per nuovi trattati</h3><div class="chart-lab">Servono relazioni buone: alleanza ≥ 45, ricerca ≥ 30, energia ≥ 25, patto commerciale ≥ 20. Ogni trattato dura 7-10 anni e dà crescita, relazioni e stabilità.</div>';
    if (!allies.length) h += '<div class="chart-lab">Nessun paese con relazioni sufficienti. Usa "Migliora relazioni" dalla mappa o dalla scheda Esteri.</div>';
    allies.forEach(function (id) {
      const name = state.countries[id].name;
      const rel = E.getRelation(state, c.id, id);
      const types = Object.keys(AP.diplomacy.TREATY_TYPES);
      let btns = '';
      types.forEach(function (t) {
        const def = AP.diplomacy.TREATY_TYPES[t];
        const need = t === 'alleanza' ? 45 : t === 'commerciale' ? 20 : t === 'ricerca' ? 30 : t === 'energia' ? 25 : 0;
        if (rel < need) return;
        if (AP.diplomacy.hasTreaty(state, c.id, id, t)) { btns += '<span class="pill on">' + esc(def.name) + '</span>'; return; }
        btns += '<button class="btn btn-sm" data-diplo="treaty" data-id="' + id + '" data-arg="' + t + '" title="' + esc(def.desc) + '">' + esc(def.name) + '</button>';
      });
      btns += '<button class="btn btn-sm" data-diplo="aid" data-id="' + id + '" title="Invia aiuti economici">Aiuti</button>';
      btns += '<button class="btn btn-sm" data-diplo="jointMission" data-id="' + id + '" title="Esercitazione congiunta (serve alleanza)">Missione</button>';
      if (rel <= 10) btns += '<button class="btn btn-sm btn-danger" data-diplo="pressure" data-id="' + id + '">Pressione</button>' + '<button class="btn btn-sm btn-danger" data-diplo="sanctionKind" data-id="' + id + '" data-arg="economica">Sanzione</button>';
      h += '<div class="row"><div class="r-name">' + esc(name) + ' <span class="badge">' + rel.toFixed(0) + '</span></div><div style="flex:2" class="btn-row">' + btns + '</div></div>';
    });
    h += '</div>';

    // trattati attivi
    h += '<div class="card"><h3>📜 Trattati in vigore</h3>';
    if (!activeTreaties.length) h += '<div class="chart-lab">Nessun trattato attivo. Le diplomazie del mondo firmano accordi tra loro: guarda la scheda per ispirarti.</div>';
    activeTreaties.slice(0, 20).forEach(function (t) {
      const def = AP.diplomacy.TREATY_TYPES[t.type] || { name: t.type };
      const other = t.a === c.id ? t.b : (t.b === c.id ? t.a : null);
      const nm = other ? (state.countries[other] || state.aiCountries[other] || { name: other }).name : '';
      const yLeft = Math.max(0, (t.until - state.day) / 365);
      h += '<div class="row"><div class="r-name">' + esc(def.name) + (other ? ' · <b>' + esc(nm) + '</b>' : ' <span class="badge">altri paesi</span>') + '</div><div class="r-val" style="font-weight:500;min-width:auto">' + yLeft.toFixed(1) + ' anni</div></div>';
    });
    h += '</div>';

    // paesi ostili: pressioni, sanzioni, mediazione
    h += '<div class="card"><h3>⚖️ Paesi ostili e tensioni</h3>';
    if (!foes.length) h += '<div class="chart-lab">Nessun paese ostile con relazioni sotto -20.</div>';
    foes.forEach(function (id) {
      const t = state.countries[id];
      const rel = E.getRelation(state, c.id, id);
      const name = t.name;
      let btns = '<button class="btn btn-sm btn-danger" data-diplo="pressure" data-id="' + id + '">Pressione</button>';
      btns += '<button class="btn btn-sm btn-danger" data-diplo="sanctionKind" data-id="' + id + '" data-arg="economica">Sanzione economica</button>';
      btns += '<button class="btn btn-sm btn-danger" data-diplo="sanctionKind" data-id="' + id + '" data-arg="tecnologica">Sanzione tecnologica</button>';
      if (rel <= -30 && !t.army.war) btns += '<button class="btn btn-sm btn-danger" data-dip="guerra" data-id="' + id + '">Dichiara guerra</button>';
      if (t.army.war && t.army.war.enemyId !== c.id) btns += '<button class="btn btn-sm" data-diplo="mediate" data-id="' + t.army.war.enemyId + '|' + id + '">Media nel conflitto</button>';
      h += '<div class="row"><div class="r-name">' + esc(name) + ' <span class="badge">' + rel.toFixed(0) + '</span>' + (t.army.war ? ' <span class="badge" style="color:#ff6b6b">in guerra</span>' : '') + '</div><div style="flex:2" class="btn-row">' + btns + '</div></div>';
    });
    h += '</div>';

    // variazioni recenti delle relazioni (i motivi)
    const logRel = (state.diplomacy.log || []).slice(0, 12);
    h += '<div class="card"><h3>📉 Variazioni recenti delle relazioni</h3><div class="chart-lab">Ogni cambiamento importante (≥ 4 punti) con il tuo paese viene registrato qui: trattati, sanzioni, uscite da organizzazioni, eventi.</div>';
    if (!logRel.length) h += '<div class="chart-lab">Nessuna variazione recente.</div>';
    logRel.forEach(function (x) {
      const other = x.a === c.id ? x.b : x.a;
      const nm = (state.countries[other] || state.aiCountries[other] || { name: other }).name;
      h += '<div class="row"><div class="r-name">' + U.dateStr(x.date) + ' · ' + esc(nm) + '</div><div class="r-val" style="min-width:auto;color:' + (x.delta >= 0 ? '#4fd18b' : '#ff6b6b') + '">' + (x.delta >= 0 ? '+' : '') + x.delta.toFixed(0) + ' → ' + x.rel.toFixed(0) + '</div></div>';
    });
    h += '</div>';

    // sanzioni attive
    h += '<div class="card"><h3>🚫 Sanzioni e misure restrittive</h3>';
    if (!activeSanctions.length) h += '<div class="chart-lab">Nessuna sanzione mirata attiva.</div>';
    activeSanctions.slice(0, 12).forEach(function (s) {
      const t = state.countries[s.target] || state.aiCountries[s.target] || { name: s.target };
      h += '<div class="row"><div class="r-name">' + esc(t.name) + ' <span class="badge">' + esc(s.kind) + '</span></div><div class="r-val" style="font-weight:500;min-width:auto">' + ((s.until - state.day) / 365).toFixed(1) + ' anni</div></div>';
    });
    h += '</div>';
    return h;
  }

  // ============================================================
  //  ORGANIZZAZIONI
  // ============================================================
  function capoOrganizzazioni(c) {
    if (!AP.orgs) return '<div class="card">Modulo organizzazioni non caricato.</div>';
    const state = st();
    AP.orgs.ensureOrgs(state);
    const ranking = AP.orgs.orgRanking(state);
    let h = '<div class="card"><h3>🏛️ Il tuo paese nel mondo</h3><div class="chart-lab">Le organizzazioni danno benefici economici e militari ai membri. Si entra con relazioni medie sufficienti (20 militari, 15 economiche, 10 commerciali) e pagando un costo in PIL; entrare in un blocco rivale fa uscire automaticamente dall\'altro.</div>';
    ranking.forEach(function (r) {
      const org = state.orgs[r.id];
      const def = AP.orgs.cfgOrg(r.id) || {};
      const inside = AP.orgs.isMember(state, r.id, c.id);
      const susp = AP.orgs.isSuspended(state, r.id, c.id);
      const kindName = { militare: 'Militare', economica: 'Economica', politica: 'Politica', energetica: 'Energetica', commerciale: 'Commerciale' }[org.kind] || org.kind;
      let actions = '';
      if (inside) {
        if (r.id !== 'onu') actions += '<button class="btn btn-sm btn-danger" data-diplo="orgLeave" data-id="' + r.id + '">Esci</button>';
        if (org.weight === 'gdp' || org.weight === 'pop') actions += '';
      } else {
        const cost = AP.orgs.joinCost(state, c, r.id);
        actions += '<button class="btn btn-sm btn-primary" data-diplo="orgJoin" data-id="' + r.id + '">Aderisci (' + U.money(cost) + ')</button>';
      }
      let members = '';
      org.members.slice(0, 8).forEach(function (m) { members += esc(AP.orgs.countryName(state, m)) + (org.suspended && org.suspended[m] > state.day ? ' (sospeso) ' : ' ') + '· '; });
      if (org.members.length > 8) members += '+' + (org.members.length - 8) + ' altri';
      h += '<div class="card" style="margin-bottom:8px;border-color:' + (inside ? '#2f5a7a' : 'var(--line)') + '">' +
        '<div class="row"><div class="r-name"><b>' + esc(org.name) + '</b> <span class="badge">' + esc(kindName) + '</span> ' + (inside ? '<span class="badge" style="color:#4fd18b">membro</span>' : '<span class="badge">non membro</span>') + (susp ? ' <span class="badge" style="color:#ffd166">sospeso</span>' : '') + '</div><div class="r-val" style="font-weight:500;min-width:auto">potere ' + r.power.toFixed(1) + '</div></div>' +
        '<div class="chart-lab">' + esc(org.name) + ': ' + esc(def.desc || '') + '</div>' +
        '<div class="chart-lab" style="color:#8ea3c4">Membri (' + org.members.length + '): ' + members + '</div>' +
        (def.rules ? '<div class="chart-lab" style="color:#8ea3c4">Regole: ' + rulesText(def.rules) + '</div>' : '') +
        '<div class="btn-row">' + actions + '</div>' +
        '</div>';
    });
    h += '</div>';

    // voti e sanzioni collettive
    h += '<div class="card"><h3>🗳️ Voti e sanzioni collettive</h3><div class="chart-lab">Proponi una sanzione collettiva contro un paese ostile: l\'organizzazione vota con pesi reali (PIL o uguali). Superata la soglia, il sanzionato perde crescita e commercio.</div>';
    Object.keys(state.orgs).forEach(function (id) {
      if (id === 'onu') return;
      const org = state.orgs[id];
      if (org.members.indexOf(c.id) < 0) return;
      const def = AP.orgs.cfgOrg(id) || {};
      const targets = Object.keys(state.countries).filter(function (x) { return x !== c.id && org.members.indexOf(x) < 0 && E.getRelation(state, c.id, x) < 0; });
      let th = '<div class="row"><div class="r-name"><b>' + esc(org.short || org.name) + '</b> <span class="badge">soglia ' + AP.orgs.proposalThreshold(state, id, def) + '%</span> <span class="badge">' + esc(org.weight === 'gdp' ? 'voti per PIL' : 'voti uguali') + '</span></div></div>';
      if (!targets.length) th += '<div class="chart-lab">Nessun paese ostile fuori da questa organizzazione.</div>';
      targets.slice(0, 6).forEach(function (tgt) {
        const name = state.countries[tgt].name;
        const est = AP.orgs.estimateVotes(state, id, c.id, true);
        th += '<div class="row"><div class="r-name">' + esc(name) + ' <span class="badge">' + E.getRelation(state, c.id, tgt).toFixed(0) + '</span></div><div style="flex:1">' + bar(est.yes, 100, est.yes >= AP.orgs.proposalThreshold(state, id, def) ? 'good' : 'bad') + '</div><div class="r-val" style="min-width:44px">' + est.yes.toFixed(0) + '%</div><button class="btn btn-sm btn-danger" data-diplo="orgSanction" data-id="' + id + '|' + tgt + '">Proponi</button></div>';
      });
      h += th;
    });
    h += '</div>';

    // cronologia
    h += '<div class="card"><h3>📖 Cronologia recente</h3>';
    let hist = [];
    Object.keys(state.orgs).forEach(function (id) { (state.orgs[id].history || []).forEach(function (x) { hist.push({ date: x.date, text: x.text, org: state.orgs[id].name }); }); });
    hist.sort(function (a, b) { const da = a.date.y * 400 + a.date.m * 31 + a.date.d; const db = b.date.y * 400 + b.date.m * 31 + b.date.d; return db - da; });
    if (!hist.length) h += '<div class="chart-lab">Nessun evento registrato. Le organizzazioni cambiano nel tempo: adesioni, uscite, espulsioni, sanzioni.</div>';
    hist.slice(0, 14).forEach(function (x) { h += '<div class="row"><div class="r-name">' + U.dateStr(x.date) + ' · ' + esc(x.text) + '</div></div>'; });
    h += '</div>';

    // fonda una nuova organizzazione
    h += '<div class="card"><h3>✨ Fonda una nuova organizzazione</h3><div class="chart-lab">Costa l\'1% del PIL. I paesi con cui hai relazioni sopra 15 si uniscono come fondatori.</div>' +
      '<div class="row btn-row-wrap"><input id="newOrgName" class="input-lg" style="max-width:220px" placeholder="Nome" maxlength="28">' +
      '<select id="newOrgKind" class="select-sm"><option value="economica">Economica</option><option value="militare">Militare</option><option value="commerciale">Commerciale</option><option value="politica">Politica</option><option value="energetica">Energetica</option></select>' +
      '<button class="btn btn-primary" id="btnFoundOrg" data-action="foundOrg">Fonda</button></div></div>';

    return h;
  }
  function rulesText(r) {
    const out = [];
    if (r.growth) out.push('crescita +' + r.growth + ' pt/anno');
    if (r.trade) out.push('commercio +' + Math.round(r.trade * 100) + '%');
    if (r.defense) out.push('difesa +' + Math.round(r.defense * 100) + '%');
    if (r.deterrence) out.push('deterrenza +' + Math.round(r.deterrence * 100) + '%');
    if (r.readiness) out.push('prontezza +' + r.readiness);
    if (r.aid) out.push('aiuti +' + Math.round(r.aid * 100) + '%');
    if (r.oilPrice) out.push('prezzi petrolio +' + Math.round(r.oilPrice * 100) + '%');
    if (r.singleMarket) out.push('mercato unico');
    if (r.mutualDefense) out.push('difesa comune');
    if (r.vote) out.push('voto ponderato');
    return out.join(' · ') || 'consultiva';
  }

  // ============================================================
  //  DIFESA TATTICA
  // ============================================================
  function capoDifesaTattica(c) {
    const state = st();
    let h = '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-k">Forze armate</div><div class="kpi-v">' + U.nfmt(c.army.size, 1) + '</div><div class="kpi-d">potenza relativa</div></div>' +
      '<div class="kpi ' + toneOf(c.army.readiness, 70, 40) + '"><div class="kpi-k">Prontezza</div><div class="kpi-v">' + U.nfmt(c.army.readiness, 0) + '%</div></div>' +
      '<div class="kpi"><div class="kpi-k">Tecnologia</div><div class="kpi-v">' + U.nfmt(c.army.tech, 0) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Spesa difesa</div><div class="kpi-v">' + U.pct(c.spending.difesa, 1) + '</div><div class="kpi-d">del PIL</div></div>' +
      '</div>';
    h += '<div class="card"><h3>🛡️ Stato delle forze armate</h3>' +
      '<div class="row"><div class="r-name">Arsenale nucleare</div><div class="r-val">' + (c.army.nuclear ? 'Sì' : 'No') + '</div></div>' +
      '<div class="row"><div class="r-name">Perdite cumulate</div><div class="r-val">' + U.nfmt(c.army.casualties, 0) + '</div></div>' +
      '<div class="row"><div class="r-name">Guerra in corso</div><div class="r-val">' + (c.army.war ? esc(c.army.war.enemy) : 'Nessuna') + '</div></div>' +
      '<div class="chart-lab">La spesa per la difesa si gestisce nella scheda "Tasse e bilancio". Le riforme militari sono nella scheda "Leggi".</div></div>';

    const w = AP.war ? AP.war.activeFor(state, c.id) : null;
    if (w) {
      const side = w.a === c.id ? 'a' : 'b';
      const enemyId = side === 'a' ? w.b : w.a;
      const enemy = state.countries[enemyId] || state.aiCountries[enemyId];
      h += '<div class="card" style="border-color:#7a3340"><h3 style="color:#ff6b6b">⚔️ Guerra in corso: ' + esc(c.name) + ' contro ' + esc(enemy ? enemy.name : enemyId) + '</h3>' +
        '<div class="chart-lab">Giorno ' + w.day + ' di guerra. Obiettivo: spingere i fronti oltre +58 o occupare il 72% del territorio. Perdite: ' + Math.round(w.casualties[side] / 1000) + 'k contro ' + Math.round(w.casualties[side === 'a' ? 'b' : 'a'] / 1000) + 'k.</div>';
      w.fronts.forEach(function (f, i) {
        const p = side === 'a' ? f.pos : -f.pos;
        h += '<div class="row"><div class="r-name">' + esc(f.name) + '</div><div style="flex:1.4">' + bar((p + 100) / 2, 100, p > 10 ? 'good' : p < -10 ? 'bad' : 'warn') + '</div><div class="r-val">' + (p >= 0 ? '+' : '') + p.toFixed(0) + '</div></div>';
      });
      h += '<div class="two-col"><div><div class="chart-lab">Occupazione: tu ' + (side === 'a' ? w.occupation.a : w.occupation.b).toFixed(0) + '% · nemico ' + (side === 'a' ? w.occupation.b : w.occupation.a).toFixed(0) + '%</div>' +
        '<div class="chart-lab">Logistica ' + (w.logistics[side] || 0).toFixed(0) + '% · Morale ' + (w.morale[side] || 0).toFixed(0) + '%</div></div>' +
        '<div class="btn-row"><button class="btn btn-sm btn-primary" data-waract="reinforce">Rinforzi</button><button class="btn btn-sm btn-danger" data-waract="ceasefire">Cessate il fuoco</button></div></div></div>';

      // unità
      h += '<div class="card"><h3>🎖️ Le tue unità (' + w.units[side].length + ')</h3><div class="chart-lab">Sposta le unità tra i fronti per concentrare la forza. Fanteria, corazzati, artiglieria, aviazione, marina hanno attacco e difesa diversi.</div>';
      w.units[side].slice(0, 40).forEach(function (u, idx) {
        const ut = AP.war.UNIT_TYPES[u.type] || { name: u.type, icon: '•' };
        let sel = '';
        AP.war.FRONTS.forEach(function (fn, fi) { sel += '<option value="' + fi + '"' + (u.front === fi ? ' selected' : '') + '>' + esc(fn) + '</option>'; });
        h += '<div class="row"><div class="r-name">' + ut.icon + ' ' + esc(ut.name) + ' #' + idx + ' <span class="badge">' + u.strength.toFixed(0) + '%</span></div><div style="flex:1">' + bar(u.strength, 100, u.strength > 50 ? 'good' : 'warn') + '</div><select class="select-sm" data-unit="' + idx + '">' + sel + '</select></div>';
      });
      h += '</div>';
      if (w.log && w.log.length) {
        h += '<div class="card"><h3>📜 Log di battaglia</h3>';
        w.log.slice(0, 14).forEach(function (l) { h += '<div class="row"><div class="r-name">' + U.dateStr(l.date) + ' · ' + esc(l.text) + '</div></div>'; });
        h += '</div>';
      }
    } else {
      h += '<div class="card"><h3>🎯 Nessun conflitto attivo</h3><div class="chart-lab">Quando dichiari guerra (scheda Esteri o mappa, con relazioni sotto -30) parte una guerra tattica a 4 fronti. Il fronte Marittimo avanza più lentamente. Le unità sono generate dalla potenza delle forze armate e dalla prontezza.</div></div>';
    }
    // guerre del mondo
    if (AP.war) {
      const wars = AP.war.listWars(state).filter(function (x) { return !x.ended && (x.a !== c.id && x.b !== c.id); }).slice(0, 6);
      if (wars.length) {
        h += '<div class="card"><h3>🌍 Guerre nel mondo</h3>';
        wars.forEach(function (x) {
          const a = state.countries[x.a] || state.aiCountries[x.a] || { name: x.a };
          const b = state.countries[x.b] || state.aiCountries[x.b] || { name: x.b };
          const fs = x.fronts.reduce(function (s, f) { return s + f.pos; }, 0) / 4;
          h += '<div class="row"><div class="r-name">' + esc(a.name) + ' vs ' + esc(b.name) + ' <span class="badge">giorno ' + x.day + '</span></div><div class="r-val">' + (fs >= 0 ? '+' : '') + fs.toFixed(0) + '</div></div>';
        });
        h += '</div>';
      }
    }
    return h;
  }

  // ============================================================
  //  BINDING
  // ============================================================
  function bind(el, state) {
    const found = el.querySelector('#btnFoundOrg');
    if (found) {
      found.addEventListener('click', function () {
        const name = (el.querySelector('#newOrgName').value || '').trim();
        const kind = el.querySelector('#newOrgKind').value;
        if (name.length < 3) { uiRef().toast('Nome troppo corto.'); return; }
        const msg = A.diploAction(state, 'orgFound', null, { name: name, kind: kind, members: [] });
        uiRef().renderAll(); uiRef().toast(msg);
      });
    }
    el.querySelectorAll('[data-unit]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        const idx = +sel.dataset.unit, front = +sel.value;
        const msg = A.warAction(state, 'move', { unit: idx, front: front });
        uiRef().renderAll(); uiRef().toast(msg);
      });
    });
  }

  // ============================================================
  //  Registrazione nelle schede
  // ============================================================
  AP.uiExt = {
    tabs: {
      capo: function (state, p) {
        if (!p.inPower) return null; // all'opposizione restano le schede base
        return [['panoramica', 'Panoramica'], ['economia', 'Economia'], ['tasse', 'Tasse e bilancio'], ['societa', 'Società'], ['leggi', 'Leggi'], ['esteri', 'Esteri'], ['diplomazia', 'Diplomazia'], ['organizzazioni', 'Organizzazioni'], ['difesa', 'Difesa tattica'], ['turismo', 'Turismo'], ['patrimonio', 'Patrimonio'], ['classifica', 'Classifiche']];
      },
      ceo: function () { return null; }
    },
    capo: {
      diplomazia: capoDiplomazia,
      organizzazioni: capoOrganizzazioni,
      difesa: capoDifesaTattica
    },
    bind: bind
  };
})(typeof window !== 'undefined' ? window : globalThis);

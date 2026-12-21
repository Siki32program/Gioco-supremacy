/* Atlante del Potere — eventi e scelte */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util;
  const E = AP.engine;

  function addMod(c, mod, months) {
    mod.months = months;
    c.mods.push(mod);
  }
  // scadenza dei mod in mesi
  function tickMods(state) {
    Object.keys(state.countries).forEach(function (id) {
      const c = state.countries[id];
      if (!c.mods.length) return;
      c.mods.forEach(function (m) { if (m.months !== undefined) m.months -= 1; });
      c.mods = c.mods.filter(function (m) { return m.months === undefined || m.months > 0; });
    });
  }

  function choice(state, title, body, options, countryId) {
    state.choices = { title: title, body: body, countryId: countryId || null, options: options };
    state.speed = 0;
  }

  // ---------- EVENTI MENSILI ----------
  function monthly(state) {
    tickMods(state);
    const p = state.player;
    if (!p) return;
    const c = p.role === 'capo' ? state.countries[p.countryId] : null;
    const rng = new U.Rng(U.hashStr('ev:' + state.seed + ':' + state.day));
    const diffMul = AP.data.config.DIFFICULTY[state.difficulty].eventRate;
    const baseRate = 0.10 * diffMul;

    // eventi del paese (capo di stato)
    if (c && p.inPower) {
      // sciopero generale
      if (c.unemployment > 9 && rng.chance(0.25 * diffMul)) {
        choice(state, 'Sciopero generale', 'I sindacati proclamano uno sciopero generale contro la disoccupazione (' + U.nfmt(c.unemployment, 1) + '%). Il paese si ferma.',
          [
            { label: 'Aprire un tavolo con i sindacati (costa 0,5% PIL)', apply: function (st) { c.gdp *= 0.998; c.approval = U.clamp(c.approval + 5, 3, 95); c.stability = U.clamp(c.stability + 3, 2, 98); return 'Accordo raggiunto: la popolarità risale.'; } },
            { label: 'Ignorare le proteste', apply: function (st) { c.approval = U.clamp(c.approval - 3, 3, 95); c.stability = U.clamp(c.stability - 4, 2, 98); return 'Lo sciopero continua: cresce il malcontento.'; } },
            { label: 'Far sgomberare le piazze', apply: function (st) { c.freedom = U.clamp(c.freedom - 3, 2, 99); c.stability = U.clamp(c.stability - 6, 2, 98); c.approval = U.clamp(c.approval - 5, 3, 95); return 'Le immagini degli scontri fanno il giro del mondo.'; } }
          ], c.id);
      } else if (c.dev < 55 && rng.chance(0.2 * diffMul)) {
        choice(state, 'Siccità e carestia', 'Una grave siccità colpisce il paese. Le scorte alimentari si esauriscono.',
          [
            { label: 'Importare cibo e distribuirlo', apply: function (st) { c.debt += c.gdp * 0.01; c.approval = U.clamp(c.approval + 3, 3, 95); return 'La popolazione è grata ma il debito cresce.'; } },
            { label: 'Chiedere aiuti internazionali', apply: function (st) { c.approval = U.clamp(c.approval + 1, 3, 95); c.flags.prestige = (c.flags.prestige || 0) - 1; return 'Arrivano aiuti, ma l\'immagine ne risente.'; } },
            { label: 'Razionare il cibo', apply: function (st) { c.approval = U.clamp(c.approval - 5, 3, 95); c.stability = U.clamp(c.stability - 4, 2, 98); return 'Razionamenti impopolari.'; } }
          ], c.id);
      } else if (c.inflation > 7 && rng.chance(0.3 * diffMul)) {
        choice(state, 'Inflazione alle stelle', 'L\'inflazione è all\'' + U.nfmt(c.inflation, 1) + '%. Gli elettori chiedono risposte.',
          [
            { label: 'Blocco dei prezzi per 6 mesi', apply: function (st) { addMod(c, { inflation: false, growth: -0.6, months: 6 }); c.inflation *= 0.75; c.approval = U.clamp(c.approval + 3, 3, 95); return 'Prezzi calmierati, ma le imprese soffrono.'; } },
            { label: 'Aumentare i tassi di interesse', apply: function (st) { c.interestRate += 1.5; c.inflation *= 0.85; c.growth -= 0.6; return 'La banca centrale stringe la politica monetaria.'; } },
            { label: 'Nessuna misura', apply: function (st) { c.approval = U.clamp(c.approval - 3, 3, 95); return 'L\'inflazione erode il potere d\'acquisto.'; } }
          ], c.id);
      } else if (rng.chance(baseRate)) {
        const ev = pickGeneric(c, rng);
        if (ev) ev();
      }
    }

    // eventi dell'azienda (CEO)
    if (p.role === 'ceo' && p.companyId && state.companies[p.companyId] && rng.chance(0.4 * diffMul)) {
      const co = state.companies[p.companyId];
      const kind = rng.int(0, 4);
      if (kind === 0) {
        choice(state, 'Offerta di acquisto per ' + co.name, 'Un fondo di investimento offre di rilevare il ' + rng.int(10, 40) + '% della società a un prezzo molto generoso.',
          [
            { label: 'Accettare: incassi e riduci la quota', apply: function (st) { p.wealth += co.revenue * 0.5; co.share *= 0.8; co.cash += co.revenue * 0.8; return 'Incasso ' + U.money(p.wealth) + ' e più liquidità per l\'azienda.'; } },
            { label: 'Rifiutare', apply: function (st) { co.brand += 2; return 'Il mercato apprezza la fiducia.'; } }
          ], co.countryId);
      } else if (kind === 1) {
        choice(state, 'Crisi di prodotto in ' + co.name, 'Un difetto di produzione causa richiami e critiche. I clienti chiedono risposte.',
          [
            { label: 'Richiamo e risarcimenti', apply: function (st) { co.cash -= co.revenue * 0.12; co.brand += 3; return 'Costoso ma la reputazione tiene.'; } },
            { label: 'Minimizzare', apply: function (st) { co.brand -= 8; co.share *= 0.95; return 'Le critiche si estendono: la quota cala.'; } }
          ], co.countryId);
      } else if (kind === 2) {
        choice(state, 'Opportunità di espansione per ' + co.name, 'Un paese estero offre vantaggi fiscali per aprire nuovi stabilimenti.',
          [
            { label: 'Investire all\'estero', apply: function (st) { co.cash -= co.revenue * 0.2; co.share *= 1.06; co.tech += 2; return 'Nuovi mercati e tecnologia: quota in crescita.'; } },
            { label: 'Restare nel paese', apply: function (st) { co.brand += 2; return 'Scelta prudente, consenso locale.'; } }
          ], co.countryId);
      } else if (kind === 3) {
        choice(state, 'Sciopero in ' + co.name, 'I lavoratori scioperano per chiedere salari più alti.',
          [
            { label: 'Concedere aumenti', apply: function (st) { co.costs *= 1.04; co.brand += 1; return 'Costi su, clima interno disteso.'; } },
            { label: 'Resistere', apply: function (st) { co.revenue *= 0.97; co.brand -= 2; return 'Produzione in calo per lo sciopero.'; } }
          ], co.countryId);
      } else {
        choice(state, 'Premio ' + co.name + ' al centro del mercato', 'La rivista del settore la nomina amministratore dell\'anno.',
          [
            { label: 'Usare la visibilità per l\'azienda', apply: function (st) { co.brand += 8; co.share *= 1.03; return 'Marketing gratuito: brand in forte crescita.'; } },
            { label: 'Fondare una fondazione benefica (1 M$)', apply: function (st) { p.wealth -= 1; p.foundation = p.foundation || { name: 'Fondazione ' + p.name.split(' ')[0], value: 1, influence: 10 }; p.foundation.value += 1; return 'Nuova fondazione: più influenza e consenso.'; } }
          ], co.countryId);
      }
    }

    // eventi del mondo (per tutti)
    if (!state.choices && rng.chance(0.09 * diffMul)) worldEvent(state, rng, c);
  }

  function pickGeneric(c, rng) {
    const list = [];
    // scandalo
    if (c.corruption < 55) list.push(function () {
      choice(state0, 'Scandalo politico', 'La stampa rivela un caso di clientelismo che coinvolge il governo.',
        [
          { label: 'Negare tutto', apply: function () { c.approval = U.clamp(c.approval - 4, 3, 95); c.stability = U.clamp(c.stability - 2, 2, 98); return 'La vicenda si trascina per settimane.'; } },
          { label: 'Nomina una commissione d\'inchiesta', apply: function () { c.approval = U.clamp(c.approval + 2, 3, 95); c.corruption = Math.min(100, c.corruption + 5); return 'L\'immagine della giustizia rassicura.'; } },
          { label: 'Licenzia i responsabili', apply: function () { c.approval = U.clamp(c.approval + 1, 3, 95); c.stability = U.clamp(c.stability - 1, 2, 98); return 'Il governo mostra fermezza.'; } }
        ], c.id);
    });
    // catastrofe naturale
    list.push(function () {
      choice(state0, 'Catastrofe naturale', 'Un terremoto colpisce una regione del paese: centinaia di sfollati.',
        [
          { label: 'Piano di ricostruzione rapido (costa 0,8% PIL)', apply: function () { c.debt += c.gdp * 0.008; c.approval = U.clamp(c.approval + 4, 3, 95); c.stability = U.clamp(c.stability + 2, 2, 98); return 'La macchina dei soccorsi funziona.'; } },
          { label: 'Soccorsi minimi', apply: function () { c.approval = U.clamp(c.approval - 4, 3, 95); c.stability = U.clamp(c.stability - 3, 2, 98); return 'Le polemiche sui ritardi montano.'; } }
        ], c.id);
    });
    // proposta di investimento
    list.push(function () {
      choice(state0, 'Grande investimento estero', 'Un gruppo straniero vuole costruire una fabbrica nel paese in cambio di agevolazioni.',
        [
          { label: 'Accettare le agevolazioni', apply: function () { c.gdp *= 1.005; c.approval = U.clamp(c.approval - 2, 3, 95); c.growth += 0.2; return 'Nuovi posti di lavoro, ma critiche per i privilegi.'; } },
          { label: 'Negoziare condizioni più dure', apply: function () { c.gdp *= 1.002; c.approval = U.clamp(c.approval + 1, 3, 95); return 'Accordo più equilibrato.'; } },
          { label: 'Rifiutare', apply: function () { c.approval = U.clamp(c.approval + 1, 3, 95); return 'I nazionalisti esultano.'; } }
        ], c.id);
    });
    // crisi bancaria
    if (c.dev > 50) list.push(function () {
      choice(state0, 'Crisi di una banca', 'Una grande banca rischia il fallimento. I risparmiatori sono spaventati.',
        [
          { label: 'Salvataggio pubblico', apply: function () { c.debt += c.gdp * 0.02; c.stability = U.clamp(c.stability + 3, 2, 98); c.approval = U.clamp(c.approval - 2, 3, 95); return 'La finanza è salva, il conto lo paga lo Stato.'; } },
          { label: 'Lasciarla fallire', apply: function () { c.growth -= 0.8; c.stability = U.clamp(c.stability - 5, 2, 98); c.approval = U.clamp(c.approval - 3, 3, 95); return 'Mercato scosso: recessione in arrivo.'; } }
        ], c.id);
    });
    // offerta diplomatica
    list.push(function () {
      const others = Object.keys(state0.countries).filter(function (x) { return x !== c.id; });
      const o = state0.countries[rng.pick(others)];
      choice(state0, 'Proposta di cooperazione da ' + o.name, o.name + ' propone un accordo commerciale e tecnologico.',
        [
          { label: 'Firmare l\'accordo', apply: function () { E.addRelation(state0, c.id, o.id, 12); c.gdp *= 1.004; return 'Relazioni rafforzate e scambi più intensi.'; } },
          { label: 'Chiedere di più', apply: function () { E.addRelation(state0, c.id, o.id, 4); return 'Accordo più modesto ma dignitoso.'; } },
          { label: 'Rifiutare', apply: function () { E.addRelation(state0, c.id, o.id, -6); return 'Mosca non la prende bene.'; } }
        ], c.id);
    });
    return function () { rng.pick(list)(); };
  }
  let state0 = null;
  function setState(st) { state0 = st; E.pushNews = E.pushNews; }

  function worldEvent(state, rng, c) {
    const kinds = ['oil', 'economy', 'pandemic', 'tension', 'tech'];
    const k = rng.pick(kinds);
    if (k === 'oil') {
      state.oilPrice *= 1.35;
      E.pushNews(state, 'mondo', 'Shock energetico', 'Tensione nel Golfo: il prezzo del petrolio balza a ' + U.nfmt(state.oilPrice, 0) + '$/barile.', null, 'bad');
      E.logEvent(state, 'mondo', 'Shock petrolifero: prezzi a ' + U.nfmt(state.oilPrice, 0) + '$.');
    } else if (k === 'economy') {
      const g = rng.chance(0.5) ? 0.4 : -0.5;
      Object.keys(state.countries).forEach(function (id) { state.countries[id].growth += g; });
      E.pushNews(state, 'mondo', g > 0 ? 'Ripresa dell\'economia mondiale' : 'Rallentamento globale', g > 0 ? 'Le principali economie accelerano.' : 'La domanda mondiale si indebolisce.', null, g > 0 ? 'good' : 'bad');
    } else if (k === 'pandemic') {
      if (c) { c.growth -= 1.5; c.approval = U.clamp(c.approval - 4, 3, 95); c.gdp *= 0.985; }
      E.pushNews(state, 'mondo', 'Nuova epidemia', 'Un focolaio virale si diffonde in più continenti: attività economiche rallentate.', null, 'bad');
      E.logEvent(state, 'mondo', 'Epidemia globale: crescita colpita.');
    } else if (k === 'tension') {
      E.pushNews(state, 'mondo', 'Tensione internazionale', 'Scontri diplomatici tra le grandi potenze: aumenta il rischio di conflitti.', null, 'info');
      Object.keys(state.countries).forEach(function (id) { const x = state.countries[id]; x.stability = U.clamp(x.stability - 1.5, 2, 98); });
    } else if (k === 'tech') {
      Object.keys(state.countries).forEach(function (id) {
        const x = state.countries[id];
        if (x.dev > 65) x.growth += 0.25;
      });
      E.pushNews(state, 'mondo', 'Balzo tecnologico', 'Una grande scoperta nel campo dell\'intelligenza artificiale accelera le economie avanzate.', null, 'good');
    }
  }

  // ---------- EVENTI GIORNALIERI ----------
  function daily(state) {
    // decisione pendente? non far avanzare il tempo
    if (state.choices) { state.speed = 0; }
  }

  AP.events = { monthly: monthly, daily: daily, choice: choice, setState: setState, tickMods: tickMods, addMod: addMod };
})(typeof window !== 'undefined' ? window : globalThis);

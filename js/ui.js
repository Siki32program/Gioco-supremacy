/* Atlante del Potere — interfaccia utente */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  const U = AP.util;
  const E = AP.engine;
  const D = AP.data.config;
  const A = AP.actions;

  const $ = function (id) { return document.getElementById(id); };
  const esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  let state = null;
  let ui = {
    role: 'capo', diff: 'normale', countryId: 'IT', companyId: null, name: '',
    tab: 'panoramica', mapMode: 'relazioni', selected: 'IT', mapInit: false,
    timer: null, lastTick: 0, acc: 0, statsTab: 'economia'
  };
  const SPEEDS = [0, 420, 160, 60, 22]; // ms per giorno simulato (0 = pausa)

  // ============================================================
  //  UTILITÀ UI
  // ============================================================
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.style.display = 'block';
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.style.display = 'none'; }, 2600);
  }
  function info(title, html) {
    $('infoTitle').textContent = title;
    $('infoBody').innerHTML = html;
    $('infoModal').style.display = 'flex';
  }
  function bar(v, max, cls) {
    const p = U.clamp((v / (max || 100)) * 100, 0, 100);
    return '<div class="bar ' + (cls || '') + '"><i style="width:' + p.toFixed(1) + '%"></i></div>';
  }
  function toneOf(v, good, bad, invert) {
    if (invert) return v <= good ? 'good' : (v >= bad ? 'bad' : 'warn');
    return v >= good ? 'good' : (v <= bad ? 'bad' : 'warn');
  }
  function colorFor(pctVal) { // -1..1 → colore
    const v = U.clamp(pctVal, -1, 1);
    if (v >= 0) { const g = Math.round(80 + 130 * v), r = Math.round(90 - 40 * v), b = Math.round(140 - 80 * v); return 'rgb(' + r + ',' + g + ',' + b + ')'; }
    const a = -v; const r = Math.round(120 + 120 * a), g = Math.round(90 - 30 * a), b = Math.round(140 - 90 * a); return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // ============================================================
  //  MAPPA
  // ============================================================
  const MAP_W = 1000, MAP_H = 420;
  function proj(lon, lat) {
    const x = (lon + 180) / 360 * MAP_W;
    const y = (75 - lat) / 150 * MAP_H; // lat 75 → 0, lat -75 → 420
    return [x, U.clamp(y, 0, MAP_H)];
  }
  function buildMap() {
    const svg = $('worldMap');
    const geo = AP.data.geo;
    if (!geo || !geo.shapes) { svg.innerHTML = '<text x="500" y="210" fill="#8ea3c4" text-anchor="middle">Mappa non disponibile</text>'; return; }
    // indici cca2 → paese di gioco
    const play = {};
    AP.data.countries.forEach(function (c) { if (c.playable) play[c.id] = c; });
    let html = '<rect x="0" y="0" width="'+MAP_W+'" height="'+MAP_H+'" fill="none"/>';
    html += '<g id="shapes">';
    geo.shapes.forEach(function (sh) {
      if (sh.cca2 === 'AQ') return; // niente Antartide
      const id = sh.cca2;
      let d = '';
      sh.polys.forEach(function (ring) {
        ring.forEach(function (pt, i) {
          const p = proj(pt[0], pt[1]);
          d += (i === 0 ? 'M' : 'L') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
        });
        d += 'Z';
      });
      if (!d) return;
      html += '<path class="c-shape" data-id="' + esc(id) + '" d="' + d + '" fill="#263a5a" stroke="#0b1220"><title>' + esc(sh.name) + '</title></path>';
    });
    html += '</g><g id="dots">';
    // stati micro: puntini
    if (geo.dots) Object.keys(geo.dots).forEach(function (id) {
      const dd = geo.dots[id]; const p = proj(dd[0], dd[1]);
      html += '<circle class="c-dot" data-id="' + esc(id) + '" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.2" fill="#263a5a"><title>' + esc(dd[2]) + '</title></circle>';
    });
    html += '</g><g id="labels"></g>';
    svg.innerHTML = html;

    // click
    let dragging = false, sx = 0, sy = 0, moved = 0, vb = null;
    const setVB = function () { if (vb) svg.setAttribute('viewBox', vb.x + ' ' + vb.y + ' ' + vb.w + ' ' + vb.h); };
    let lastX = 0, lastY = 0, downTarget = null;
    svg.addEventListener('pointerdown', function (e) {
      dragging = true; moved = 0; sx = e.clientX; sy = e.clientY; lastX = e.clientX; lastY = e.clientY;
      downTarget = e.target;
      const cur = (svg.getAttribute('viewBox') || '0 0 1000 420').split(' ').map(Number);
      vb = { x: cur[0], y: cur[1], w: cur[2], h: cur[3] };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* alcuni browser/jsdom */ }
    });
    svg.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 4) return;
      const rect = svg.getBoundingClientRect();
      const cur = (svg.getAttribute('viewBox') || '0 0 1000 420').split(' ').map(Number);
      const k = cur[2] / Math.max(1, rect.width);
      cur[0] -= dx * k; cur[1] -= dy * k;
      cur[0] = U.clamp(cur[0], -200, 950); cur[1] = U.clamp(cur[1], -100, 380);
      svg.setAttribute('viewBox', cur.join(' '));
    });
    svg.addEventListener('pointerup', function (e) {
      dragging = false;
      const dist = Math.hypot((e.clientX || sx) - sx, (e.clientY || sy) - sy);
      if (moved < 6 && dist < 8) {
        const t = downTarget || e.target;
        let el = t;
        // risali fino a trovare un data-id
        while (el && el !== svg && !(el.dataset && el.dataset.id)) el = el.parentNode;
        if (el && el !== svg && el.dataset && el.dataset.id) { ui.selected = el.dataset.id; renderAll(); }
      }
    });
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      const cur = (svg.getAttribute('viewBox') || '0 0 1000 420').split(' ').map(Number);
      const f = e.deltaY > 0 ? 1.15 : 0.87;
      const nw = U.clamp(cur[2] * f, 90, 1100), nh = nw * MAP_H / MAP_W;
      const rect = svg.getBoundingClientRect();
      const mx = (e.clientX - rect.left) / rect.width, my = (e.clientY - rect.top) / rect.height;
      const px = cur[0] + cur[2] * mx, py = cur[1] + cur[3] * my;
      cur[0] = px - nw * mx; cur[1] = py - nh * my; cur[2] = nw; cur[3] = nh;
      cur[0] = U.clamp(cur[0], -200, 1000); cur[1] = U.clamp(cur[1], -100, 420);
      svg.setAttribute('viewBox', cur.join(' '));
    }, { passive: false });
    ui.mapInit = true;
  }

  function mapValue(id) {
    const c = state.countries[id], ai = state.aiCountries[id];
    const mode = ui.mapMode;
    if (c) {
      if (mode === 'relazioni') return E.getRelation(state, state.player.countryId, id) / 100;
      if (mode === 'potenza') return U.clamp((Math.log(c.gdp + 0.01) - Math.log(0.02)) / (Math.log(30) - Math.log(0.02)) * 2 - 1, -1, 1);
      if (mode === 'popolarita') return (c.approval - 50) / 50;
      if (mode === 'turismo') return (c._appeal - 50) / 50;
      if (mode === 'instabilita') return -(c.stability - 50) / 50;
      if (mode === 'ambiente') return (c.energy.mix.ren - 30) / 50;
    }
    if (ai) {
      if (mode === 'relazioni') return E.getRelation(state, state.player.countryId, id) / 100;
      if (mode === 'potenza') return U.clamp((Math.log(ai.gdp + 0.01) - Math.log(0.02)) / (Math.log(30) - Math.log(0.02)) * 2 - 1, -1, 1);
      if (mode === 'popolarita') return (30 + ai.support - 50) / 50;
      if (mode === 'instabilita') return -(50 - 50) / 50;
      return 0;
    }
    return 0;
  }

  function paintMap() {
    const svg = $('worldMap');
    if (!ui.mapInit) return;
    const shapes = svg.querySelectorAll('.c-shape, .c-dot');
    const selfId = state.player.countryId;
    const values = {};
    shapes.forEach(function (el) {
      const id = el.dataset.id;
      if (values[id] === undefined) values[id] = mapValue(id);
      const v = values[id];
      let col = colorFor(v);
      if (id === selfId) col = '#ffd166';
      if (id === ui.selected) { el.classList.add('c-selected'); } else { el.classList.remove('c-selected'); }
      el.setAttribute('fill', col);
      el.style.opacity = (state.countries[id] || state.aiCountries[id]) ? 1 : 0.55;
    });
    // etichette per i paesi giocabili
    const labels = svg.querySelector('#labels');
    if (labels && !labels.dataset.done) {
      let h = '';
      AP.data.geo.shapes.forEach(function (sh) {
        const c = state.countries[sh.cca2];
        if (!c || sh.cca2 === 'AQ') return;
        // baricentro della poligonale maggiore
        let best = null, ba = 0;
        sh.polys.forEach(function (r) { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a = Math.abs(a / 2); if (a > ba) { ba = a; best = r; } });
        if (!best) return;
        let x = 0, y = 0; best.forEach(function (p) { x += p[0]; y += p[1]; }); x /= best.length; y /= best.length;
        const p = proj(x, y);
        h += '<text class="c-label" x="' + p[0].toFixed(1) + '" y="' + p[1].toFixed(1) + '">' + esc(sh.cca2) + '</text>';
      });
      labels.innerHTML = h;
      labels.dataset.done = '1';
    }
    // legenda
    const legends = {
      relazioni: [['Amicizia', '#4fd18b'], ['Neutrale', '#5a6d8c'], ['Ostilità', '#ff6b6b']],
      potenza: [['Grande potenza', '#e6e9f0'], ['Media', '#8b96ab'], ['Piccola', '#3a4a66']],
      popolarita: [['Alta', '#4fd18b'], ['Bassa', '#ff6b6b']],
      turismo: [['Attrattiva', '#7cf0d0'], ['Poco attrattiva', '#3a4a66']],
      instabilita: [['Stabile', '#4fd18b'], ['Instabile', '#ff6b6b']],
      ambiente: [['Green', '#4fd18b'], ['Fossile', '#b06a4a']]
    };
    $('mapLegend').innerHTML = (legends[ui.mapMode] || []).map(function (l) { return '<span><i class="lg-dot" style="background:' + l[1] + '"></i>' + l[0] + '</span>'; }).join('');
  }

  function renderCountryCard() {
    const id = ui.selected;
    const c = state.countries[id], ai = state.aiCountries[id];
    const box = $('countryCard');
    if (!c && !ai) { box.innerHTML = '<div class="cc-sub">Seleziona un paese sulla mappa.</div>'; return; }
    if (c) {
      const rel = id === state.player.countryId ? '—' : E.getRelation(state, state.player.countryId, id).toFixed(0);
      box.innerHTML =
        '<div class="cc-title">' + esc(c.name) + ' <span class="badge">giocabile</span>' + (c.army.war ? ' <span class="badge" style="border-color:#ff6b6b;color:#ff6b6b">in guerra</span>' : '') + '</div>' +
        '<div class="cc-sub">' + esc(D.REGION_NAMES[c.region] || c.region) + ' · PIL ' + U.moneyShort(c.gdp) + ' · ' + U.nfmt(c.pop, 1) + ' Mln ab.</div>' +
        '<div class="cc-grid">' +
          '<div><div class="cc-k">Crescita</div><div class="cc-v">' + U.signed(c.growth, 1) + '%</div></div>' +
          '<div><div class="cc-k">Inflazione</div><div class="cc-v">' + U.pct(c.inflation, 1) + '</div></div>' +
          '<div><div class="cc-k">Disoccupazione</div><div class="cc-v">' + U.pct(c.unemployment, 1) + '</div></div>' +
          '<div><div class="cc-k">Debito/PIL</div><div class="cc-v">' + U.pct(c.debtPct, 0) + '</div></div>' +
          '<div><div class="cc-k">Popolarità</div><div class="cc-v">' + U.nfmt(c.approval, 0) + '</div></div>' +
          '<div><div class="cc-k">Stabilità</div><div class="cc-v">' + U.nfmt(c.stability, 0) + '</div></div>' +
          '<div><div class="cc-k">Relazioni con te</div><div class="cc-v">' + rel + '</div></div>' +
          '<div><div class="cc-k">Leader</div><div class="cc-v" style="font-size:11px;font-weight:500">' + esc(c.leader.name) + '</div></div>' +
        '</div>' +
        (id !== state.player.countryId && state.player.role === 'capo' && state.player.inPower ? '<div class="cc-actions">' +
          '<button class="btn btn-sm" data-dip="migliora" data-id="' + id + '">Migliora relazioni</button>' +
          '<button class="btn btn-sm" data-dip="peggiora" data-id="' + id + '">Dichiara ostilità</button>' +
          '<button class="btn btn-sm" data-dip="embargo" data-id="' + id + '">Embargo</button>' +
          (E.getRelation(state, id, state.player.countryId) < -30 ? '<button class="btn btn-sm btn-danger" data-dip="guerra" data-id="' + id + '">Dichiara guerra</button>' : '') +
        '</div>' : '') +
        (id === state.player.countryId && state.player.role === 'capo' ? '<div class="cc-sub" style="margin-top:6px">Questo è il tuo paese.</div>' : '');
    } else {
      box.innerHTML =
        '<div class="cc-title">' + esc(ai.name) + ' <span class="badge">IA</span></div>' +
        '<div class="cc-sub">' + esc(D.REGION_NAMES[ai.region] || ai.region) + ' · PIL ' + U.moneyShort(ai.gdp) + ' · ' + U.nfmt(ai.pop, 1) + ' Mln ab.</div>' +
        '<div class="cc-grid">' +
          '<div><div class="cc-k">Crescita</div><div class="cc-v">' + U.signed(ai.growth, 1) + '%</div></div>' +
          '<div><div class="cc-k">Relazioni con te</div><div class="cc-v">' + E.getRelation(state, state.player.countryId, id).toFixed(0) + '</div></div>' +
          '<div><div class="cc-k">Sviluppo</div><div class="cc-v">' + U.nfmt(ai.ind, 0) + '</div></div>' +
          '<div><div class="cc-k">Stato</div><div class="cc-v">' + (ai.warWith ? 'in guerra' : 'pace') + '</div></div>' +
        '</div>' +
        (state.player.role === 'capo' && state.player.inPower ? '<div class="cc-actions">' +
          '<button class="btn btn-sm" data-dip="migliora" data-id="' + id + '">Migliora relazioni</button>' +
          '<button class="btn btn-sm" data-dip="peggiora" data-id="' + id + '">Dichiara ostilità</button>' +
        '</div>' : '');
    }
  }

  // ============================================================
  //  RENDER
  // ============================================================
  function renderAll() {
    if (!state) return;
    renderTopbar();
    paintMap();
    renderCountryCard();
    renderTabs();
    renderPanel();
    renderNews();
    checkChoice();
  }

  function renderTopbar() {
    $('topDate').textContent = U.dateLong(state.date);
    const p = state.player;
    let h = '';
    if (p.role === 'capo') {
      const c = E.getPlayerCountry(state);
      h = '<span class="pb-name">' + esc(p.name) + '</span> <span class="pb-role">Capo di Stato · ' + esc(c.name) + '</span>';
      if (!p.inPower) h += ' <span class="badge" style="border-color:#ff6b6b;color:#ff6b6b">all\'opposizione</span>';
      h += '<span class="pb-item">Popolarità <b>' + U.nfmt(c.approval, 0) + '</b></span>';
      h += '<span class="pb-item">PIL <b>' + U.moneyShort(c.gdp) + '</b></span>';
      h += '<span class="pb-item">Patrimonio <b>' + U.money(p.wealth) + '</b></span>';
    } else {
      const co = p.companyId ? state.companies[p.companyId] : null;
      h = '<span class="pb-name">' + esc(p.name) + '</span> <span class="pb-role">CEO · ' + (co ? esc(co.name) : 'nessuna azienda') + '</span>';
      h += '<span class="pb-item">Patrimonio <b>' + U.money(p.wealth) + '</b></span>';
      if (co) { h += '<span class="pb-item">Fatturato <b>' + U.moneyShort(co.revenue) + '</b></span><span class="pb-item">Quota <b>' + U.nfmt(co.share * 100, 1) + '%</b></span>'; }
    }
    $('playerBlock').innerHTML = h;
    // velocità attive
    document.querySelectorAll('.spd').forEach(function (b) { b.classList.toggle('active', +b.dataset.speed === state.speed); });
    const ds = $('diffSelect');
    if (ds.value !== state.difficulty) ds.value = state.difficulty;
  }

  function renderTabs() {
    const p = state.player;
    let tabs;
    if (p.role === 'capo' && p.inPower) {
      tabs = [['panoramica', 'Panoramica'], ['economia', 'Economia'], ['tasse', 'Tasse e bilancio'], ['societa', 'Società'], ['leggi', 'Leggi'], ['esteri', 'Esteri'], ['difesa', 'Difesa'], ['turismo', 'Turismo'], ['patrimonio', 'Patrimonio'], ['classifica', 'Classifiche']];
    } else if (p.role === 'capo') {
      tabs = [['panoramica', 'Opposizione'], ['patrimonio', 'Patrimonio'], ['classifica', 'Classifiche']];
      if (['economia', 'tasse', 'societa', 'leggi', 'esteri', 'difesa', 'turismo'].indexOf(ui.tab) >= 0) ui.tab = 'panoramica';
    } else {
      tabs = [['panoramica', 'Panoramica'], ['azienda', 'Azienda'], ['mercato', 'Mercato'], ['carriera', 'Carriera'], ['patrimonio', 'Patrimonio'], ['paesi', 'Paesi'], ['classifica', 'Classifiche']];
      if (ui.tab === 'economia' || ui.tab === 'tasse' || ui.tab === 'leggi' || ui.tab === 'societa' || ui.tab === 'esteri' || ui.tab === 'difesa' || ui.tab === 'turismo') ui.tab = 'panoramica';
    }
    if (AP.uiExt && AP.uiExt.tabs && AP.uiExt.tabs[p.role]) {
      const ext = AP.uiExt.tabs[p.role](state, p);
      if (Array.isArray(ext) && ext.length) tabs = ext;
    }
    $('tabs').innerHTML = tabs.map(function (t) {
      return '<button class="tab' + (ui.tab === t[0] ? ' active' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
  }

  function renderPanel() {
    const el = $('panel');
    const p = state.player;
    if (!p) return;
    (p.role === 'capo' ? renderCapo(el) : renderCeo(el));
  }

  // ---------------- CAPO DI STATO ----------------
  function renderCapo(el) {
    const c = E.getPlayerCountry(state);
    if (!c) { el.innerHTML = '<div class="card">Nessun paese.</div>'; return; }
    if (AP.uiExt && AP.uiExt.capo && AP.uiExt.capo[ui.tab]) { el.innerHTML = AP.uiExt.capo[ui.tab](c, state); bindPanel(); return; }
    switch (ui.tab) {
      case 'panoramica': el.innerHTML = capoPanoramica(c); break;
      case 'economia': el.innerHTML = capoEconomia(c); break;
      case 'tasse': el.innerHTML = capoTasse(c); break;
      case 'societa': el.innerHTML = capoSocieta(c); break;
      case 'leggi': el.innerHTML = capoLeggi(c); break;
      case 'esteri': el.innerHTML = capoEsteri(c); break;
      case 'difesa': el.innerHTML = capoDifesa(c); break;
      case 'turismo': el.innerHTML = capoTurismo(c); break;
      case 'patrimonio': el.innerHTML = patrimonioComune(c); break;
      case 'classifica': el.innerHTML = classificaComune(c); break;
    }
    bindPanel();
  }

  function chartSvg(hist, color) {
    if (!hist || !hist.length) return '';
    const w = 400, h = 110, n = hist.length;
    const min = Math.min.apply(null, hist), max = Math.max.apply(null, hist);
    const span = (max - min) || 1;
    let d = '';
    for (let i = 0; i < n; i++) {
      const x = i / Math.max(1, n - 1) * w;
      const y = h - 8 - ((hist[i] - min) / span) * (h - 20);
      d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<path d="' + d + '" fill="none" stroke="' + (color || '#4da3ff') + '" stroke-width="2"/>' +
      '<text x="6" y="12" fill="#8ea3c4" font-size="10">' + U.nfmt(max, max > 100 ? 0 : 1) + '</text>' +
      '<text x="6" y="' + (h - 4) + '" fill="#8ea3c4" font-size="10">' + U.nfmt(min, max > 100 ? 0 : 1) + '</text></svg>';
  }

  function capoPanoramica(c) {
    if (!state.player.inPower) {
      return '<div class="card"><h3>Sei all\'opposizione</h3>' +
        '<p>Hai perso il potere. Il governo di ' + esc(c.name) + ' è guidato da <b>' + esc(c.leader.name) + '</b> (' + esc(c.parties[c.incumbentParty].name) + ').</p>' +
        '<p>Puoi cercare di riconquistare il potere con le elezioni, oppure dedicarti al patrimonio personale.</p>' +
        '<button class="btn btn-primary" data-action="runForOffice">Candidati alle prossime elezioni</button>' +
        '</div>' +
        '<div class="card"><h3>🏢 Acquisisci un\'azienda</h3><div class="chart-lab">Da privato cittadino puoi comprare un\'azienda e diventarne amministratore delegato.</div>' + companyListHtml('acquire') + '</div>' +
        patrimonioComune(c);
    }
    const k = [
      ['Popolarità', U.nfmt(c.approval, 0), toneOf(c.approval, 55, 35)],
      ['Stabilità', U.nfmt(c.stability, 0), toneOf(c.stability, 60, 40)],
      ['PIL', U.moneyShort(c.gdp), ''],
      ['Crescita', U.signed(c.growth, 1) + '%', toneOf(c.growth, 2, 0)],
      ['Inflazione', U.pct(c.inflation, 1), toneOf(c.inflation, 3, 6, true)],
      ['Disoccupazione', U.pct(c.unemployment, 1), toneOf(c.unemployment, 6, 12, true)],
      ['Debito/PIL', U.pct(c.debtPct, 0), toneOf(c.debtPct, 70, 120, true)],
      ['Disavanzo/PIL', U.signed(c.deficitPct, 1) + '%', toneOf(c.deficitPct, 3, 6, true)],
      ['Prossime elezioni', U.dateShort(c.electionDate), ''],
      ['Partito di governo', c.parties[c.incumbentParty].short + ' (' + U.nfmt(c.parties[c.incumbentParty].support, 1) + '%)', '']
    ];
    let h = '<div class="kpis">' + k.map(function (x) { return '<div class="kpi ' + x[2] + '"><div class="kpi-k">' + x[0] + '</div><div class="kpi-v">' + x[1] + '</div></div>'; }).join('') + '</div>';
    h += '<div class="two-col">';
    h += '<div class="card"><h3>📈 Andamento del PIL</h3>' + chartSvg(c.gdpHistory, '#4da3ff') + '</div>';
    h += '<div class="card"><h3>👥 Popolarità e stabilità</h3>' + chartSvg(c.approvalHistory, '#4fd18b') + '<div class="chart-lab">Popolarità (verde)</div>' + chartSvg(c.stabilityHistory, '#ffd166') + '<div class="chart-lab">Stabilità (giallo)</div></div>';
    h += '</div>';
    // variazioni ultimo mese
    if (c.prev && c.prev2) {
      const d = function (a, b, dec) { return U.signed(a - b, dec); };
      const items = [
        ['PIL', d(c.prev.gdp, c.prev2.gdp, 1) + ' Mld$', c.prev.gdp >= c.prev2.gdp],
        ['Popolarità', d(c.prev.approval, c.prev2.approval, 1), c.prev.approval >= c.prev2.approval],
        ['Inflazione', d(c.prev.inflation, c.prev2.inflation, 2) + ' pt', c.prev.inflation <= c.prev2.inflation],
        ['Disoccupazione', d(c.prev.unemployment, c.prev2.unemployment, 1) + ' pt', c.prev.unemployment <= c.prev2.unemployment],
        ['Debito/PIL', d(c.prev.debtPct, c.prev2.debtPct, 1) + ' pt', c.prev.debtPct <= c.prev2.debtPct],
        ['Stabilità', d(c.prev.stability, c.prev2.stability, 1), c.prev.stability >= c.prev2.stability]
      ];
      h += '<div class="kpis">' + items.map(function (x) { return '<div class="kpi ' + (x[2] ? 'good' : 'bad') + '"><div class="kpi-k">' + x[0] + ' (mese)</div><div class="kpi-v" style="font-size:15px">' + x[1] + '</div></div>'; }).join('') + '</div>';
    }
    if (c.army.war) {
      h += '<div class="card" style="border-color:#7a3340"><h3 style="color:#ff6b6b">⚔️ Guerra in corso</h3>' +
        '<p>Conflitto contro <b>' + esc(c.army.war.enemy) + '</b>. Punteggio: <b>' + U.nfmt(c.army.war.score, 0) + '</b> (oltre +30 vittoria, sotto -30 sconfitta). Perdite: ' + U.nfmt(c.army.casualties, 0) + '.</p>' +
        '<button class="btn btn-danger" data-action="pace">Chiedi il cessate il fuoco</button></div>';
    }
    h += '<div class="card"><h3>🧭 Spiegazioni: perché cambiano i numeri</h3><ul style="margin:0;padding-left:18px;color:var(--dim);font-size:12.5px">' +
      '<li>Crescita: sale con investimenti in ricerca, istruzione e infrastrutture; scende con tasse alte, debito elevato, guerra e shock energetici.</li>' +
      '<li>Popolarità: scende con inflazione, disoccupazione e tasse; sale con crescita, spesa sanitaria/sociale e riforme gradite.</li>' +
      '<li>Stabilità: crolla con disoccupazione alta, inflazione elevata, guerra, debito fuori controllo. Sotto 14 rischi un colpo di Stato.</li>' +
      '<li>Debito: cresce col disavanzo; cala con l\'inflazione e con la crescita nominale.</li>' +
      '<li>Le elezioni si tengono alla data indicata: se perdi, passi all\'opposizione.</li></ul></div>';
    return h;
  }

  // [resto delle tab del capo, azienda, patrimonio, classifica — aggiunte sotto]
  function capoEconomia(c) {
    let h = '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-k">PIL</div><div class="kpi-v">' + U.moneyShort(c.gdp) + '</div><div class="kpi-d">' + U.nfmt(c.gdpPC, 0) + ' $ pro capite</div></div>' +
      '<div class="kpi ' + toneOf(c.growth, 2, 0) + '"><div class="kpi-k">Crescita</div><div class="kpi-v">' + U.signed(c.growth, 1) + '%</div><div class="kpi-d">potenziale ' + U.signed(c.potentialGrowth, 1) + '%</div></div>' +
      '<div class="kpi ' + toneOf(c.inflation, 3, 6, true) + '"><div class="kpi-k">Inflazione</div><div class="kpi-v">' + U.pct(c.inflation, 1) + '</div><div class="kpi-d">tasso ' + U.pct(c.interestRate, 1) + '</div></div>' +
      '<div class="kpi ' + toneOf(c.unemployment, 6, 12, true) + '"><div class="kpi-k">Disoccupazione</div><div class="kpi-v">' + U.pct(c.unemployment, 1) + '</div><div class="kpi-d">giovanile ' + U.pct(c.youthUnemp, 1) + '</div></div>' +
      '</div>';
    h += '<div class="card"><h3>🏭 Settori: quota del PIL</h3><table><thead><tr><th>Settore</th><th class="num">% PIL</th><th class="num">Valore</th><th style="width:30%">Peso</th></tr></thead><tbody>';
    const idx = c.sectorShare.map(function (v, i) { return i; }).sort(function (a, b) { return c.sectorShare[b] - c.sectorShare[a]; });
    idx.forEach(function (i) {
      const m = D.SECTOR_META[AP.data.sectors[i]];
      h += '<tr><td>' + m.icon + ' ' + m.name + '</td><td class="num">' + U.pct(c.sectorShare[i] * 100, 1) + '</td><td class="num">' + U.moneyShort(c.sectorOut[i]) + '</td><td>' + bar(c.sectorShare[i] * 100, 20, '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="card"><h3>⚡ Energia e ambiente</h3><table><tbody>' +
      '<tr><td>🛢️ Petrolio</td><td class="num">' + U.nfmt(c.energy.mix.oil, 0) + '%</td></tr>' +
      '<tr><td>🔥 Gas</td><td class="num">' + U.nfmt(c.energy.mix.gas, 0) + '%</td></tr>' +
      '<tr><td>⛏️ Carbone</td><td class="num">' + U.nfmt(c.energy.mix.coal, 0) + '%</td></tr>' +
      '<tr><td>☢️ Nucleare</td><td class="num">' + U.nfmt(c.energy.mix.nucl, 1) + '%</td></tr>' +
      '<tr><td>🌞 Rinnovabili</td><td class="num">' + U.nfmt(c.energy.mix.ren, 0) + '%</td></tr>' +
      '<tr><td>Emissioni pro capite</td><td class="num">' + U.nfmt(c.carbon, 1) + ' t CO₂</td></tr>' +
      '</tbody></table><div class="chart-lab">Aumenta la spesa in "Ambiente" o approva la transizione rinnovabile per alzare la quota verde.</div></div>';
    return h;
  }

  function capoTasse(c) {
    let h = '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-k">Entrate</div><div class="kpi-v">' + U.moneyShort(c.revenue) + '</div><div class="kpi-d">' + U.pct(c.revenue / c.gdp * 100, 1) + ' del PIL</div></div>' +
      '<div class="kpi"><div class="kpi-k">Spese</div><div class="kpi-v">' + U.moneyShort(c.spend) + '</div><div class="kpi-d">' + U.pct(c.spend / c.gdp * 100, 1) + ' del PIL</div></div>' +
      '<div class="kpi ' + toneOf(c.deficitPct, 3, 6, true) + '"><div class="kpi-k">Saldo</div><div class="kpi-v">' + U.signed(c.deficit, 1) * -1 + '</div><div class="kpi-d">' + U.signed(-c.deficitPct, 1) + '% PIL</div></div>' +
      '<div class="kpi ' + toneOf(c.debtPct, 70, 120, true) + '"><div class="kpi-k">Debito</div><div class="kpi-v">' + U.moneyShort(c.debt) + '</div><div class="kpi-d">' + U.pct(c.debtPct, 0) + ' del PIL</div></div>' +
      '</div>';
    h += '<div class="card"><h3>💶 Tasse</h3>';
    D.TAXES.forEach(function (t) {
      const rev = E.taxRevenue(c, t.id);
      h += '<div class="row"><div class="r-name">' + t.name + '<div class="r-desc">' + t.desc + '</div></div>' +
        '<input type="range" data-tax="' + t.id + '" min="' + t.min + '" max="' + t.max + '" step="' + (t.step || 0.5) + '" value="' + c.taxes[t.id] + '">' +
        '<div class="r-val">' + U.nfmt(c.taxes[t.id], 1) + '%</div>' +
        '<div class="r-val" style="min-width:88px;color:var(--dim)">' + U.moneyShort(rev) + '</div></div>';
    });
    h += '<div class="chart-lab">Il gettito indicato è annuo stimato. Gettito totale tasse: ' + U.moneyShort(D.TAXES.reduce(function (a, t) { return a + E.taxRevenue(c, t.id); }, 0)) + '.</div></div>';
    h += '<div class="card"><h3>🏛️ Spese pubbliche (% del PIL)</h3>';
    D.SPENDING.forEach(function (s) {
      h += '<div class="row"><div class="r-name">' + s.name + '<div class="r-desc">' + s.desc + '</div></div>' +
        '<input type="range" data-sp="' + s.id + '" min="' + s.min + '" max="' + s.max + '" step="0.1" value="' + c.spending[s.id] + '">' +
        '<div class="r-val">' + U.nfmt(c.spending[s.id], 1) + '%</div></div>';
    });
    h += '<div class="chart-lab">Gli effetti si vedono nei mesi successivi: la ricerca impiega anni a dare frutti.</div></div>';
    return h;
  }

  function capoSocieta(c) {
    const k = [
      ['Popolarità', U.nfmt(c.approval, 0) + '/100', toneOf(c.approval, 55, 35)],
      ['Stabilità', U.nfmt(c.stability, 0) + '/100', toneOf(c.stability, 60, 40)],
      ['Libertà civili', U.nfmt(c.freedom, 0) + '/100', toneOf(c.freedom, 65, 40)],
      ['Sviluppo', U.nfmt(c.dev, 0) + '/100', toneOf(c.dev, 70, 45)],
      ['Povertà', U.pct(c.poverty, 1), toneOf(c.poverty, 4, 10, true)],
      ['Disuguaglianza (Gini)', U.nfmt(c.gini, 1), toneOf(c.gini, 32, 45, true)],
      ['Corruzione (indice)', U.nfmt(c.corruption, 0), toneOf(c.corruption, 60, 40)],
      ['Popolazione', U.nfmt(c.pop, 1) + ' Mln', '']
    ];
    let h = '<div class="kpis">' + k.map(function (x) { return '<div class="kpi ' + x[2] + '"><div class="kpi-k">' + x[0] + '</div><div class="kpi-v">' + x[1] + '</div></div>'; }).join('') + '</div>';
    h += '<div class="card"><h3>👥 Partiti politici</h3><table><thead><tr><th>Partito</th><th>Posizione</th><th class="num">Consenso</th><th style="width:30%"></th></tr></thead><tbody>';
    c.parties.forEach(function (p, i) {
      h += '<tr><td><span class="lg-dot" style="background:' + p.color + '"></span>' + esc(p.name) + (i === c.incumbentParty ? ' <span class="badge">al governo</span>' : '') + '</td><td>' + esc(p.pos) + '</td><td class="num">' + U.nfmt(p.support, 1) + '%</td><td>' + bar(p.support, 50, '') + '</td></tr>';
    });
    h += '</tbody></table><div class="chart-lab">Prossime elezioni: ' + U.dateLong(c.electionDate) + '. Se il tuo partito perde, passi all\'opposizione.</div></div>';
    if (state.elections.length) {
      h += '<div class="card"><h3>🗳️ Ultime elezioni</h3>';
      state.elections.slice(0, 4).forEach(function (e) {
        h += '<div class="row"><div class="r-name">' + esc(e.country) + '<div class="r-desc">' + U.dateStr(e.date) + '</div></div><div class="r-val" style="min-width:auto;font-weight:500">' + e.results.map(function (r) { return esc(r.short) + ' ' + U.nfmt(r.pct, 1) + '%'; }).join(' · ') + '</div></div>';
      });
      h += '</div>';
    }
    h += '<div class="card"><h3>📰 Perché i numeri cambiano</h3><ul style="margin:0;padding-left:18px;color:var(--dim);font-size:12.5px">' +
      '<li><b>Povertà</b> scende con welfare generoso e bassa disoccupazione; sale con inflazione.</li>' +
      '<li><b>Gini</b> scende con welfare, istruzione gratuita, patrimoniale; sale con tasse basse ai ricchi.</li>' +
      '<li><b>Libertà</b> scende con la sorveglianza di massa; sale con diritti civili e cannabis legale.</li>' +
      '<li><b>Stabilità</b> dipende da popolarità, disoccupazione, ordine pubblico.</li></ul></div>';
    return h;
  }

  function capoLeggi(c) {
    c.laws = c.laws || {};
    let h = '<div class="card"><h3>⚖️ Riforme</h3><div class="chart-lab">Per approvare una riforma serve la maggioranza in Parlamento (governo + popolarità). Se il voto non passa, la riforma viene bocciata.</div>';
    D.LAWS.forEach(function (l) {
      const on = !!c.laws[l.id];
      const votes = A.parliamentVote ? A.parliamentVote(c, l, true) : null;
      h += '<div class="row"><div class="r-name">' + esc(l.name) + '<div class="r-desc">' + esc(l.desc) + '</div></div>' +
        '<button class="btn btn-sm ' + (on ? 'btn-primary' : '') + '" data-law="' + l.id + '">' + (on ? '✔ In vigore · abroga' : 'Approva') + '</button></div>';
    });
    h += '</div>';
    return h;
  }

  function capoEsteri(c) {
    const ids = Object.keys(state.countries).filter(function (x) { return x !== c.id; });
    const rows = ids.map(function (id) { return { id: id, name: state.countries[id].name, rel: E.getRelation(state, c.id, id), ai: false }; })
      .concat(Object.keys(state.aiCountries).map(function (id) { return { id: id, name: state.aiCountries[id].name, rel: E.getRelation(state, c.id, id), ai: true }; }))
      .sort(function (a, b) { return b.rel - a.rel; });
    let h = '<div class="card"><h3>🌍 Relazioni internazionali</h3><div class="chart-lab">Seleziona un paese per le azioni diplomatiche. Le relazioni cambiano nel tempo e con le tue mosse.</div>';
    rows.forEach(function (r) {
      const cls = r.rel > 30 ? 'good' : (r.rel < -20 ? 'bad' : 'warn');
      h += '<div class="row"><div class="r-name">' + esc(r.name) + (r.ai ? ' <span class="badge">IA</span>' : '') + '</div><div class="r-val" style="min-width:44px">' + r.rel.toFixed(0) + '</div><div style="flex:1.2">' + bar((r.rel + 100) / 2, 100, cls) + '</div></div>';
    });
    h += '</div>';
    // organizzazioni
    h += '<div class="card"><h3>🏛️ Organizzazioni</h3>';
    Object.keys(state.orgs).forEach(function (k) {
      const o = state.orgs[k];
      const inside = o.members.indexOf(c.id) >= 0;
      h += '<div class="row"><div class="r-name">' + esc(o.name) + ' <span class="badge">' + (inside ? 'membro' : 'non membro') + '</span></div><div class="r-val" style="font-weight:500;min-width:auto">' + o.members.length + ' paesi</div></div>';
    });
    h += '</div>';
    return h;
  }

  function capoDifesa(c) {
    const a = c.army;
    let h = '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-k">Forze armate</div><div class="kpi-v">' + U.nfmt(a.size, 1) + '</div><div class="kpi-d">potenza relativa</div></div>' +
      '<div class="kpi ' + toneOf(a.readiness, 70, 40) + '"><div class="kpi-k">Prontezza</div><div class="kpi-v">' + U.nfmt(a.readiness, 0) + '%</div></div>' +
      '<div class="kpi"><div class="kpi-k">Tecnologia</div><div class="kpi-v">' + U.nfmt(a.tech, 0) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Spesa difesa</div><div class="kpi-v">' + U.pct(c.spending.difesa, 1) + '</div><div class="kpi-d">del PIL</div></div>' +
      '</div>';
    h += '<div class="card"><h3>🛡️ Stato delle forze armate</h3>' +
      '<div class="row"><div class="r-name">Arsenale nucleare</div><div class="r-val">' + (a.nuclear ? 'Sì' : 'No') + '</div></div>' +
      '<div class="row"><div class="r-name">Perdite cumulate</div><div class="r-val">' + U.nfmt(a.casualties, 0) + '</div></div>' +
      '<div class="row"><div class="r-name">Guerra in corso</div><div class="r-val">' + (a.war ? esc(a.war.enemy) : 'Nessuna') + '</div></div>' +
      '<div class="chart-lab">La spesa per la difesa si gestisce nella scheda "Tasse e bilancio". Le riforme militari sono nella scheda "Leggi".</div></div>';
    if (a.war) {
      h += '<div class="card" style="border-color:#7a3340"><h3 style="color:#ff6b6b">⚔️ Fronte</h3>' +
        '<p>Punteggio del conflitto: <b>' + U.nfmt(a.war.score, 0) + '</b>. Vittoria sopra +30, sconfitta sotto -30.</p>' +
        bar(a.war.score + 30, 60, 'good') +
        '<div class="cc-actions"><button class="btn btn-sm btn-danger" data-action="pace">Cessate il fuoco</button></div></div>';
    }
    return h;
  }

  function capoTurismo(c) {
    const t = c.tourism;
    let h = '<div class="kpis">' +
      '<div class="kpi ' + toneOf(c._appeal, 60, 40) + '"><div class="kpi-k">Attrattiva</div><div class="kpi-v">' + U.nfmt(c._appeal, 0) + '/100</div></div>' +
      '<div class="kpi"><div class="kpi-k">Arrivi</div><div class="kpi-v">' + U.nfmt(t.arrivals, 1) + ' Mln</div></div>' +
      '<div class="kpi"><div class="kpi-k">Ricavi</div><div class="kpi-v">' + U.moneyShort(t.revenue) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Spesa cultura</div><div class="kpi-v">' + U.pct(c.spending.cultura, 1) + '</div><div class="kpi-d">del PIL</div></div>' +
      '</div>';
    h += '<div class="card"><h3>🏨 Turismo</h3><div class="chart-lab">L\'attrattiva dipende da sviluppo, cultura, infrastrutture, stabilità, libertà, inflazione, sicurezza. Puoi agire su spesa culturale, infrastrutture e ambiente.</div>' +
      '<div class="row"><div class="r-name">Attrattiva</div><div style="flex:1.5">' + bar(c._appeal, 100, toneOf(c._appeal, 60, 40)) + '</div></div>' +
      '<div class="row"><div class="r-name">Arrivi annui</div><div class="r-val">' + U.nfmt(t.arrivals, 1) + ' Mln</div></div>' +
      '<div class="row"><div class="r-name">Ricavi annui</div><div class="r-val">' + U.moneyShort(t.revenue) + '</div></div></div>';
    return h;
  }

  // ---------------- CEO ----------------
  function renderCeo(el) {
    const p = state.player;
    const co = p.companyId ? state.companies[p.companyId] : null;
    switch (ui.tab) {
      case 'panoramica': el.innerHTML = ceoPanoramica(co); break;
      case 'azienda': el.innerHTML = ceoAzienda(co); break;
      case 'mercato': el.innerHTML = ceoMercato(co); break;
      case 'carriera': el.innerHTML = ceoCarriera(co); break;
      case 'patrimonio': el.innerHTML = patrimonioComune(null); break;
      case 'paesi': el.innerHTML = capoPanoramicaForCeo(); break;
      case 'classifica': el.innerHTML = classificaComune(null); break;
    }
    bindPanel();
  }

  function ceoPanoramica(co) {
    const p = state.player;
    if (!co) {
      return '<div class="card"><h3>Nessuna azienda</h3><p>Non guidi più alcuna azienda. Puoi acquisirne una dal mercato o candidarti alla guida del paese.</p>' +
        '<button class="btn btn-primary" data-action="runForOffice">Candidati alla guida del paese</button></div><div class="card"><h3>Acquisisci un\'azienda</h3>' + companyListHtml('acquire') + '</div>';
    }
    const k = [
      ['Fatturato', U.moneyShort(co.revenue), ''],
      ['Profitto', U.moneyShort(co.profit), toneOf(co.profit, 0, -1)],
      ['Margine', U.pct(co.margin * 100, 1), toneOf(co.margin, 0.08, 0)],
      ['Quota di mercato', U.nfmt(co.share * 100, 1) + '%', ''],
      ['Capitale', U.moneyShort(co.cash), ''],
      ['Debito', U.moneyShort(co.debt), ''],
      ['Tecnologia', U.nfmt(co.tech, 0) + '/100', ''],
      ['Brand', U.nfmt(co.brand, 0) + '/100', '']
    ];
    let h = '<div class="kpis">' + k.map(function (x) { return '<div class="kpi ' + x[2] + '"><div class="kpi-k">' + x[0] + '</div><div class="kpi-v">' + x[1] + '</div></div>'; }).join('') + '</div>';
    h += '<div class="card"><h3>🏢 ' + esc(co.name) + '</h3>' +
      '<div class="row"><div class="r-name">Paese</div><div class="r-val" style="font-weight:500">' + esc((state.countries[co.countryId] || {}).name || co.countryId) + '</div></div>' +
      '<div class="row"><div class="r-name">Settore</div><div class="r-val" style="font-weight:500">' + esc(D.SECTOR_META[co.sector] ? D.SECTOR_META[co.sector].name : co.sector) + '</div></div>' +
      '<div class="row"><div class="r-name">Livello di prezzo</div><div class="r-val" style="font-weight:500">' + (co.priceLevel > 0.3 ? 'Premium' : co.priceLevel < -0.3 ? 'Economico' : 'Medio') + '</div></div>' +
      '<div class="row"><div class="r-name">Quotata in borsa</div><div class="r-val" style="font-weight:500">' + (co.listed ? 'Sì · ' + U.nfmt(co.stockPrice, 2) + ' $' : 'No') + '</div></div>' +
      '<div class="row"><div class="r-name">Salario annuo</div><div class="r-val">' + U.money(p.salary) + '</div></div></div>';
    h += '<div class="card"><h3>💡 Come far crescere l\'azienda</h3><ul style="margin:0;padding-left:18px;color:var(--dim);font-size:12.5px">' +
      '<li>Aumenta <b>R&S</b> per tecnologia e innovazione; <b>marketing</b> per brand e quota.</li>' +
      '<li>Prezzo <b>economico</b> strappa quote ma riduce margine; <b>premium</b> alza il margine ma erode la quota.</li>' +
      '<li><b>Espanditi</b> per aumentare la quota (costa liquidità), <b>ridimensionati</b> per fare cassa.</li>' +
      '<li>Se la liquidità è negativa e il debito supera 3 volte il fatturato per alcuni mesi, si va in bancarotta.</li></ul></div>';
    return h;
  }

  function ceoAzienda(co) {
    if (!co) return '<div class="card">Nessuna azienda.</div>';
    let h = '<div class="card"><h3>🎛️ Decisioni aziendali</h3>';
    h += '<div class="row"><div class="r-name">Livello di prezzo</div><input type="range" data-ceo="price" min="-1" max="1" step="0.1" value="' + co.priceLevel + '"><div class="r-val">' + (co.priceLevel > 0.3 ? 'Premium' : co.priceLevel < -0.3 ? 'Economico' : 'Medio') + '</div></div>';
    h += '<div class="row"><div class="r-name">R&S (% fatturato)</div><input type="range" data-ceo="rd" min="0" max="10" step="0.5" value="' + co.rd + '"><div class="r-val">' + U.nfmt(co.rd, 1) + '%</div></div>';
    h += '<div class="row"><div class="r-name">Marketing (% fatturato)</div><input type="range" data-ceo="marketing" min="0" max="10" step="0.5" value="' + co.marketing + '"><div class="r-val">' + U.nfmt(co.marketing, 1) + '%</div></div>';
    h += '</div>';
    h += '<div class="card"><h3>⚙️ Azioni</h3><div class="cc-actions">' +
      '<button class="btn btn-sm" data-ceoact="expand">Espandi (quota +12%)</button>' +
      '<button class="btn btn-sm" data-ceoact="cut">Ridimensiona (cassa +)</button>' +
      '<button class="btn btn-sm" data-ceoact="loan">Nuovo finanziamento</button>' +
      '<button class="btn btn-sm" data-ceoact="repay">Rimborsa debito</button>' +
      '<button class="btn btn-sm" data-ceoact="dividend">Dividendi</button>' +
      '<button class="btn btn-sm" data-ceoact="foundation">Fonda una fondazione (5 M$)</button>' +
      '<button class="btn btn-sm" data-ceoact="buyShares">Compra azioni (3 M$)</button>' +
      '<button class="btn btn-sm" data-ceoact="buyBond">Compra obbligazioni (2 M$)</button>' +
      '</div></div>';
    h += '<div class="card"><h3>📊 Risultati</h3><table><tbody>' +
      '<tr><td>Fatturato</td><td class="num">' + U.moneyShort(co.revenue) + '</td></tr>' +
      '<tr><td>Costi</td><td class="num">' + U.moneyShort(co.costs) + '</td></tr>' +
      '<tr><td>Spesa R&S</td><td class="num">' + U.moneyShort(co.rdSpend || 0) + '</td></tr>' +
      '<tr><td>Spesa marketing</td><td class="num">' + U.moneyShort(co.mktSpend || 0) + '</td></tr>' +
      '<tr><td>Interessi passivi</td><td class="num">' + U.moneyShort(co.interest || 0) + '</td></tr>' +
      '<tr><td><b>Profitto</b></td><td class="num"><b>' + U.moneyShort(co.profit) + '</b></td></tr>' +
      '<tr><td>Dipendenti</td><td class="num">' + U.nfmt(co.employees, 0) + '</td></tr>' +
      '</tbody></table></div>';
    return h;
  }

  function ceoMercato(co) {
    let h = '<div class="card"><h3>🏁 Concorrenti nel settore</h3>';
    if (co) {
      const comps = Object.keys(state.companies).map(function (id) { return state.companies[id]; })
        .filter(function (x) { return x.id !== co.id && x.countryId === co.countryId && x.sectorIdx === co.sectorIdx; })
        .sort(function (a, b) { return b.share - a.share; });
      h += '<div class="row"><div class="r-name"><b>' + esc(co.name) + '</b> (tu)</div><div class="r-val">' + U.nfmt(co.share * 100, 1) + '%</div><div style="flex:1.2">' + bar(co.share * 100, 60, 'good') + '</div></div>';
      if (!comps.length) h += '<div class="chart-lab">Nessun concorrente diretto in questo paese.</div>';
      comps.forEach(function (x) {
        h += '<div class="row"><div class="r-name">' + esc(x.name) + '</div><div class="r-val">' + U.nfmt(x.share * 100, 1) + '%</div><div style="flex:1.2">' + bar(x.share * 100, 60, '') + '</div></div>';
      });
    }
    h += '</div>';
    h += '<div class="card"><h3>🌐 Mercato del lavoro</h3>' + (co ? '<div class="row"><div class="r-name">Paese</div><div class="r-val" style="font-weight:500">' + esc(state.countries[co.countryId].name) + '</div></div>' +
      '<div class="row"><div class="r-name">Disoccupazione</div><div class="r-val">' + U.pct(state.countries[co.countryId].unemployment, 1) + '</div></div>' +
      '<div class="row"><div class="r-name">Crescita PIL</div><div class="r-val">' + U.signed(state.countries[co.countryId].growth, 1) + '%</div></div>' : '') + '</div>';
    h += '<div class="card"><h3>🏢 Acquisisci un\'azienda</h3>' + companyListHtml('acquire') + '</div>';
    return h;
  }

  function ceoCarriera(co) {
    const p = state.player;
    let h = '<div class="card"><h3>🎯 Carriera</h3>' +
      '<div class="row"><div class="r-name">Ruolo attuale</div><div class="r-val" style="font-weight:500">Amministratore delegato</div></div>' +
      '<div class="row"><div class="r-name">Patrimonio personale</div><div class="r-val">' + U.money(p.wealth) + '</div></div>' +
      '<div class="row"><div class="r-name">Fondazione</div><div class="r-val" style="font-weight:500">' + (p.foundation ? esc(p.foundation.name) + ' (influenza ' + p.foundation.influence + ')' : 'Nessuna') + '</div></div>' +
      '<div class="chart-lab">Da CEO puoi candidarti alla guida del paese: se vinci diventi Capo di Stato (lasciando l\'azienda).</div>' +
      '<div class="cc-actions"><button class="btn btn-primary" data-action="runForOffice">Candidati alla guida di ' + esc((state.countries[p.countryId] || {}).name || '') + '</button></div></div>';
    h += '<div class="card"><h3>🏆 Classifica dei patrimoni</h3>' + wealthRanking() + '</div>';
    return h;
  }

  function capoPanoramicaForCeo() {
    const ids = Object.keys(state.countries);
    let h = '<div class="card"><h3>🌍 Paesi</h3><div class="chart-lab">Panoramica dei paesi giocabili. Seleziona un paese sulla mappa per i dettagli.</div><table><thead><tr><th>Paese</th><th class="num">PIL</th><th class="num">Crescita</th><th class="num">Pop.</th><th class="num">Stab.</th></tr></thead><tbody>';
    ids.map(function (id) { return state.countries[id]; }).sort(function (a, b) { return b.gdp - a.gdp; }).forEach(function (c) {
      h += '<tr><td>' + esc(c.name) + '</td><td class="num">' + U.moneyShort(c.gdp) + '</td><td class="num">' + U.signed(c.growth, 1) + '%</td><td class="num">' + U.nfmt(c.approval, 0) + '</td><td class="num">' + U.nfmt(c.stability, 0) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  function companyListHtml(mode) {
    const list = Object.keys(state.companies).map(function (id) { return state.companies[id]; })
      .sort(function (a, b) { return (a.revenue + a.debt) - (b.revenue + b.debt); }).slice(0, 25);
    let h = '<table><thead><tr><th>Azienda</th><th>Paese</th><th>Settore</th><th class="num">Fatturato</th><th class="num">Quota</th><th></th></tr></thead><tbody>';
    list.forEach(function (co) {
      const price = (co.revenue * 0.5 + co.debt * 0.4) * 1000;
      h += '<tr><td>' + esc(co.name) + '</td><td>' + esc((state.countries[co.countryId] || {}).name || co.countryId) + '</td><td>' + esc(D.SECTOR_META[co.sector] ? D.SECTOR_META[co.sector].name : co.sector) + '</td><td class="num">' + U.moneyShort(co.revenue) + '</td><td class="num">' + U.nfmt(co.share * 100, 1) + '%</td>' +
        '<td><button class="btn btn-sm" data-acquire="' + co.id + '">Acquista · ' + U.money(price) + '</button></td></tr>';
    });
    h += '</tbody></table>';
    return h;
  }

  // ---------------- PATRIMONIO e CLASSIFICHE ----------------
  function patrimonioComune(c) {
    const p = state.player;
    let h = '<div class="kpis">' +
      '<div class="kpi"><div class="kpi-k">Patrimonio</div><div class="kpi-v">' + U.money(p.wealth) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Salario annuo</div><div class="kpi-v">' + U.money(p.salary) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Prestigio</div><div class="kpi-v">' + U.nfmt(p.luxury || 0, 0) + '</div></div>' +
      '<div class="kpi"><div class="kpi-k">Influenza</div><div class="kpi-v">' + (p.foundation ? U.nfmt(p.foundation.influence, 0) : '0') + '</div></div>' +
      '</div>';
    h += '<div class="card"><h3>💎 Beni di lusso</h3>';
    A.LUXURY.forEach(function (x) {
      h += '<div class="row"><div class="r-name">' + esc(x.name) + '<div class="r-desc">Costo ' + U.money(x.cost) + ' · prestigio +' + x.prestige + '</div></div><button class="btn btn-sm" data-lux="' + x.id + '">Compra</button></div>';
    });
    h += '</div>';
    if (p.assets && p.assets.length) {
      h += '<div class="card"><h3>📦 I tuoi beni</h3>';
      p.assets.forEach(function (a, i) {
        h += '<div class="row"><div class="r-name">' + esc(a.name) + '<div class="r-desc">' + a.type + ' · valore ' + U.money(a.value) + '</div></div><button class="btn btn-sm" data-sell="' + i + '">Vendi (85%)</button></div>';
      });
      h += '</div>';
    }
    h += '<div class="card"><h3>🏛️ Fondazione</h3>' +
      (p.foundation ? '<div class="row"><div class="r-name">' + esc(p.foundation.name) + '</div><div class="r-val">' + U.money(p.foundation.value) + '</div></div><div class="chart-lab">Influenza: ' + p.foundation.influence + '. Aumenta le chance di vincere le elezioni.</div>'
        : '<div class="chart-lab">Crea una fondazione (5 M$) per aumentare la tua influenza politica.</div>') +
      '<div class="cc-actions">' + (p.foundation ? '<button class="btn btn-sm" data-found="1">Aumenta donazione (+5 M$)</button>' : '<button class="btn btn-primary" data-found="1">Fonda una fondazione (5 M$)</button>') + '</div></div>';
    if (p.role === 'capo' && state.countries[p.countryId]) {
      const c = state.countries[p.countryId];
      h += '<div class="card"><h3>🏛️ Politica</h3>' +
        '<div class="row"><div class="r-name">In carica</div><div class="r-val">' + (p.inPower ? 'Sì' : 'No') + '</div></div>' +
        '<div class="row"><div class="r-name">Prossime elezioni</div><div class="r-val">' + U.dateLong(c.electionDate) + '</div></div>' +
        '<div class="chart-lab">Usa la tua ricchezza per finanziare il tuo partito: +consenso immediato (costa 2% del patrimonio).</div>' +
        '<div class="cc-actions"><button class="btn btn-sm" data-action="fundParty">Finanzia il tuo partito (2% del patrimonio)</button></div></div>';
    }
    return h;
  }

  function wealthRanking() {
    const p = state.player;
    const list = [{ name: p.name, w: p.wealth, you: true }];
    // alcuni magnati fittizi
    const names = ['A. Montecristo', 'E. Vantini', 'K. Lindholm', 'R. Okafor', 'M. Tanaka', 'S. Al-Farisi', 'D. Cardenas', 'L. Petrov', 'C. Wu', 'H. Goldberg', 'B. Ferreira', 'N. Ivanova'];
    let seed = 777;
    names.forEach(function (n, i) {
      const w = Math.pow(1.35, 8 - i) * (30 + (state.worldGdp % 17)) + (state.oilPrice - 60) * 1.2;
      list.push({ name: n, w: Math.max(0.5, w) });
    });
    list.sort(function (a, b) { return b.w - a.w; });
    let h = '<table><thead><tr><th class="num">#</th><th>Persona</th><th class="num">Patrimonio</th></tr></thead><tbody>';
    list.forEach(function (x, i) {
      h += '<tr' + (x.you ? ' style="color:#ffd166;font-weight:700"' : '') + '><td class="num">' + (i + 1) + '</td><td>' + esc(x.name) + (x.you ? ' (tu)' : '') + '</td><td class="num">' + U.money(x.w) + '</td></tr>';
    });
    h += '</tbody></table>';
    return h;
  }

  function classificaComune() {
    let h = '<div class="card"><h3>🌍 Classifica delle economie</h3><table><thead><tr><th>#</th><th>Paese</th><th class="num">PIL</th><th class="num">Crescita</th><th class="num">Debito/PIL</th><th class="num">Popolarità</th></tr></thead><tbody>';
    const arr = Object.keys(state.countries).map(function (id) { return state.countries[id]; }).sort(function (a, b) { return b.gdp - a.gdp; });
    arr.forEach(function (c, i) {
      h += '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(c.name) + '</td><td class="num">' + U.moneyShort(c.gdp) + '</td><td class="num">' + U.signed(c.growth, 1) + '%</td><td class="num">' + U.pct(c.debtPct, 0) + '</td><td class="num">' + U.nfmt(c.approval, 0) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="card"><h3>🏆 Classifica delle aziende</h3><table><thead><tr><th>#</th><th>Azienda</th><th>Paese</th><th>Settore</th><th class="num">Fatturato</th><th class="num">Quota</th></tr></thead><tbody>';
    Object.keys(state.companies).map(function (id) { return state.companies[id]; }).sort(function (a, b) { return b.revenue - a.revenue; }).slice(0, 25).forEach(function (co, i) {
      h += '<tr' + (co.player ? ' style="color:#ffd166;font-weight:700"' : '') + '><td class="num">' + (i + 1) + '</td><td>' + esc(co.name) + (co.player ? ' (tu)' : '') + '</td><td>' + esc((state.countries[co.countryId] || {}).name || co.countryId) + '</td><td>' + esc(D.SECTOR_META[co.sector] ? D.SECTOR_META[co.sector].name : '') + '</td><td class="num">' + U.moneyShort(co.revenue) + '</td><td class="num">' + U.nfmt(co.share * 100, 1) + '%</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<div class="card"><h3>🌍 Classifica turismo</h3><table><thead><tr><th>#</th><th>Paese</th><th class="num">Attrattiva</th><th class="num">Arrivi</th><th class="num">Ricavi</th></tr></thead><tbody>';
    Object.keys(state.countries).map(function (id) { return state.countries[id]; }).sort(function (a, b) { return b._appeal - a._appeal; }).slice(0, 15).forEach(function (c, i) {
      h += '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(c.name) + '</td><td class="num">' + U.nfmt(c._appeal, 0) + '</td><td class="num">' + U.nfmt(c.tourism.arrivals, 1) + ' Mln</td><td class="num">' + U.moneyShort(c.tourism.revenue) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  // ============================================================
  //  EVENTI DEL PANNELLO
  // ============================================================
  function bindPanel() {
    const el = $('panel');
    if (AP.uiExt && AP.uiExt.bind) AP.uiExt.bind(el, state);
    el.querySelectorAll('[data-tax]').forEach(function (r) {
      r.addEventListener('input', function () { const lab = r.parentNode.querySelector('.r-val'); if (lab) lab.textContent = U.nfmt(+r.value, 1) + '%'; });
      r.addEventListener('change', function () {
        const msg = A.setTax(state, r.dataset.tax, +r.value);
        state.player.turn++;
        renderAll(); toast(msg);
      });
    });
    el.querySelectorAll('[data-sp]').forEach(function (r) {
      r.addEventListener('input', function () { const lab = r.parentNode.querySelector('.r-val'); if (lab) lab.textContent = U.nfmt(+r.value, 1) + '%'; });
      r.addEventListener('change', function () {
        const msg = A.setSpending(state, r.dataset.sp, +r.value);
        state.player.turn++;
        renderAll(); toast(msg);
      });
    });
    el.querySelectorAll('[data-law]').forEach(function (b) {
      b.addEventListener('click', function () { const msg = A.toggleLaw(state, b.dataset.law); renderAll(); toast(msg); });
    });
    el.querySelectorAll('[data-ceo]').forEach(function (r) {
      r.addEventListener('input', function () { const lab = r.parentNode.querySelector('.r-val'); if (lab) lab.textContent = r.dataset.ceo === 'price' ? (r.value > 0.3 ? 'Premium' : r.value < -0.3 ? 'Economico' : 'Medio') : U.nfmt(+r.value, 1) + '%'; });
      r.addEventListener('change', function () { const msg = A.ceoAction(state, r.dataset.ceo, +r.value); renderAll(); toast(msg); });
    });
    el.querySelectorAll('[data-ceoact]').forEach(function (b) {
      b.addEventListener('click', function () { const msg = A.ceoAction(state, b.dataset.ceoact); renderAll(); toast(msg); });
    });
    el.querySelectorAll('[data-lux]').forEach(function (b) {
      b.addEventListener('click', function () { const msg = A.buyLuxury(state, b.dataset.lux); renderAll(); toast(msg); });
    });
    el.querySelectorAll('[data-sell]').forEach(function (b) {
      b.addEventListener('click', function () { const msg = A.sellLuxury(state, +b.dataset.sell); renderAll(); toast(msg); });
    });
    el.querySelectorAll('[data-found]').forEach(function (b) {
      b.addEventListener('click', function () {
        const p = state.player;
        if (p.wealth < 5) { toast('Servono 5 M$.'); return; }
        p.wealth -= 5;
        p.foundation = p.foundation || { name: 'Fondazione ' + p.name.split(' ')[0], value: 0, influence: 0 };
        p.foundation.value += 5; p.foundation.influence += 15;
        renderAll(); toast('Fondazione rafforzata: influenza ' + p.foundation.influence + '.');
      });
    });
    el.querySelectorAll('[data-acquire]').forEach(function (b) {
      b.addEventListener('click', function () { const msg = A.acquireCompany(state, b.dataset.acquire); renderAll(); toast(msg); });
    });
    el.querySelectorAll('[data-action]').forEach(function (b) {
      b.addEventListener('click', function () {
        const act = b.dataset.action;
        if (act === 'runForOffice') { const msg = A.runForOffice(state); renderAll(); toast(msg); }
        if (act === 'pace') { const c = E.getPlayerCountry(state); if (c) { const msg = A.diplomacy(state, 'pace'); renderAll(); toast(msg); } }
        if (act === 'fundParty') {
          const p = state.player; const c = E.getPlayerCountry(state);
          if (!c) return;
          if (p.wealth < 0.5) { toast('Patrimonio insufficiente.'); return; }
          const amt = p.wealth * 0.02; p.wealth -= amt;
          c.approval = U.clamp(c.approval + 2 + Math.min(5, amt * 0.5), 3, 95);
          c.parties[c.incumbentParty].support = Math.min(80, c.parties[c.incumbentParty].support + 2);
          renderAll(); toast('Partito finanziato con ' + U.money(amt) + ': consenso in crescita.');
        }
      });
    });
  }

  // delegazione per le azioni diplomatiche nella scheda paese
  document.addEventListener('click', function (e) {
    const dl = e.target.closest ? e.target.closest('[data-diplo]') : null;
    if (dl && AP.actions.diploAction) {
      const arg = dl.dataset.arg || (dl.dataset.kind || undefined);
      const msg = A.diploAction(state, dl.dataset.diplo, dl.dataset.id || dl.dataset.org || null, arg);
      renderAll(); toast(msg);
      return;
    }
    const wb = e.target.closest ? e.target.closest('[data-waract]') : null;
    if (wb && AP.actions.warAction) {
      const msg = A.warAction(state, wb.dataset.waract, { unit: +wb.dataset.unit, front: +wb.dataset.front });
      renderAll(); toast(msg);
      return;
    }
    const b = e.target.closest ? e.target.closest('[data-dip]') : null;
    if (b) {
      const msg = A.diplomacy(state, b.dataset.dip, b.dataset.id);
      renderAll(); toast(msg);
    }
    const t = e.target.closest ? e.target.closest('.tab') : null;
    if (t) { ui.tab = t.dataset.tab; renderAll(); }
    const sp = e.target.closest ? e.target.closest('.spd') : null;
    if (sp) { state.speed = +sp.dataset.speed; renderAll(); }
  });

  function renderNews() {
    const list = $('newsList');
    if (!list) return;
    list.innerHTML = state.news.map(function (n) {
      return '<div class="news-item ' + n.tone + '"><span class="n-tone"></span><span class="n-date">' + U.dateStr(n.date) + '</span><div class="n-title">' + esc(n.title) + '</div><div class="n-body">' + esc(n.body) + '</div></div>';
    }).join('') || '<div class="chart-lab">Nessuna notizia.</div>';
  }

  // ============================================================
  //  SCELTE / EVENTI
  // ============================================================
  function checkChoice() {
    const m = $('choiceModal');
    if (!state.choices) { m.style.display = 'none'; return; }
    const ch = state.choices;
    $('choiceTitle').textContent = ch.title;
    $('choiceBody').textContent = ch.body;
    $('choiceOptions').innerHTML = '';
    ch.options.forEach(function (o) {
      const b = document.createElement('button');
      b.className = 'choice-btn';
      b.textContent = o.label;
      b.addEventListener('click', function () {
        const res = o.apply(state);
        state.choices = null;
        m.style.display = 'none';
        if (res) toast(res);
        renderAll();
      });
      $('choiceOptions').appendChild(b);
    });
    m.style.display = 'flex';
  }

  // ============================================================
  //  TEMPO
  // ============================================================
  function loop() {
    if (!state) return;
    if (state.speed > 0 && !state.choices) {
      const now = performance.now();
      const dt = now - (ui.lastTick || now);
      ui.lastTick = now;
      ui.acc += dt;
      const step = SPEEDS[state.speed] || 400;
      let steps = 0;
      while (ui.acc >= step && steps < 30 && !state.choices) {
        ui.acc -= step; steps++;
        E.tick(state);
      }
      if (steps) { renderAll(); scheduleSave(); }
    } else { ui.lastTick = performance.now(); }
    ui.timer = requestAnimationFrame(loop);
  }

  function advanceMonth() {
    if (!state || state.choices) return;
    const targetDay = state.day + 30;
    let guard = 0;
    while (state.day < targetDay && !state.choices && guard++ < 40) E.tick(state);
    renderAll(); scheduleSave();
  }

  // ============================================================
  //  SALVATAGGIO
  // ============================================================
  const SAVE_KEY = 'atlante_potere_save_v1';
  let saveTimer = null;
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 1500); }
  function saveNow() {
    if (!state) return;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* quota */ }
  }
  function loadSave() {
    try { const s = localStorage.getItem(SAVE_KEY); if (!s) return null; return JSON.parse(s); } catch (e) { return null; }
  }

  // ============================================================
  //  AVVIO
  // ============================================================
  function fillStart() {
    const cSel = $('pickCountry');
    cSel.innerHTML = AP.data.countries.filter(function (c) { return c.playable; })
      .sort(function (a, b) { return b.gdp - a.gdp; })
      .map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + ' — PIL ' + U.moneyShort(c.gdp) + ' — pop. ' + U.nfmt(c.pop, 1) + ' Mln</option>'; }).join('');
    cSel.value = 'IT';
    // aziende: le più grandi in ciascun paese
    const coSel = $('pickCompany');
    const all = [];
    // usa una partita temporanea per generare le aziende (deterministiche)
    const tmp = E.newGame({ countryId: 'IT', role: 'capo', seed: 1, difficulty: 'normale' });
    Object.keys(tmp.companies).forEach(function (id) { all.push(tmp.companies[id]); });
    all.sort(function (a, b) { return b.revenue - a.revenue; });
    window.__tmpCompanies = all;
    coSel.innerHTML = all.slice(0, 80).map(function (co) {
      return '<option value="' + co.id + '">' + esc(co.name) + ' — ' + esc((tmp.countries[co.countryId] || {}).name || co.countryId) + ' — ' + esc(D.SECTOR_META[co.sector] ? D.SECTOR_META[co.sector].name : co.sector) + ' — ' + U.moneyShort(co.revenue) + '</option>';
    }).join('');
    $('pickCompany').value = all[0] ? all[0].id : '';
    // difficoltà
    const ds = $('diffSelect');
    ds.innerHTML = Object.keys(D.DIFFICULTY).map(function (k) { return '<option value="' + k + '">Difficoltà: ' + D.DIFFICULTY[k].name + '</option>'; }).join('');
    // salvataggio esistente
    const sv = loadSave();
    if (sv) {
      $('btnContinue').style.display = '';
      const p = sv.player;
      $('saveInfo').textContent = 'Salvataggio: ' + (p ? p.name + ' · ' + U.dateLong(sv.date) : U.dateLong(sv.date));
    }
    // nome casuale
    $('playerName').value = randName();
  }
  function randName() {
    const r = new U.Rng(Date.now() % 100000);
    return r.pick(D.LEADER_FIRST) + ' ' + r.pick(D.LEADER_LAST);
  }

  function startGame(useSave) {
    if (useSave) {
      const sv = loadSave();
      if (!sv) { toast('Nessun salvataggio trovato.'); return; }
      state = sv;
      // compatibilità con salvataggi della versione precedente
      if (AP.orgs) AP.orgs.ensureOrgs(state);
      if (AP.diplomacy) AP.diplomacy.ensureDiplomacy(state);
      if (AP.war) AP.war.ensureWar(state);
      if (AP.events) AP.events.setState(state);
    } else {
      const opts = { role: ui.role, difficulty: ui.diff, name: ui.name, seed: (Date.now() % 1000000000) };
      if (ui.role === 'capo') opts.countryId = $('pickCountry').value;
      else {
        const cid = $('pickCompany').value;
        opts.companyId = cid;
        // clona l'azienda dalla partita temporanea: rigeneriamo una partita con lo stesso seed? no:
        // creiamo la partita con CEO e poi sostituiamo l'azienda scelta con quella della lista globale
        opts.role = 'ceo';
      }
      state = E.newGame(opts);
      if (AP.events) AP.events.setState(state);
      if (ui.role === 'ceo' && window.__tmpCompanies) {
        // allinea: la partita nuova ha aziende generate con seed diverso; l'ID scelto può non esistere
        const chosen = window.__tmpCompanies.find(function (x) { return x.id === $('pickCompany').value; });
        if (chosen && !state.companies[chosen.id]) {
          // rimpiazza l'azienda del giocatore con quella scelta
          const oldId = state.player.companyId;
          if (state.companies[oldId]) { state.companies[oldId].player = false; state.companies[oldId].owner = null; }
          const co = JSON.parse(JSON.stringify(chosen));
          co.player = true; co.owner = 'player';
          state.companies[co.id] = co;
          state.player.companyId = co.id;
          state.player.countryId = co.countryId;
        } else if (chosen && state.companies[chosen.id]) {
          state.companies[chosen.id].player = true; state.companies[chosen.id].owner = 'player';
        }
      }
    }
    $('startScreen').style.display = 'none';
    $('gameScreen').style.display = '';
    ui.mapInit = false; ui.selected = state.player.countryId; ui.tab = 'panoramica';
    buildMap();
    renderAll();
    cancelAnimationFrame(ui.timer);
    state.speed = 0;
    ui.lastTick = performance.now();
    loop();
    saveNow();
  }

  function bindStart() {
    document.querySelectorAll('.role-card').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.role-card').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        ui.role = b.dataset.role;
        $('pickCountryBox').style.display = ui.role === 'capo' ? '' : 'none';
        $('pickCompanyBox').style.display = ui.role === 'ceo' ? '' : 'none';
      });
    });
    document.querySelectorAll('.diff-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.diff-btn').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active'); ui.diff = b.dataset.diff;
      });
    });
    $('btnStart').addEventListener('click', function () {
      ui.name = ($('playerName').value || '').trim() || randName();
      startGame(false);
    });
    $('btnContinue').addEventListener('click', function () { startGame(true); });
    $('infoClose').addEventListener('click', function () { $('infoModal').style.display = 'none'; });
    $('btnMonth').addEventListener('click', advanceMonth);
    $('mapMode').addEventListener('change', function () { ui.mapMode = $('mapMode').value; paintMap(); });
    $('btnZoomReset').addEventListener('click', function () { $('worldMap').setAttribute('viewBox', '0 0 1000 420'); });
    $('diffSelect').addEventListener('change', function () { toast(A.setDifficulty(state, $('diffSelect').value)); renderAll(); });
    $('btnMenu').addEventListener('click', function () {
      saveNow();
      cancelAnimationFrame(ui.timer);
      $('gameScreen').style.display = 'none';
      $('startScreen').style.display = '';
      const sv = loadSave();
      if (sv) { $('btnContinue').style.display = ''; $('saveInfo').textContent = 'Salvataggio: ' + (sv.player ? sv.player.name + ' · ' : '') + U.dateLong(sv.date); }
    });
    $('btnSave').addEventListener('click', function () { saveNow(); toast('Partita salvata nel browser.'); });
    $('btnExport').addEventListener('click', function () {
      const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'atlante-del-potere-' + state.date.y + '.json';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    $('btnImport').addEventListener('click', function () { $('fileImport').click(); });
    $('fileImport').addEventListener('change', function (e) {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = function () {
        try {
          const sv = JSON.parse(r.result);
          if (!sv.countries || !sv.player) throw new Error('file non valido');
          localStorage.setItem(SAVE_KEY, JSON.stringify(sv));
          toast('Salvataggio importato.');
          startGame(true);
        } catch (err) { toast('Errore: ' + err.message); }
      };
      r.readAsText(f);
      e.target.value = '';
    });
  }

  // scorciatoie da tastiera
  window.addEventListener('keydown', function (e) {
    if (!state || $('gameScreen').style.display === 'none') return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space') { e.preventDefault(); state.speed = state.speed === 0 ? 1 : 0; renderTopbar(); }
    if (e.key === '1') { state.speed = 1; renderTopbar(); }
    if (e.key === '2') { state.speed = 2; renderTopbar(); }
    if (e.key === '3') { state.speed = 3; renderTopbar(); }
    if (e.key === '4') { state.speed = 4; renderTopbar(); }
    if (e.key === '0' || e.key === 'p') { state.speed = 0; renderTopbar(); }
    if (e.key === 'm' || e.key === 'M') advanceMonth();
  });

  function showHelp() {
    info('Come si gioca',
      '<p><b>Obiettivo.</b> Non c\'è un finale: il gioco è un sandbox. Puoi restare al potere il più a lungo possibile, far crescere il paese o la tua azienda, arricchirti, cambiare ruolo.</p>' +
      '<p><b>Capo di Stato.</b> Governi un paese: tasse, spese, leggi, diplomazia, difesa. Ogni scelta ha conseguenze su crescita, inflazione, disoccupazione, popolarità e stabilità. Alle scadenze elettorali si vota: se il tuo partito perde, passi all\'opposizione e puoi riprovare più tardi (o comprare un\'azienda).</p>' +
      '<p><b>Amministratore delegato.</b> Guidi un\'azienda: prezzi, ricerca, marketing, espansione, finanziamenti. Puoi anche acquisire altre aziende, comprare beni di lusso, creare una fondazione e candidarti alla guida del paese.</p>' +
      '<p><b>Tempo.</b> Il tempo scorre solo quando premi ▶ (spazio per pausa/riprendi, 1-4 velocità, M per avanzare di un mese). Puoi anche restare in pausa: nulla si muove.</p>' +
      '<p><b>Mappa.</b> Trascina per spostarti, rotella per lo zoom. Clicca un paese per vederne i dati e agire (migliorare relazioni, ostilità, embargo, guerra). Il menu a tendina sopra la mappa cambia la colorazione.</p>' +
      '<p><b>Diplomazia e organizzazioni.</b> Nella scheda Diplomazia firmi trattati (alleanza, patto commerciale, ricerca, energia, missione di pace), invii aiuti, pressioni, sanzioni e mediazioni. Nella scheda Organizzazioni entri o esci da ONU, UE, NATO, BRICS, OPEC+, ASEAN, Mercosur, Unione Eurasiatica e Patto Pacifico, proponi sanzioni collettive o fondi una nuova organizzazione. Nella scheda Difesa comandi i fronti della guerra tattica.</p>' +
      '<p><b>Perché cambiano i numeri.</b> Nelle schede trovi sempre delle spiegazioni: la crescita dipende da investimenti, tasse, debito, energia; la popolarità da inflazione, disoccupazione e spesa sociale; la stabilità da popolarità, occupazione e ordine pubblico.</p>' +
      '<p><b>Salvataggio.</b> Automatico nel browser a ogni pausa/avanzamento. Puoi anche esportare un file JSON e reimportarlo.</p>');
  }

  // API per estensioni (js/ui2.js)
  AP.uiInternal = {
    getState: function () { return state; }, ui: ui, renderAll: renderAll, toast: toast, info: info,
    esc: esc, bar: bar, toneOf: toneOf, chartSvg: chartSvg, companyListHtml: companyListHtml,
    patrimonioComune: patrimonioComune, classificaComune: classificaComune, refreshNews: renderNews
  };

  window.addEventListener('DOMContentLoaded', function () {
    fillStart();
    bindStart();
    window.addEventListener('beforeunload', saveNow);
    const hb = $('btnHelp'); if (hb) hb.addEventListener('click', showHelp);
    // ruolo di default: capo di stato
    if ($('roleCapo')) { $('roleCapo').classList.add('active'); ui.role = 'capo'; }
  });
})(typeof window !== 'undefined' ? window : globalThis);

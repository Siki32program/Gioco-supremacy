// Vista della partita in tempo reale: un tick per minuto (anche senza eventi), cronaca,
// statistiche che crescono col tempo e, a fine partita, pagelle, marcatori e formazioni.
// La partita è già simulata (il motore è deterministico): qui si mostra solo a ritmo.
import { ROLE_NAMES, roleOrder } from './format.js';

// Secondi reali per ogni minuto di gioco.
export const SPEEDS = {
  lenta: { ms: 1000, label: 'Lenta' },
  normale: { ms: 400, label: 'Normale' },
  veloce: { ms: 120, label: 'Veloce' },
};

const TYPE_ICON = {
  gol: '⚽', palo: '🥅', parata: '🧤', tiro: '•', angolo: '⛳', ammonizione: '🟨', espulsione: '🟥',
  infortunio: '🩹', sostituzione: '🔁', intervallo: '⏸', inizio: '▶', fine: '🏁', recupero: '➕',
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

const countersZero = () => ({ home: { shots: 0, onTarget: 0, corners: 0, yellow: 0, red: 0, subs: 0, possession: 0 }, away: { shots: 0, onTarget: 0, corners: 0, yellow: 0, red: 0, subs: 0, possession: 0 } });

// Aggiorna i contatori con un evento (stessa regola del motore).
function count(c, e) {
  const s = c[e.side];
  if (!s) return;
  if (['tiro', 'parata', 'palo', 'gol'].includes(e.type)) s.shots += 1;
  if (['parata', 'gol'].includes(e.type)) s.onTarget += 1;
  if (e.type === 'angolo') s.corners += 1;
  if (e.type === 'ammonizione') s.yellow += 1;
  if (e.type === 'espulsione') s.red += 1;
  if (e.type === 'sostituzione') s.subs += 1;
}

// Vista della partita dentro `container`. Chiama onFinish quando l'utente torna alla carriera.
export function renderLiveMatch(container, { match, roundLabel, onFinish, onBack, preview = null }) {
  const ticks = match.ticks;
  const trail = match.trail || [];
  const events = match.events;
  const last = ticks.length - 1;
  let shown = -1; // indice dell'ultimo tick mostrato
  let ei = 0; // prossimo evento da mostrare
  let running = false;
  let finished = false;
  let timer = null;
  let speed = 'normale';
  const counters = countersZero();
  const possession = { home: 0, away: 0 };

  // Interfaccia.
  const clock = el('span', { class: 'clock', 'aria-live': 'off' }, `0'`);
  const scoreHome = el('span', { class: 'score', text: '0' });
  const scoreAway = el('span', { class: 'score', text: '0' });
  const status = el('p', { class: 'muted live-status', text: 'In attesa del fischio d\'inizio.' });
  const feed = el('ol', { class: 'feed', 'aria-label': 'Cronaca della partita' });
  const statRows = {};
  const statsBox = el('dl', { class: 'live-stats' });
  const statDefs = [
    ['possession', 'Possesso'], ['shots', 'Tiri'], ['onTarget', 'In porta'],
    ['corners', 'Angoli'], ['yellow', 'Gialli'], ['red', 'Rossi'], ['subs', 'Cambi'],
  ];
  const possBar = el('div', { class: 'poss-bar' }, el('span', { class: 'poss-home' }), el('span', { class: 'poss-away' }));
  for (const [key, label] of statDefs) {
    const h = el('dd', { text: '0 – 0' });
    statRows[key] = h;
    statsBox.append(el('dt', { text: label }), h);
  }
  const post = el('div', { class: 'post', hidden: '' });
  const startBtn = el('button', { class: 'primary', onclick: () => toggle() }, 'Avvia');
  const skipBtn = el('button', { onclick: () => skipToEnd() }, 'Salta alla fine');
  const backBtn = onBack ? el('button', { onclick: () => { stop(); onBack(); } }, 'Indietro') : null;
  const speedSelect = el('select', {
    'aria-label': 'Velocità della partita',
    onchange: (e) => { speed = e.target.value; updateSpeedHint(); },
  });
  for (const [key, s] of Object.entries(SPEEDS)) {
    const opt = el('option', { value: key, text: s.label });
    if (key === speed) opt.selected = true;
    speedSelect.append(opt);
  }
  const speedHint = el('span', { class: 'muted' });
  function updateSpeedHint() {
    const sec = (SPEEDS[speed].ms / 1000).toFixed(2).replace('.', ',');
    speedHint.textContent = `1 minuto ogni ${sec} s`;
  }
  updateSpeedHint();

  const controls = el('div', { class: 'match-controls' },
    startBtn, skipBtn, backBtn,
    el('label', { class: 'speed' }, 'Ritmo ', speedSelect, ' ', speedHint),
    el('span', { class: 'muted hint', text: 'Spazio: avvia o pausa · S: salta alla fine' }),
  );

  const scoreboard = el('div', { class: 'scoreboard' },
    el('span', { class: 'team', text: match.home }), scoreHome,
    el('span', { class: 'sep', text: '–' }), scoreAway,
    el('span', { class: 'team', text: match.away }),
    clock);

  const root = el('section', { class: 'card wide live' },
    el('h2', { text: roundLabel }),
    preview,
    scoreboard,
    status,
    controls,
    el('div', { class: 'live-grid' },
      el('div', {}, el('h3', { text: 'Cronaca' }), feed),
      el('div', {}, el('h3', { text: 'Statistiche' }), possBar, statsBox)),
    post,
  );
  container.replaceChildren(root);

  // Avanzamento minuto per minuto.
  function reveal(to) {
    while (shown < to) {
      shown += 1;
      const tick = ticks[shown];
      if (trail[shown]) possession[trail[shown]] += 1;
      while (ei < events.length && events[ei].label === tick) {
        showEvent(events[ei]);
        ei += 1;
      }
      clock.textContent = `${tick}'`;
    }
    refreshStats();
  }

  function showEvent(e) {
    count(counters, e);
    if (e.type === 'gol') {
      if (e.side === 'home') scoreHome.textContent = String(e.hg);
      else scoreAway.textContent = String(e.ag);
    }
    const cls = `ev ev-${e.type}${e.side ? ` side-${e.side}` : ''}`;
    feed.append(el('li', { class: cls },
      el('span', { class: 'min', text: `${e.label}'` }),
      el('span', { class: 'icon', 'aria-hidden': 'true', text: TYPE_ICON[e.type] || '' }),
      el('span', { class: 'txt', text: e.text })));
    feed.scrollTop = feed.scrollHeight;
  }

  function refreshStats() {
    const tot = possession.home + possession.away;
    const homePct = tot ? Math.round((100 * possession.home) / tot) : 50;
    possBar.querySelector('.poss-home').style.width = `${homePct}%`;
    possBar.querySelector('.poss-away').style.width = `${100 - homePct}%`;
    statRows.possession.textContent = `${homePct}% – ${100 - homePct}%`;
    for (const [key] of statDefs.slice(1)) {
      statRows[key].textContent = `${counters.home[key]} – ${counters.away[key]}`;
    }
  }

  function step() {
    timer = null;
    if (!running || finished) return;
    if (shown >= last) return finish();
    reveal(shown + 1);
    if (shown >= last) return finish();
    timer = setTimeout(step, SPEEDS[speed].ms);
  }

  function start() {
    if (finished) return;
    running = true;
    if (backBtn) backBtn.hidden = true;
    if (preview) preview.hidden = true;
    startBtn.textContent = 'Pausa';
    status.textContent = 'Partita in corso.';
    if (shown < 0) reveal(0);
    if (!timer) timer = setTimeout(step, SPEEDS[speed].ms);
  }

  function stop() {
    running = false;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  function toggle() {
    if (finished) return;
    if (running) {
      stop();
      startBtn.textContent = 'Riprendi';
      status.textContent = 'Partita in pausa.';
    } else {
      start();
    }
  }

  function skipToEnd() {
    if (finished) return;
    stop();
    reveal(last);
    finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    stop();
    reveal(last);
    // Eventi rimasti senza tick corrispondente (non dovrebbe succedere): li mostra comunque.
    while (ei < events.length) showEvent(events[ei++]);
    refreshStats();
    clock.textContent = `${ticks[last]}' · finita`;
    scoreHome.textContent = String(match.hg);
    scoreAway.textContent = String(match.ag);
    status.textContent = `Partita terminata: ${match.home} ${match.hg}-${match.ag} ${match.away}.`;
    startBtn.hidden = true;
    skipBtn.hidden = true;
    if (backBtn) backBtn.hidden = true;
    speedSelect.disabled = true;
    renderPost();
  }

  function renderPost() {
    post.hidden = false;
    const s = match.stats;
    const goalList = (side) => match.goals[side].length
      ? el('ul', { class: 'goals' }, ...match.goals[side].map((g) => el('li', {},
        `${g.name} ${g.minute}${g.extra ? `+${g.extra}` : ''}'`,
        g.assist ? el('span', { class: 'muted', text: ` (assist ${g.assist})` }) : '')))
      : el('p', { class: 'muted', text: 'Nessun marcatore.' });

    const statTable = el('table', { class: 'table compare' },
      el('thead', {}, el('tr', {}, el('th', { text: match.home }), el('th', { text: 'Statistica' }), el('th', { text: match.away }))),
      el('tbody', {}, ...[
        ['Possesso', `${s.home.possession}%`, `${s.away.possession}%`],
        ['Tiri', s.home.shots, s.away.shots],
        ['Tiri in porta', s.home.onTarget, s.away.onTarget],
        ['Angoli', s.home.corners, s.away.corners],
        ['Ammonizioni', s.home.yellow, s.away.yellow],
        ['Espulsioni', s.home.red, s.away.red],
        ['Cambi', s.home.subs, s.away.subs],
      ].map(([label, h, a]) => el('tr', {}, el('td', { text: String(h) }), el('th', { text: label, scope: 'row' }), el('td', { text: String(a) })))));

    const ratingTable = (side, name) => {
      const rows = match.ratings.filter((r) => r.side === side).sort((a, b) => b.rating - a.rating);
      return el('div', {},
        el('h3', { text: `Pagelle · ${name}` }),
        el('table', { class: 'table ratings' },
          el('thead', {}, el('tr', {},
            ...['Giocatore', 'Ruolo', 'Voto', 'Gol', 'Assist', 'Minuti'].map((h) => el('th', { text: h })))),
          el('tbody', {}, ...rows.map((r) => el('tr', { class: r.motm ? 'motm' : '' },
            el('td', {}, r.motm ? '★ ' : '', r.name, r.starter ? '' : el('span', { class: 'muted', text: ' (sub)' })),
            el('td', { text: ROLE_NAMES[r.role] || r.role }),
            el('td', { class: 'vote', text: r.rating.toFixed(1).replace('.', ',') }),
            el('td', { text: String(r.goals) }),
            el('td', { text: String(r.assists) }),
            el('td', { text: String(r.played) }))))));
    };

    const lineup = (side, name) => {
      const xi = match.ratings.filter((r) => r.side === side && r.starter).sort((a, b) => roleOrder(a.role) - roleOrder(b.role));
      const subs = match.ratings.filter((r) => r.side === side && !r.starter && r.played > 0);
      return el('div', {},
        el('h3', { text: name }),
        el('p', {}, el('strong', { text: 'Titolari: ' }), xi.map((r) => `${r.name} (${ROLE_NAMES[r.role]})`).join(', ')),
        subs.length ? el('p', {}, el('strong', { text: 'Subentrati: ' }), subs.map((r) => r.name).join(', ')) : null);
    };

    const motm = match.ratings.find((r) => r.motm);
    post.replaceChildren(
      el('h2', { text: 'Riepilogo' }),
      el('p', { class: 'final-score', text: `${match.home} ${match.hg} – ${match.ag} ${match.away}` }),
      motm ? el('p', { text: `Migliore in campo: ${motm.name} (${motm.rating.toFixed(1).replace('.', ',')})` }) : null,
      el('div', { class: 'split' },
        el('div', {}, el('h3', { text: 'Marcatori' }),
          el('p', { class: 'muted', text: match.home }), goalList('home'),
          el('p', { class: 'muted', text: match.away }), goalList('away')),
        el('div', {}, el('h3', { text: 'Statistiche finali' }), statTable)),
      el('div', { class: 'split' }, ratingTable('home', match.home), ratingTable('away', match.away)),
      el('div', { class: 'split' }, lineup('home', match.home), lineup('away', match.away)),
      el('div', { class: 'stack' },
        el('button', { class: 'primary', onclick: () => onFinish && onFinish({ match }) }, 'Torna alla carriera')),
    );
    post.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // Scorciatoie da tastiera, attive finché questa partita è sullo schermo.
  const onKey = (e) => {
    if (!root.isConnected) { document.removeEventListener('keydown', onKey); return; }
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const onControl = e.target && e.target.closest && e.target.closest('button, input, select, textarea, a');
    if (e.code === 'Space' && !finished && !onControl) { e.preventDefault(); toggle(); }
    if ((e.key === 's' || e.key === 'S') && !finished && !onControl) skipToEnd();
  };
  document.addEventListener('keydown', onKey);

  startBtn.textContent = 'Avvia';
  return { stop, skipToEnd };
}

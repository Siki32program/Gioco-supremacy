// Vista della partita in tempo reale: cronaca minuto per minuto e punteggio che cambia.
// La partita è già simulata (il motore è deterministico): qui si mostra solo a ritmo.

const SPEEDS = { lenta: 1100, normale: 450, veloce: 120 };

const TYPE_ICON = {
  gol: '⚽', palo: '🥅', parata: '🧤', tiro: '•', ammonizione: '🟨', espulsione: '🟥',
  infortunio: '🩹', sostituzione: '🔁', intervallo: '⏸', inizio: '▶', fine: '🏁', recupero: '➕',
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

// Raggruppa gli eventi per minuto (es. "45+2"), così ogni "tick" mostra un minuto intero.
function groupByMinute(events) {
  const groups = [];
  for (const e of events) {
    const last = groups[groups.length - 1];
    if (last && last.label === e.label) last.events.push(e);
    else groups.push({ label: e.label, events: [e] });
  }
  return groups;
}

// Mostra la partita. `match` è l'oggetto partita del motore (con events, stats, ratings).
// onFinish viene chiamato una sola volta, quando la partita è terminata o l'utente esce.
export function renderLiveMatch(container, { match, roundLabel, onFinish }) {
  const groups = groupByMinute(match.events);
  let shown = 0;
  let timer = null;
  let finished = false;
  let speed = 'normale';

  const scoreEl = el('div', { class: 'score', text: `${match.home}  0 - 0  ${match.away}` });
  const clockEl = el('div', { class: 'clock muted', text: '0\'' });
  const logEl = el('ol', { class: 'log' });
  const statsEl = el('div', { class: 'stats hidden' });
  const playBtn = el('button', { class: 'primary' }, 'Avvia');
  const skipBtn = el('button', {}, 'Salta alla fine');
  const continueBtn = el('button', { class: 'primary hidden' }, 'Continua');
  const exitBtn = el('button', {}, 'Esci e salva');
  const speedSel = el('select', { 'aria-label': 'Velocità' },
    ...Object.keys(SPEEDS).map((k) => el('option', { value: k, text: k[0].toUpperCase() + k.slice(1) })));
  speedSel.value = speed;
  speedSel.addEventListener('change', () => {
    speed = speedSel.value;
    if (timer) { stop(); start(); }
  });

  function showStats() {
    const h = match.stats.home;
    const a = match.stats.away;
    const row = (label, x, y) => el('tr', {},
      el('td', { text: String(x) }), el('th', { text: label }), el('td', { text: String(y) }));
    statsEl.classList.remove('hidden');
    statsEl.replaceChildren(el('table', { class: 'table' },
      el('tbody', {},
        row('Possesso %', h.possession, a.possession),
        row('Tiri', h.shots, a.shots),
        row('Tiri in porta', h.onTarget, a.onTarget),
        row('Ammonizioni', h.yellow, a.yellow),
        row('Espulsioni', h.red, a.red),
        row('Cambi', h.subs, a.subs))));
  }

  function paintScore(e) {
    scoreEl.textContent = `${match.home}  ${e.hg} - ${e.ag}  ${match.away}`;
  }

  function revealNext() {
    if (shown >= groups.length) return finish();
    const g = groups[shown];
    shown += 1;
    clockEl.textContent = `${g.label}'`;
    for (const e of g.events) {
      const li = el('li', { class: `ev ev-${e.type}${e.side ? ` side-${e.side}` : ''}` },
        el('span', { class: 'min', text: `${e.label}'` }),
        el('span', { class: 'icon', text: TYPE_ICON[e.type] || '•' }),
        el('span', { class: 'txt', text: e.text }));
      logEl.prepend(li);
      paintScore(e);
    }
    if (shown >= groups.length) finish();
  }

  function start() {
    if (finished) return;
    playBtn.textContent = 'Pausa';
    timer = setInterval(revealNext, SPEEDS[speed]);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    playBtn.textContent = 'Riprendi';
  }

  function revealAll() {
    stop();
    while (shown < groups.length) {
      const g = groups[shown];
      shown += 1;
      for (const e of g.events) {
        const li = el('li', { class: `ev ev-${e.type}${e.side ? ` side-${e.side}` : ''}` },
          el('span', { class: 'min', text: `${e.label}'` }),
          el('span', { class: 'icon', text: TYPE_ICON[e.type] || '•' }),
          el('span', { class: 'txt', text: e.text }));
        logEl.prepend(li);
        paintScore(e);
      }
      clockEl.textContent = `${g.label}'`;
    }
    finish();
  }

  function finish() {
    if (finished) return;
    finished = true;
    stop();
    playBtn.disabled = true;
    skipBtn.disabled = true;
    exitBtn.classList.add('hidden');
    continueBtn.classList.remove('hidden');
    showStats();
    scoreEl.textContent = `${match.home}  ${match.hg} - ${match.ag}  ${match.away}`;
  }

  playBtn.addEventListener('click', () => (timer ? stop() : start()));
  skipBtn.addEventListener('click', revealAll);
  const done = () => { stop(); onFinish({ match, complete: finished }); };
  continueBtn.addEventListener('click', done);
  exitBtn.addEventListener('click', () => {
    if (!finished) revealAll();
    done();
  });

  container.replaceChildren(
    el('section', { class: 'card wide match' },
      el('p', { class: 'muted', text: roundLabel }),
      scoreEl,
      clockEl,
      el('div', { class: 'controls' }, playBtn, skipBtn, speedSel, exitBtn, continueBtn),
      el('div', { class: 'split' },
        el('div', {}, el('h2', { text: 'Cronaca' }), logEl),
        el('div', {}, el('h2', { text: 'Statistiche' }), statsEl)),
    ),
  );
  start();
}

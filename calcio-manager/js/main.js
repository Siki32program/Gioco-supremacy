// Interfaccia della fase 1: menu, scelta del club, cruscotto minimo e salvataggi.
import { LEAGUE_LIST, findClub, findLeague, clubsOfLeague } from './data/clubs.js';
import { createCareer } from './engine/state.js';
import { computeStandings, countPlayed } from './engine/standings.js';
import {
  autosave, loadAutosave, listSlots, saveSlot, loadSlot, exportJson, importJson,
} from './storage/saves.js';

const app = document.getElementById('app');
const store = window.localStorage;
let current = null;

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(c);
  return node;
}

function render(...nodes) {
  app.replaceChildren(...nodes);
}

function persist() {
  if (current) autosave(store, current);
}

function menu() {
  const auto = loadAutosave(store);
  const buttons = [
    el('button', { class: 'primary', onclick: chooseClub }, 'Nuova carriera'),
  ];
  if (auto) {
    buttons.push(el('button', { onclick: () => openCareer(auto) }, `Continua (${findClub(auto.clubId).name})`));
  }
  buttons.push(el('button', { onclick: loadScreen }, 'Carica salvataggio'));
  render(el('section', { class: 'card' },
    el('h1', {}, 'Calcio Manager'),
    el('p', { class: 'muted' }, 'Gestionale di calcio, in locale, per uso personale.'),
    el('div', { class: 'stack' }, ...buttons),
  ));
}

function chooseClub(leagueId = null) {
  if (!leagueId) {
    render(el('section', { class: 'card wide' },
      el('h2', {}, 'Scegli il campionato'),
      el('div', { class: 'club-grid' }, ...LEAGUE_LIST.map((l) =>
        el('button', { class: 'club', onclick: () => chooseClub(l.id) },
          el('strong', {}, l.name),
          el('span', { class: 'muted' }, `${l.country} · ${l.clubCount} club`),
        ))),
      el('button', { onclick: menu }, 'Indietro'),
    ));
    return;
  }
  const league = findLeague(leagueId);
  const list = el('div', { class: 'club-grid' }, ...clubsOfLeague(leagueId).map((club) =>
    el('button', { class: 'club', onclick: () => askManager(club.id) },
      el('strong', {}, club.name),
      el('span', { class: 'muted' }, `Reputazione ${club.reputation}`),
    )));
  render(el('section', { class: 'card wide' },
    el('h2', {}, `${league.name} · scegli il club`),
    list,
    el('button', { onclick: () => chooseClub() }, 'Altri campionati'),
  ));
}

function askManager(clubId) {
  const input = el('input', { type: 'text', maxlength: '40', placeholder: 'Nome dell\'allenatore', autofocus: '' });
  const error = el('p', { class: 'error' });
  const form = el('form', {
    onsubmit: (e) => {
      e.preventDefault();
      try {
        const state = createCareer({ clubId, managerName: input.value });
        openCareer(state);
      } catch (err) {
        error.textContent = err.message;
      }
    },
  },
    el('h2', {}, 'Come ti chiami, mister?'),
    input,
    error,
    el('div', { class: 'stack' },
      el('button', { class: 'primary', type: 'submit' }, 'Inizia'),
      el('button', { type: 'button', onclick: chooseClub }, 'Indietro'),
    ));
  render(el('section', { class: 'card' }, form));
  input.focus();
}

function openCareer(state) {
  current = state;
  persist();
  dashboard();
}

function dashboard() {
  const club = findClub(current.clubId);
  const league = findLeague(club.leagueId);
  const msg = el('p', { class: 'muted', id: 'msg' });
  const say = (t) => { msg.textContent = t; };
  const table = standingsTable(league, club.id);
  const squad = squadList(current.squad);
  render(el('section', { class: 'card wide' },
    el('h1', {}, club.name),
    el('p', {}, `Allenatore: ${current.manager.name} · Stagione ${current.season} · Giornata ${current.matchday}`),
    el('p', { class: 'muted' }, `${league.name} · ${countPlayed(league)} partite giocate su ${league.matches.length}`),
    el('div', { class: 'split' },
      el('div', {}, el('h2', {}, 'Classifica'), table),
      el('div', {}, el('h2', {}, 'Rosa'), squad),
    ),
    el('div', { class: 'stack' },
      el('button', { class: 'primary', onclick: () => { saveMenu(); } }, 'Salvataggi'),
      el('button', { onclick: () => { exportFile(); } }, 'Esporta in file'),
      el('button', { onclick: menu }, 'Menu principale'),
    ),
    msg,
  ));
  window.__say = say;
}

function standingsTable(league, clubId) {
  const rows = computeStandings(league);
  return el('table', { class: 'table' },
    el('thead', {}, el('tr', {},
      ...['#', 'Squadra', 'G', 'V', 'N', 'P', 'Pt'].map((h) => el('th', {}, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', { class: r.teamId === clubId ? 'mine' : '' },
      el('td', {}, String(r.position)),
      el('td', {}, r.name),
      el('td', {}, String(r.played)),
      el('td', {}, String(r.won)),
      el('td', {}, String(r.drawn)),
      el('td', {}, String(r.lost)),
      el('td', {}, String(r.points)),
    ))),
  );
}

function squadList(players) {
  return el('ul', { class: 'squad' }, ...players.map((p) =>
    el('li', {}, el('span', { class: 'role' }, p.role), ` ${p.name}`, el('span', { class: 'muted' }, ` · ${p.age} anni · ${p.overall}`))));
}

function saveMenu() {
  const rows = listSlots(store).map(({ slot, state }) =>
    el('div', { class: 'row' },
      el('span', {}, `Slot ${slot}: ${state ? `${findClub(state.clubId).name}, stagione ${state.season}` : 'vuoto'}`),
      el('button', {
        onclick: () => { saveSlot(store, slot, current); window.__say?.(`Salvato nello slot ${slot}`); saveMenu(); },
      }, 'Salva qui'),
      el('button', {
        disabled: state ? null : '',
        onclick: () => { if (state) openCareer(state); },
      }, 'Carica'),
    ));
  render(el('section', { class: 'card wide' },
    el('h2', {}, 'Salvataggi'),
    el('p', { class: 'muted' }, 'Il salvataggio automatico è sempre attivo.'),
    ...rows,
    el('button', { onclick: dashboard }, 'Torna alla carriera'),
  ));
}

function exportFile() {
  const blob = new Blob([exportJson(current)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: 'calcio-manager-salvataggio.json' });
  document.body.append(a);
  a.click();
  a.remove();
}

function loadScreen() {
  const input = el('input', { type: 'file', accept: 'application/json' });
  const error = el('p', { class: 'error' });
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      openCareer(importJson(await file.text()));
    } catch (err) {
      error.textContent = err.message;
    }
  });
  render(el('section', { class: 'card' },
    el('h2', {}, 'Carica da file'),
    input,
    error,
    el('button', { onclick: menu }, 'Indietro'),
  ));
}

menu();

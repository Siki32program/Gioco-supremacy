// Interfaccia della fase 1: menu, scelta del club, cruscotto minimo e salvataggi.
import { CLUBS, findClub } from './data/clubs.js';
import { createCareer } from './engine/state.js';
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

function chooseClub() {
  const list = el('div', { class: 'club-grid' }, ...CLUBS.map((club) =>
    el('button', { class: 'club', onclick: () => askManager(club.id) },
      el('strong', {}, club.name),
      el('span', { class: 'muted' }, `${club.league} · ${club.city}`),
    )));
  render(el('section', { class: 'card wide' },
    el('h2', {}, 'Scegli il club'),
    list,
    el('button', { onclick: menu }, 'Indietro'),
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
  const msg = el('p', { class: 'muted', id: 'msg' });
  const say = (t) => { msg.textContent = t; };
  render(el('section', { class: 'card wide' },
    el('h1', {}, club.name),
    el('p', {}, `Allenatore: ${current.manager.name} · Stagione ${current.season} · Giornata ${current.matchday}`),
    el('p', { class: 'muted' }, `${club.league} · ${club.stadium}`),
    el('div', { class: 'stack' },
      el('button', { class: 'primary', onclick: () => { saveMenu(); } }, 'Salvataggi'),
      el('button', { onclick: () => { exportFile(); } }, 'Esporta in file'),
      el('button', { onclick: menu }, 'Menu principale'),
    ),
    msg,
  ));
  window.__say = say;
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

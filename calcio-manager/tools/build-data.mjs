// Genera js/data/leagues.js dai file Football.TXT di openfootball (licenza CC0).
//
// Uso:
//   node tools/build-data.mjs --src /percorso/cartella-con-i-repo
//
// La cartella --src deve contenere le cartelle estratte degli archivi:
//   italy-master, england-master, espana-master, deutschland-master, europe-master
// Gli archivi si scaricano da https://codeload.github.com/openfootball/<repo>/zip/refs/heads/master
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFootballTxt, splitLeagueName } from './parse-footballtxt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'js', 'data', 'leagues.js');
const SEASON = '2026-27';

// Campionati disponibili nei dataset per la stagione in corso.
// Serie B e Serie C non sono ancora pubblicate per 2026-27 nel repo italy: vedi PROGETTO.md.
const SOURCES = [
  { id: 'it-1', name: 'Serie A', file: 'italy-master/2026-27/1-seriea.txt', country: 'Italia', tier: 1 },
  { id: 'en-1', name: 'Premier League', file: 'england-master/2026-27/1-premierleague.txt', country: 'Inghilterra', tier: 1 },
  { id: 'en-2', name: 'Championship', file: 'england-master/2026-27/2-championship.txt', country: 'Inghilterra', tier: 2 },
  { id: 'es-1', name: 'La Liga', file: 'espana-master/2026-27/1-liga.txt', country: 'Spagna', tier: 1 },
  { id: 'de-1', name: 'Bundesliga', file: 'deutschland-master/2026-27/1-bundesliga.txt', country: 'Germania', tier: 1 },
  { id: 'fr-1', name: 'Ligue 1', file: 'europe-master/france/2026-27_fr1.txt', country: 'Francia', tier: 1 },
  { id: 'nl-1', name: 'Eredivisie', file: 'europe-master/netherlands/2026-27_nl1.txt', country: 'Paesi Bassi', tier: 1 },
  { id: 'pt-1', name: 'Primeira Liga', file: 'europe-master/portugal/2026-27_pt1.txt', country: 'Portogallo', tier: 1 },
  { id: 'tr-1', name: 'Süper Lig', file: 'europe-master/turkey/2026-27_tr1.txt', country: 'Turchia', tier: 1 },
  { id: 'sco-1', name: 'Premiership scozzese', file: 'europe-master/scotland/2026-27_sco1.txt', country: 'Scozia', tier: 1 },
  { id: 'ch-1', name: 'Super League svizzera', file: 'europe-master/switzerland/2026-27_ch1.txt', country: 'Svizzera', tier: 1 },
  { id: 'gr-1', name: 'Super League greca', file: 'europe-master/greece/2026-27_gr1.txt', country: 'Grecia', tier: 1 },
  { id: 'cz-1', name: 'Prima Lega ceca', file: 'europe-master/czech-republic/2026-27_cz1.txt', country: 'Repubblica Ceca', tier: 1 },
];

export function slug(name) {
  return name
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Etichette delle giornate in italiano: "Matchday 6" -> "Giornata 6", "1st Phase - 8" -> "Fase 1 · Giornata 8".
export function italianRound(label) {
  const n = label.match(/(\d+)\s*$/);
  const phase = label.match(/^(\d)(?:st|nd|rd|th) Phase/);
  if (phase && n) return `Fase ${phase[1]} · Giornata ${n[1]}`;
  if (n && /^(Matchday|Regular Season)/.test(label)) return `Giornata ${n[1]}`;
  if (/^Regular Season$/.test(label)) return 'Stagione regolare';
  return label;
}

// Campionati in cui i playoff o playout ufficiali non sono nei dati openfootball.
const PHASE_MISSING = new Set(['sco-1', 'ch-1', 'gr-1', 'cz-1']);

// Avvisi mostrati nel gioco accanto al campionato.
export function leagueNotes(meta, parsed) {
  const notes = [];
  const postponed = parsed.matches.filter((m) => m.status && /rinvi|postpon/i.test(m.status)).length;
  if (postponed) {
    notes.push(`${postponed} ${postponed === 1 ? 'partita rinviata' : 'partite rinviate'} nei dati: si giocano nella prima giornata utile, senza risultato reale.`);
  }
  if (PHASE_MISSING.has(meta.id)) {
    notes.push('Playoff e playout ufficiali non sono nei dati: la stagione finisce con la regular season.');
  }
  if (meta.id === 'en-1' || meta.id === 'en-2') {
    notes.push('Fonte dei dati: openfootball (CC0). Segnalazione aperta sulla provenienza dei dati Premier 2025/26: openfootball/help#81.');
  }
  return notes;
}

export function buildLeague(src, text, meta) {
  const parsed = parseFootballTxt(text, { defaultSeason: Number(SEASON.slice(0, 4)) });
  const name = meta.name;
  const teamNames = [...new Set(parsed.matches.flatMap((m) => [m.home, m.away]))].sort((a, b) => a.localeCompare(b, 'it'));
  const index = new Map(teamNames.map((t, i) => [t, i]));
  const teams = teamNames.map((t) => ({ id: slug(t), name: t }));
  const ids = new Set();
  for (const t of teams) {
    if (ids.has(t.id)) throw new Error(`Id club duplicato in ${meta.id}: ${t.id}`);
    ids.add(t.id);
  }
  const matches = parsed.matches.map((m) => {
    const row = [m.round, m.date, index.get(m.home), index.get(m.away), m.hg, m.ag];
    if (m.status) row.push(m.status);
    return row;
  });
  return {
    id: meta.id,
    name,
    country: meta.country,
    tier: meta.tier,
    sourceName: splitLeagueName(parsed.name).name,
    notes: leagueNotes(meta, parsed),
    season: SEASON,
    source: 'openfootball (CC0)',
    rounds: parsed.rounds.map(italianRound),
    teams,
    matches,
  };
}

function main() {
  const i = process.argv.indexOf('--src');
  if (i < 0 || !process.argv[i + 1]) {
    console.error('Uso: node tools/build-data.mjs --src <cartella con i repo openfootball>');
    process.exit(1);
  }
  const src = process.argv[i + 1];
  const leagues = [];
  for (const s of SOURCES) {
    const full = path.join(src, s.file);
    if (!fs.existsSync(full)) {
      console.warn(`Saltato (file non trovato): ${s.file}`);
      continue;
    }
    const league = buildLeague(src, fs.readFileSync(full, 'utf8'), s);
    leagues.push(league);
    const played = league.matches.filter((m) => m[4] !== null).length;
    console.log(`${league.id.padEnd(6)} ${league.name.padEnd(26)} squadre ${String(league.teams.length).padStart(2)}  partite ${String(league.matches.length).padStart(3)}  giocate ${String(played).padStart(3)}`);
  }
  const header = [
    '// FILE GENERATO da tools/build-data.mjs — non modificare a mano.',
    '// Dati: openfootball (licenza CC0), stagione ' + SEASON + '.',
    '// Ogni partita: [turno, data, indiceCasa, indiceTrasferta, golCasa, golTrasferta, stato?]',
    '// golCasa/golTrasferta a null = non giocata. Gli indici puntano all\'elenco "teams" del campionato.',
    '',
  ].join('\n');
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${header}export const LEAGUES = ${JSON.stringify(leagues)};\n`);
  console.log(`\nScritto ${path.relative(process.cwd(), OUT)} (${leagues.length} campionati).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

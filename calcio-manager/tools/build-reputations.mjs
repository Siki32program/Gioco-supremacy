// Genera js/data/reputations.js dalla classifica 2025-26 (openfootball, CC0).
// Reputazione = punti per partita della stagione scorsa, convertiti in 35-85.
// Le squadre senza dati (promosse da campionati non inclusi, Svizzera, Repubblica Ceca) ricevono un valore di base.
// Le correzioni manuali vanno in js/data/reputation-overrides.js e hanno la precedenza.
//
// Uso: node tools/build-reputations.mjs --src /percorso/cartella-con-i-repo
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseFootballTxt } from './parse-footballtxt.mjs';
import { slug } from './build-data.mjs';

// Chiave di confronto tra nomi 2025-26 e 2026-27 ("SSC Napoli" = "Napoli", "Torino FC" = "Torino").
const NOISE = new Set(['fc','ac','ssc','cf','as','us','ss','sc','calcio','club','1909','1913','1907','1919','de','the','fk','sk','bk','if','ik','gk','cd','rcd','afc','sv','vfb','vfl','tsg','tsv','bsc','1899','1900','1905','1911','acf','bc','cfc','osc','cd','ud','sd','rc','rcd','es','aj','1901','04','07','29','1908','1905']);
export function nameKey(name) {
  const toks = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t && !NOISE.has(t));
  return toks.join('-') || slug(name);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'js', 'data', 'reputations.js');
const FALLBACK = 44;

// File della stagione 2025-26 da cui si ricava il rendimento, con il livello della divisione.
// Lo sconto corregge il fatto che punti per partita di una serie inferiore valgono meno:
// top = campionati maggiori (sconto 0), minor = altri massimi campionati (-3), second = seconde divisioni (-8).
const SOURCES_2025 = [
  { file: 'italy-master/2025-26/1-seriea-full.txt', tier: 'top' },
  { file: 'italy-master/2025-26/2-serieb.txt', tier: 'second' },
  { file: 'england-master/2025-26/1-premierleague-full.txt', tier: 'top' },
  { file: 'england-master/2025-26/2-championship.txt', tier: 'second' },
  { file: 'espana-master/2025-26/1-liga-full.txt', tier: 'top' },
  { file: 'deutschland-master/2025-26/1-bundesliga-full.txt', tier: 'top' },
  { file: 'europe-master/france/2025-26_fr1-full.txt', tier: 'top' },
  { file: 'europe-master/netherlands/2025-26_nl1.txt', tier: 'minor' },
  { file: 'europe-master/portugal/2025-26_pt1.txt', tier: 'minor' },
  { file: 'europe-master/turkey/2025-26_tr1.txt', tier: 'minor' },
  { file: 'europe-master/scotland/2025-26_sco1.txt', tier: 'minor' },
  { file: 'europe-master/greece/2025-26_gr1.txt', tier: 'minor' },
  // Seconde divisioni: servono per le squadre promosse nella stagione 2026-27.
  { file: 'deutschland-master/2025-26/2-bundesliga2.txt', tier: 'second' },
  { file: 'espana-master/2025-26/2-liga2.txt', tier: 'second' },
  { file: 'europe-master/france/2025-26_fr2.txt', tier: 'second' },
];
export const DIVISION_DISCOUNT = { top: 0, minor: 3, second: 8 };

export function reputationFromPpg(ppg) {
  return Math.min(85, Math.max(35, Math.round(30 + ppg * 17)));
}

// Punti per partita per ogni squadra (chiave: slug del nome) da un elenco di file.
// Cerca una squadra: prima chiave esatta, poi il nome con le parole di uno contenute nell'altro ("Lille OSC" ~ "Lille").
export function lookup(table, name) {
  const k = nameKey(name);
  if (table.has(k)) return table.get(k);
  const want = new Set(k.split('-'));
  let best = null;
  let bestScore = 0;
  for (const [key, val] of table) {
    const have = key.split('-');
    const common = have.filter((t) => want.has(t)).length;
    const subset = common === have.length || common === want.size;
    if (subset && common > bestScore) { best = val; bestScore = common; }
  }
  return best;
}

export function ppgTable(sources) {
  const acc = new Map();
  for (const { text, tier } of sources) {
    const parsed = parseFootballTxt(text, { defaultSeason: 2025 });
    const seen = new Map();
    for (const m of parsed.matches) {
      if (m.hg === null || m.ag === null || m.status) continue;
      const add = (name, pts) => {
        const k = nameKey(name);
        const cur = seen.get(k) || { pts: 0, games: 0 };
        cur.pts += pts;
        cur.games += 1;
        seen.set(k, cur);
      };
      add(m.home, m.hg > m.ag ? 3 : m.hg === m.ag ? 1 : 0);
      add(m.away, m.ag > m.hg ? 3 : m.ag === m.hg ? 1 : 0);
    }
    for (const [k, v] of seen) {
      if (!acc.has(k) || acc.get(k).games < v.games) acc.set(k, { ppg: v.pts / v.games, games: v.games, tier });
    }
  }
  return acc;
}

// Reputazione: punti per partita, sconto per divisione di provenienza.
export function reputationWithDivision(hit) {
  return Math.min(85, Math.max(35, Math.round(30 + hit.ppg * 17) - DIVISION_DISCOUNT[hit.tier]));
}

async function main() {
  const i = process.argv.indexOf('--src');
  if (i < 0 || !process.argv[i + 1]) {
    console.error('Uso: node tools/build-reputations.mjs --src <cartella con i repo openfootball>');
    process.exit(1);
  }
  const src = process.argv[i + 1];
  const sources = SOURCES_2025
    .map((f) => ({ ...f, path: path.join(src, f.file) }))
    .filter((f) => fs.existsSync(f.path))
    .map((f) => ({ text: fs.readFileSync(f.path, 'utf8'), tier: f.tier }));
  const table = ppgTable(sources);
  const { LEAGUES } = await import(pathToFileURL(path.join(here, '..', 'js', 'data', 'leagues.js')).href);
  const out = {};
  const source = {};
  let matched = 0;
  let total = 0;
  const overrides = (await import(pathToFileURL(path.join(here, '..', 'js', 'data', 'reputation-overrides.js')).href)).REPUTATION_OVERRIDES;
  for (const league of LEAGUES) {
    for (const t of league.teams) {
      total += 1;
      const hit = lookup(table, t.name);
      if (hit) { out[t.id] = reputationWithDivision(hit); source[t.id] = 'classifica'; matched += 1; }
      else { out[t.id] = FALLBACK; source[t.id] = 'stima'; if (process.env.DEBUG_REP) console.log('senza dato:', league.name, '|', t.name); }
    }
  }
  for (const [k, v] of Object.entries(overrides)) { out[k] = v; source[k] = 'manuale'; }
  const header = [
    '// FILE GENERATO da tools/build-reputations.mjs — non modificare a mano.',
    '// Fonte: classifica 2025-26 di openfootball (CC0), punti per partita convertiti in 35-85, con sconto per divisione.',
    `// Squadre con dato reale: ${matched} su ${total}. Le altre usano il valore di base ${FALLBACK} e sono etichettate "stima".`,
    '// Per correzioni manuali usa js/data/reputation-overrides.js (etichettate "manuale").',
    '',
  ].join('\n');
  fs.writeFileSync(OUT, `${header}export const REPUTATIONS = ${JSON.stringify(out, null, 1)};\nexport const REPUTATION_SOURCE = ${JSON.stringify(source, null, 1)};\nexport const REPUTATION_FALLBACK = ${FALLBACK};\nexport const REPUTATION_COVERAGE = { matched: ${matched}, total: ${total} };\n`);
  console.log(`Scritto ${path.relative(process.cwd(), OUT)}: ${matched}/${total} squadre con dato reale.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

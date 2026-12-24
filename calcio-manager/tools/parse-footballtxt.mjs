// Parser per il formato Football.TXT di openfootball (https://github.com/openfootball).
// Supporta i due stili usati nei file della stagione in corso:
//   A) "  18:30  Squadra A  v Squadra B   1-1 (1-0)"
//   B) "  20:00  Squadra A  1-1 (1-0)  Squadra B"
// Non richiede dipendenze. Usato da tools/build-data.mjs.

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };

// Accetta anche l'orario e il luogo dopo la data ("Sat Aug 23 16:30 UTC+0 @ Stadio"), usati nei file 2025-26 completi.
const DATE_FULL = /^\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([A-Z][a-z]{2})\s+(\d{1,2})(?:\s+(\d{4}))?(?:\s+\d{1,2}:\d{2}.*)?\s*$/;
const MATCH_A = /^\s*(?:\d{1,2}:\d{2}\s+)?(.+?)\s+v\s+(.+?)(?:\s+(\d+)-(\d+)(?:\s*\((\d+)-(\d+)\))?)?\s*$/;
const MATCH_B = /^\s*(?:\d{1,2}:\d{2}\s+)?(.+?)\s+(\d+)-(\d+)(?:\s*\((\d+)-(\d+)\))?\s+(.+?)\s*$/;

export function parseFootballTxt(text, { defaultSeason } = {}) {
  const lines = text.split(/\r?\n/);
  let name = null;
  const rounds = [];
  const matches = [];
  let currentRound = -1;
  let date = null;
  let lastYear = defaultSeason ?? null;
  let lastMonth = null;

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!name && line.startsWith('= ')) {
      name = line.slice(2).replace(/\s+/g, ' ').trim();
      continue;
    }
    if (line.startsWith('▪ ')) {
      rounds.push(line.slice(2).trim());
      currentRound = rounds.length - 1;
      continue;
    }
    const dm = line.match(DATE_FULL);
    if (dm) {
      const month = MONTHS[dm[1]];
      let year;
      if (dm[3]) {
        year = Number(dm[3]);
      } else {
        // Anno non ripetuto: si incrementa quando si passa da fine a inizio anno (es. dic -> gen).
        year = lastYear;
        if (lastMonth !== null && month < lastMonth - 6) year += 1;
      }
      lastYear = year;
      lastMonth = month;
      date = `${year}-${String(month).padStart(2, '0')}-${String(Number(dm[2])).padStart(2, '0')}`;
      continue;
    }
    if (currentRound < 0 || !date) continue;

    let parsed = null;
    if (/\sv\s/.test(line)) {
      // Formato A: la "v" separa le squadre, il punteggio (se c'è) è in fondo.
      const a = line.match(MATCH_A);
      if (a) {
        parsed = {
          home: a[1],
          away: a[2],
          hg: a[3] !== undefined ? Number(a[3]) : null,
          ag: a[4] !== undefined ? Number(a[4]) : null,
        };
      }
    } else if (!/^\s*\(/.test(line)) {
      // Formato B: il punteggio è in mezzo tra le due squadre. Orario opzionale.
      // Le righe che iniziano con "(" sono i marcatori e vengono ignorate.
      const b = line.match(MATCH_B);
      if (b) parsed = { home: b[1], hg: Number(b[2]), ag: Number(b[3]), away: b[6] };
    }
    if (parsed) {
      matches.push({ round: currentRound, date, ...cleanPair(parsed) });
    }
  }
  return { name: name ?? 'Campionato', rounds, matches };
}

// Pulisce i nomi e gestisce lo stato tra parentesi quadre, es. "[postponed]" (rinviata).
function cleanPair(m) {
  const status = [];
  const clean = (name) => name.replace(/\[([^\]]+)\]/g, (_, s) => { status.push(s.trim()); return ''; })
    .replace(/\s+/g, ' ').trim();
  const home = clean(m.home);
  const away = clean(m.away);
  const out = { home, away, hg: m.hg ?? null, ag: m.ag ?? null };
  if (status.length) out.status = status.join(', ');
  return out;
}

// Riga "= Turkey | Süper Lig 2026/27": il paese è prima della barra verticale.
// Il nome senza l'anno di stagione, che è già nei metadati (es. "Süper Lig 2026/27" -> "Süper Lig").
export function splitLeagueName(full) {
  const parts = full.split('|').map((s) => s.trim());
  const raw = parts.length === 2 ? parts[1] : full;
  const country = parts.length === 2 ? parts[0] : null;
  return { country, name: raw.replace(/\s+\d{4}\/\d{2}$/, '').trim() };
}

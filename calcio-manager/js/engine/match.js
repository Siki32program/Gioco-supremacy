// Motore partita: simulazione minuto per minuto con cronaca testuale. Funzione pura.
// Dato lo stesso generatore casuale (stesso seme), la partita è sempre identica.
// Non modifica le rose in input: gol, assist e presenze restano nel risultato.
//
// Input: due squadre { name, squad } (giocatori con ruolo e valutazione).
// Output: { events, hg, ag, goals, stats, ratings }. Ogni evento ha minuto, tipo, testo e punteggio aggiornato.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const avg = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : 50);

function pickWeighted(list, rng, weight) {
  const total = list.reduce((s, p) => s + weight(p), 0);
  let r = rng() * total;
  for (const p of list) {
    r -= weight(p);
    if (r <= 0) return p;
  }
  return list[list.length - 1];
}

// Titolari e riserve, con la forza di centrocampo, attacco e difesa.
export function lineupOf(squad) {
  const byRole = (role) => squad.filter((p) => p.role === role).sort((a, b) => b.overall - a.overall);
  const gk = byRole('PO');
  const df = byRole('DF');
  const cc = byRole('CC');
  const at = byRole('AT');
  const starters = [...gk.slice(0, 1), ...df.slice(0, 4), ...cc.slice(0, 4), ...at.slice(0, 2)];
  const bench = squad.filter((p) => !starters.includes(p)).sort((a, b) => b.overall - a.overall);
  return {
    starters,
    bench,
    attack: avg(at.slice(0, 2).map((p) => p.overall)),
    midfield: avg(cc.slice(0, 4).map((p) => p.overall)),
    defense: avg([...df.slice(0, 4), ...gk.slice(0, 1)].map((p) => p.overall)),
  };
}

export function simulateMatch({ home, away, rng, homeAdvantage = 2 }) {
  const H = makeSide(home, 'home');
  const A = makeSide(away, 'away');
  const stats = {
    home: { possession: 0, shots: 0, onTarget: 0, yellow: 0, red: 0, subs: 0 },
    away: { possession: 0, shots: 0, onTarget: 0, yellow: 0, red: 0, subs: 0 },
  };
  const goals = { home: [], away: [] };
  const goalsOf = new Map(); // giocatore (oggetto) -> gol
  const assistsOf = new Map(); // giocatore (oggetto) -> assist
  const events = [];
  let hg = 0;
  let ag = 0;
  const log = (minute, extra, type, side, text) => {
    events.push({ minute, extra, label: extra ? `${minute}+${extra}` : `${minute}`, type, side, text, hg, ag });
  };

  const added1 = 1 + Math.floor(rng() * 4);
  const added2 = 1 + Math.floor(rng() * 5);

  const scorerOf = (team) => pickWeighted(team.starters.filter((p) => p.role !== 'PO'), rng,
    (p) => (p.role === 'AT' ? 6 : p.role === 'CC' ? 3 : 1) * p.overall);
  const assisterOf = (team, scorer) => {
    const pool = team.starters.filter((p) => p !== scorer && p.role !== 'PO');
    return pool.length && rng() < 0.6 ? pickWeighted(pool, rng, (p) => p.overall) : null;
  };
  const keeperOf = (team) => team.starters.find((p) => p.role === 'PO') || team.starters[0];

  // Lista dei minuti giocati: 1-45, recupero, 46-90, recupero.
  const plan = [];
  for (let m = 1; m <= 45; m++) plan.push([m, 0]);
  for (let e = 1; e <= added1; e++) plan.push([45, e]);
  for (let m = 46; m <= 90; m++) plan.push([m, 0]);
  for (let e = 1; e <= added2; e++) plan.push([90, e]);

  log(0, 0, 'inizio', null, `Inizia la partita tra ${H.name} e ${A.name}.`);

  const subsDone = { home: 0, away: 0 };
  for (const [minute, extra] of plan) {
    if (minute === 45 && extra === 1) {
      log(45, 0, 'recupero', null, `Sono previsti ${added1} minuti di recupero nel primo tempo.`);
    }
    if (minute === 46 && extra === 0) {
      log(45, added1, 'intervallo', null, `Fine del primo tempo: ${H.name} ${hg}-${ag} ${A.name}.`);
      log(46, 0, 'inizio', null, 'Riprende la partita: si gioca il secondo tempo.');
    }
    if (minute === 90 && extra === 1) {
      log(90, 0, 'recupero', null, `Sono previsti ${added2} minuti di recupero nel secondo tempo.`);
    }

    // Possesso: dipende dal centrocampo e dal fattore campo.
    const pHome = clamp(0.5 + (H.midfield + homeAdvantage - A.midfield) / 120, 0.3, 0.7);
    const attackingHome = rng() < pHome;
    const ATT = attackingHome ? H : A;
    const DEF = attackingHome ? A : H;
    stats.home.possession += attackingHome ? 1 : 0;
    stats.away.possession += attackingHome ? 0 : 1;

    // Un'azione d'attacco in questo minuto (circa la metà dei minuti).
    if (rng() < 0.5) {
      const side = ATT.side;
      // ratio 0.5 = squadre pari; sopra 0.5 l'attacco è più forte della difesa avversaria.
      const ratio = clamp(0.5 + (ATT.attack - DEF.defense) / 80, 0.1, 0.9);
      if (rng() < 0.3 + 0.3 * ratio) {
        stats[side].shots += 1;
        if (rng() < 0.45 + 0.2 * ratio) {
          stats[side].onTarget += 1;
          if (rng() < 0.15 + 0.2 * ratio) {
            const scorer = scorerOf(ATT);
            const assister = assisterOf(ATT, scorer);
            if (side === 'home') hg += 1; else ag += 1;
            goals[side].push({ name: scorer.name, minute, extra });
            goalsOf.set(scorer, (goalsOf.get(scorer) || 0) + 1);
            if (assister) assistsOf.set(assister, (assistsOf.get(assister) || 0) + 1);
            const assistText = assister ? `, assist di ${assister.name}` : '';
            log(minute, extra, 'gol', side, `GOL di ${scorer.name} per ${ATT.name}${assistText}.`);
          } else if (rng() < 0.12) {
            log(minute, extra, 'palo', side, `Colpo di ${scorerOf(ATT).name}: il palo salva ${DEF.name}!`);
          } else {
            log(minute, extra, 'parata', side, `${scorerOf(ATT).name} tira in porta, ${keeperOf(DEF).name} para per ${DEF.name}.`);
          }
        } else if (rng() < 0.5) {
          log(minute, extra, 'tiro', side, `Tiro di ${scorerOf(ATT).name} per ${ATT.name}, fuori.`);
        }
      }
    }

    // Disciplina: ammonizioni, rare espulsioni, infortuni.
    for (const team of [H, A]) {
      if (rng() < 0.012) {
        const p = pickWeighted(team.starters.filter((x) => x.role !== 'PO'), rng, () => 1);
        stats[team.side].yellow += 1;
        log(minute, extra, 'ammonizione', team.side, `Ammonito ${p.name} (${team.name}).`);
      }
      if (rng() < 0.0008) {
        const p = pickWeighted(team.starters.filter((x) => x.role !== 'PO'), rng, () => 1);
        stats[team.side].red += 1;
        log(minute, extra, 'espulsione', team.side, `Espulso ${p.name} (${team.name})!`);
      }
      if (rng() < 0.0006) {
        const p = pickWeighted(team.starters, rng, () => 1);
        log(minute, extra, 'infortunio', team.side, `${p.name} resta a terra: ${team.name} perde un uomo per un po'.`);
      }
    }

    // Cambi: fino a tre per squadra, tra il 55' e l'80'.
    if (minute >= 55 && minute <= 80 && minute % 5 === 0 && extra === 0) {
      for (const team of [H, A]) {
        if (subsDone[team.side] < 3 && team.bench.length && rng() < 0.35) {
          const out = pickWeighted(team.starters.filter((x) => x.role !== 'PO'), rng, () => 1);
          const inn = team.bench.shift();
          team.starters = team.starters.map((x) => (x === out ? inn : x));
          team.appeared.add(inn);
          subsDone[team.side] += 1;
          stats[team.side].subs += 1;
          log(minute, extra, 'sostituzione', team.side, `Cambio per ${team.name}: entra ${inn.name}, esce ${out.name}.`);
        }
      }
    }
  }
  log(90, added2, 'fine', null, `Fine della partita: ${H.name} ${hg}-${ag} ${A.name}.`);

  const ratings = [...H.squadAll, ...A.squadAll]
    .filter((p) => H.appeared.has(p) || A.appeared.has(p))
    .map((p) => {
      const g = goalsOf.get(p) || 0;
      const a = assistsOf.get(p) || 0;
      const rating = clamp(6 + (p.overall - 60) / 40 + g * 0.9 + a * 0.4 + (rng() - 0.5) * 0.8, 3, 10);
      return { name: p.name, role: p.role, rating: Math.round(rating * 10) / 10, goals: g, assists: a };
    });

  return { events, hg, ag, goals, stats, ratings };
}

function makeSide(team, side) {
  const lu = lineupOf(team.squad);
  return {
    ...lu,
    name: team.name,
    side,
    squadAll: team.squad,
    appeared: new Set(lu.starters),
  };
}

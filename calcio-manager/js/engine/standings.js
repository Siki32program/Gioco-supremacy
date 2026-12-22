// Classifica calcolata dalle partite giocate di un campionato. Funzione pura.
// Una partita è "giocata" se ha un risultato e non è rinviata (il campo stato è assente).
// Formato partita: [turno, data, indiceCasa, indiceTrasferta, golCasa, golTrasferta, stato?]

export function isPlayed(match) {
  return match[4] !== null && match[5] !== null && match[6] === undefined;
}

export function computeStandings(league, { upToDate = null } = {}) {
  const rows = league.teams.map((t) => ({
    teamId: t.id, name: t.name, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0,
  }));
  const apply = (row, scored, conceded) => {
    row.played += 1;
    row.gf += scored;
    row.ga += conceded;
    if (scored > conceded) { row.won += 1; row.points += 3; }
    else if (scored === conceded) { row.drawn += 1; row.points += 1; }
    else row.lost += 1;
  };
  for (const m of league.matches) {
    if (!isPlayed(m)) continue;
    if (upToDate && m[1] > upToDate) continue;
    const home = rows[m[2]];
    const away = rows[m[3]];
    apply(home, m[4], m[5]);
    apply(away, m[5], m[4]);
  }
  for (const r of rows) r.gd = r.gf - r.ga;
  rows.sort((a, b) =>
    b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.name.localeCompare(b.name, 'it'));
  return rows.map((r, i) => ({ position: i + 1, ...r }));
}

export function countPlayed(league) {
  return league.matches.filter(isPlayed).length;
}

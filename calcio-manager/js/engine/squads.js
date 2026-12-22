// Generazione delle rose: giocatori FITTIZI (nomi di fantasia), costruiti con il seme della carriera.
// Stessa carriera (stesso seme) = stessa rosa. Funzione pura.

const FIRST_NAMES = [
  'Luca', 'Marco', 'Andrea', 'Matteo', 'Davide', 'Lorenzo', 'Julian', 'Tomas', 'Samuel', 'Hugo',
  'Leon', 'Noah', 'Ibrahim', 'Mateo', 'Kenji', 'Jonas', 'Adrian', 'Rafael', 'Diego', 'Oscar',
  'Elias', 'Stefan', 'Ilias', 'Nikolai', 'Emil', 'Felix', 'Yanis', 'Rubén', 'Teo', 'Aron',
];
const LAST_NAMES = [
  'Rossi', 'Bianchi', 'Moretti', 'Conti', 'Greco', 'Serra', 'Vidal', 'Sander', 'Krause', 'Lemaire',
  'Duarte', 'Okafor', 'Berisha', 'Halvorsen', 'Mendes', 'Kowal', 'Fischer', 'Varela', 'Ruiz', 'Novak',
  'Aalto', 'Brandt', 'Costa', 'Ferrante', 'Lombardi', 'Haas', 'Pereira', 'Sokol', 'Reyes', 'Mori',
];

// Ripartizione della rosa: 3 portieri, 8 difensori, 8 centrocampisti, 6 attaccanti (25 giocatori).
export const SQUAD_TEMPLATE = [
  ['PO', 3], ['DF', 8], ['CC', 8], ['AT', 6],
];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function generateSquad({ reputation, rng }) {
  const players = [];
  const pick = (list) => list[Math.floor(rng() * list.length)];
  let number = 1;
  for (const [role, count] of SQUAD_TEMPLATE) {
    for (let i = 0; i < count; i++) {
      const starter = i < (role === 'PO' ? 1 : role === 'AT' ? 3 : 4);
      const age = 18 + Math.floor(rng() * 17);
      // La qualità parte dalla reputazione del club, con uno scarto casuale; le riserve valgono meno.
      const base = 40 + reputation * 0.4 + (rng() * 16 - 8) - (starter ? 0 : 6);
      const overall = clamp(Math.round(base), 35, 90);
      const potential = clamp(overall + Math.round((age < 24 ? 8 : age < 28 ? 3 : 0) * rng()), overall, 92);
      players.push({
        id: `p${number}`,
        name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
        role,
        age,
        number,
        overall,
        potential,
        value: Math.round((overall ** 2) * (age < 26 ? 1.2 : 0.9) * 1000),
        wage: Math.round(overall * 220 / 10) * 10,
      });
      number += 1;
    }
  }
  return players;
}

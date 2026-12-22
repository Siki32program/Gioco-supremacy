// Club di partenza per la fase 1. I dati completi (campionati, stadi, bilanci)
// arrivano nella fase 2, con fonti verificate.
export const CLUBS = [
  { id: 'torino', name: 'Torino FC', city: 'Torino', league: 'Serie A', stadium: 'Stadio Olimpico Grande Torino', reputation: 70 },
  { id: 'juventus', name: 'Juventus FC', city: 'Torino', league: 'Serie A', stadium: 'Allianz Stadium', reputation: 88 },
  { id: 'napoli', name: 'SSC Napoli', city: 'Napoli', league: 'Serie A', stadium: 'Stadio Diego Armando Maradona', reputation: 82 },
  { id: 'bologna', name: 'Bologna FC', city: 'Bologna', league: 'Serie A', stadium: 'Stadio Renato Dall\'Ara', reputation: 68 },
  { id: 'monza', name: 'AC Monza', city: 'Monza', league: 'Serie B', stadium: 'U-Power Stadium', reputation: 52 },
  { id: 'sudtirol', name: 'FC Südtirol', city: 'Bolzano', league: 'Serie B', stadium: 'Stadio Druso', reputation: 45 },
];

export function findClub(id) {
  return CLUBS.find((c) => c.id === id) || null;
}

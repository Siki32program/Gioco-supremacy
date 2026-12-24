// Correzioni manuali delle reputazioni (scala 35-85). Hanno la precedenza sui dati generati.
// Provenienza: "manuale". Usate per gerarchie giudicate assurde nel playtest c45ace4 (fase 6.1).
// Esempio: export const REPUTATION_OVERRIDES = { 'ac-milan': 70 };
export const REPUTATION_OVERRIDES = {
  'rcd-espanyol-de-barcelona': 62, // era 72, pari a Barcellona: un club di seconda fascia non può valere quanto il Barcellona
  'heart-of-midlothian': 62, // era 72: la Scozia ha pochi club e il dato è sopra la media europea
};

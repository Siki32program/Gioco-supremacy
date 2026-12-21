/* Atlante del Potere — configurazione statica: settori, tasse, spese, leggi, organizzazioni, nomi fittizi */
(function (root) {
  'use strict';
  const AP = root.AP = root.AP || {};
  AP.data = AP.data || {};

  // ---- Settori (36) con etichette e categorie ----
  const SECTOR_META = {
    agricoltura: { name: 'Agricoltura', cat: 'Primario', icon: '🌾' },
    allevamento: { name: 'Allevamento', cat: 'Primario', icon: '🐄' },
    pesca: { name: 'Pesca', cat: 'Primario', icon: '🐟' },
    foreste: { name: 'Foreste e legname', cat: 'Primario', icon: '🌲' },
    carbone: { name: 'Carbone', cat: 'Energia', icon: '⛏️' },
    petrolio: { name: 'Petrolio e gas', cat: 'Energia', icon: '🛢️' },
    gas: { name: 'Gas naturale', cat: 'Energia', icon: '🔥' },
    uranio: { name: 'Uranio', cat: 'Energia', icon: '☢️' },
    rinnovabili: { name: 'Rinnovabili', cat: 'Energia', icon: '🌞' },
    alimentare: { name: 'Industria alimentare', cat: 'Industria', icon: '🍝' },
    bevande: { name: 'Bevande', cat: 'Industria', icon: '🍷' },
    tessile: { name: 'Tessile e abbigliamento', cat: 'Industria', icon: '👕' },
    legno: { name: 'Legno e arredamento', cat: 'Industria', icon: '🪑' },
    carta: { name: 'Carta e editoria', cat: 'Industria', icon: '📰' },
    raffinazione: { name: 'Raffinazione e chimica di base', cat: 'Industria', icon: '⚗️' },
    chimica: { name: 'Chimica e materiali', cat: 'Industria', icon: '🧪' },
    farma: { name: 'Farmaceutica e salute', cat: 'Industria', icon: '💊' },
    gomma: { name: 'Gomma e plastica', cat: 'Industria', icon: '🛞' },
    metalli: { name: 'Metalli e siderurgia', cat: 'Industria', icon: '⚙️' },
    elettronica: { name: 'Elettronica e semiconduttori', cat: 'Industria', icon: '💻' },
    elettrico: { name: 'Apparecchi elettrici', cat: 'Industria', icon: '🔌' },
    macchinari: { name: 'Macchinari e robotica', cat: 'Industria', icon: '🤖' },
    auto: { name: 'Automotive', cat: 'Industria', icon: '🚗' },
    altriTrasporti: { name: 'Aerospazio e altri trasporti', cat: 'Industria', icon: '✈️' },
    mobili: { name: 'Mobili e design', cat: 'Industria', icon: '🛋️' },
    giochi: { name: 'Giocattoli e tempo libero', cat: 'Industria', icon: '🎲' },
    energia: { name: 'Produzione di energia', cat: 'Energia', icon: '⚡' },
    acqua: { name: 'Acqua e servizi idrici', cat: 'Servizi', icon: '💧' },
    edilizia: { name: 'Edilizia e infrastrutture', cat: 'Industria', icon: '🏗️' },
    commercio: { name: 'Commercio', cat: 'Servizi', icon: '🛒' },
    trasporti: { name: 'Trasporti e logistica', cat: 'Servizi', icon: '🚚' },
    turismo: { name: 'Turismo e ospitalità', cat: 'Servizi', icon: '🏨' },
    finanza: { name: 'Finanza e assicurazioni', cat: 'Servizi', icon: '🏦' },
    servizi: { name: 'Servizi alle imprese e pubblici', cat: 'Servizi', icon: '🏢' },
    ict: { name: 'ICT, software e IA', cat: 'Servizi', icon: '📡' },
    difesa: { name: 'Difesa e sicurezza', cat: 'Industria', icon: '🛡️' },
  };

  // ---- Tasse (percentuali) ----
  const TAXES = [
    { id: 'irpef', name: 'Imposta sul reddito', base: 'Reddito delle famiglie', def: 30, max: 70, min: 0, wedge: 1.0, growth: -0.035, approval: -0.22, desc: 'Tassa il lavoro e i redditi personali. Alza gettito, riduce i consumi.' },
    { id: 'soc', name: 'Contributi sociali', base: 'Salari lordi', def: 32, max: 65, min: 0, wedge: 0.9, growth: -0.035, approval: -0.18, desc: 'Finanzia pensioni e welfare, pesa sul costo del lavoro.' },
    { id: 'corp', name: 'Imposta sulle società', base: 'Profitti aziendali', def: 25, max: 60, min: 0, wedge: 0.0, growth: -0.05, approval: -0.05, desc: 'Tassa i profitti. Troppo alta scoraggia gli investimenti.' },
    { id: 'iva', name: 'IVA', base: 'Consumi', def: 22, max: 40, min: 5, wedge: 0.6, growth: -0.025, approval: -0.3, desc: 'Imposta sui consumi, colpisce soprattutto i redditi bassi.' },
    { id: 'accise', name: 'Accise su carburanti ed energia', base: 'Consumi energetici', def: 12, max: 40, min: 0, wedge: 0.3, growth: -0.02, approval: -0.18, desc: 'Tassa benzina ed energia. Effetto su inflazione.' },
    { id: 'patrimonio', name: 'Imposta patrimoniale', base: 'Ricchezza delle famiglie', def: 0.5, max: 5, min: 0, step: 0.1, wedge: 0.0, growth: -0.06, approval: -0.1, wealth: true, desc: 'Colpisce grandi patrimoni. Impopolare tra i ceti abbienti.' },
    { id: 'dazi', name: 'Dazi doganali', base: 'Importazioni', def: 3, max: 30, min: 0, wedge: 0.0, growth: -0.03, approval: -0.04, trade: true, desc: 'Proteggono la produzione nazionale ma rincarano le importazioni.' },
    { id: 'tasseTech', name: 'Tassa su IA e robotica', base: 'Profitti tecnologici', def: 0, max: 25, min: 0, wedge: 0.6, growth: -0.02, approval: 0.02, tech: true, desc: 'Compensa la perdita di posti di lavoro da automazione.' }
  ];

  // ---- Spese pubbliche (in % del PIL) ----
  const SPENDING = [
    { id: 'sanita', name: 'Sanità', def: 6.5, min: 0, max: 15, growth: 0.01, approval: 0.12, dev: 0.02, desc: 'Spesa sanitaria pubblica.' },
    { id: 'istruzione', name: 'Istruzione', def: 4.2, min: 0, max: 12, growth: 0.03, approval: 0.08, dev: 0.04, desc: 'Scuola e università: capitale umano.' },
    { id: 'difesa', name: 'Difesa', def: 2.0, min: 0, max: 12, growth: -0.005, approval: 0.02, dev: 0, desc: 'Spesa militare: rafforza le forze armate.' },
    { id: 'infra', name: 'Infrastrutture', def: 3.0, min: 0, max: 10, growth: 0.05, approval: 0.06, dev: 0.01, desc: 'Strade, ferrovie, porti: produttività.' },
    { id: 'ricerca', name: 'Ricerca e sviluppo', def: 1.5, min: 0, max: 8, growth: 0.05, approval: 0.03, dev: 0.03, desc: 'Innovazione e crescita futura.' },
    { id: 'welfare', name: 'Welfare e pensioni', def: 12.0, min: 3, max: 22, growth: -0.005, approval: 0.1, dev: 0.01, desc: 'Sostegno a redditi, pensioni, disoccupati. Riduce povertà.' },
    { id: 'sicurezz', name: 'Ordine pubblico', def: 1.0, min: 0, max: 5, growth: 0, approval: 0.03, dev: 0, stability: 0.25, desc: 'Polizia e sicurezza: stabilizza il paese.' },
    { id: 'ambiente', name: 'Ambiente ed energia pulita', def: 0.8, min: 0, max: 6, growth: 0.005, approval: 0.02, dev: 0.01, green: true, desc: 'Riduce le emissioni e sviluppa le rinnovabili.' },
    { id: 'cultura', name: 'Cultura e turismo', def: 0.5, min: 0, max: 5, growth: 0.005, approval: 0.03, dev: 0, tour: 0.6, desc: 'Promuove cultura, siti e immagine del paese.' }
  ];

  // ---- Leggi / politiche (toggle) ----
  const LAWS = [
    { id: 'pensioni', name: 'Riforma delle pensioni', cost: 25, desc: 'Taglia le pensioni per risanare i conti.',
      support: { growth: 0.45, approval: -6, budget: -0.6 },
      opts: { name: 'Pensioni più generose', neg: { growth: -0.45, approval: 6, budget: 0.6 } } },
    { id: 'sanitaUniv', name: 'Sanità universale', cost: 20, desc: 'Accesso universale alle cure.',
      support: { approval: 5, budget: 0.8, dev: 1.5 },
      opts: { name: 'Sanità privata', neg: { approval: -5, growth: 0.3, budget: -0.5 } } },
    { id: 'istruzioneGratis', name: 'Istruzione gratuita', cost: 20, desc: 'Università e scuola pubblica gratuite.',
      support: { approval: 4, dev: 2.0, budget: 0.5 },
      opts: { name: 'Tasse universitarie', neg: { approval: -3, dev: -1.5 } } },
    { id: 'lavoroFlex', name: 'Mercato del lavoro flessibile', cost: 20, desc: 'Contratti più flessibili: meno disoccupazione ma più malcontento.',
      support: { growth: 0.7, approval: -4, laborFlex: true },
      opts: { name: 'Tutela del lavoro', neg: { growth: -0.4, approval: 3, removeLaborFlex: true } } },
    { id: 'settimanaCorta', name: 'Settimana lavorativa di 4 giorni', cost: 15, desc: 'Più tempo libero, minore produzione.',
      support: { approval: 5, growth: -0.6, workWeek: true },
      opts: { name: 'Settimana standard', neg: {} } },
    { id: 'redditoBase', name: 'Reddito di base universale', cost: 35, desc: 'Sostegno economico incondizionato a tutti i cittadini.',
      support: { approval: 6, budget: 1.5, dev: 1.0, growth: -0.4 },
      opts: { name: 'Nessun reddito di base', neg: { approval: -3 } } },
    { id: 'privatizzazioni', name: 'Programma di privatizzazioni', cost: 25, desc: 'Vende partecipate pubbliche per ridurre il debito.',
      support: { growth: 0.6, approval: -2, debt: -6 },
      opts: { name: 'Tutela delle aziende di Stato', neg: { growth: -0.3, approval: 2 } } },
    { id: 'nucleare', name: 'Programma nucleare civile', cost: 30, desc: 'Energia decarbonizzata e indipendente.',
      support: { growth: 0.7, budget: -1.0, approval: -2, green: 0.5 },
      opts: { name: 'Niente nucleare', neg: { approval: 2 } } },
    { id: 'rinnovabiliObbligo', name: 'Transizione rinnovabile obbligatoria', cost: 30, desc: 'Obbligo di energia pulita per infrastrutture e trasporti.',
      support: { green: 1.0, growth: -0.4, greenPolicy: true },
      opts: { name: 'Transizione graduale', neg: { green: -0.4 } } },
    { id: 'difesaExtra', name: 'Piano di riarmo nazionale', cost: 25, desc: 'Aumenta spesa e prontezza militare.',
      support: { defense: 0.5, budget: 0.5, approval: -2, rearm: true },
      opts: { name: 'Esercito ridimensionato', neg: { defense: -0.4, approval: 2, budget: -0.4, removeRearm: true } } },
    { id: 'levaObbligatoria', name: 'Servizio militare obbligatorio', cost: 20, desc: 'Leva obbligatoria per tutti i giovani.',
      support: { stability: 1, approval: -3, budget: 0.3, growth: -0.1 },
      opts: { name: 'Esercito professionale', neg: { approval: 2 } } },
    { id: 'sorveglianza', name: 'Legge sulla sorveglianza di massa', cost: 25, desc: 'Potenziamento del controllo sui cittadini.',
      support: { stability: 2, freedom: -4, approval: -2, surveillance: true },
      opts: { name: 'Diritti civili rafforzati', neg: { freedom: 3, approval: 2, removeSurveillance: true } } },
    { id: 'immigrazione', name: 'Politica migratoria aperta', cost: 15, desc: 'Più immigrazione regolare: lavoro e demografia, ma tensioni politiche.',
      support: { growth: 0.4, approval: -4, pop: 0.02 },
      opts: { name: 'Controlli migratori', neg: { growth: -0.3, approval: 3 } } },
    { id: 'cannabis', name: 'Legalizzazione della cannabis', cost: 12, desc: 'Mercato legale: nuove entrate e libertà civili.',
      support: { approval: -1, budget: 0.15, freedom: 2 },
      opts: { name: 'Proibizione', neg: { freedom: -1 } } },
    { id: 'patrimonioLusso', name: 'Tassa sui beni di lusso', cost: 12, desc: 'Colpisce i beni di alto valore.',
      support: { approval: -1, budget: 0.25, inequality: 3 },
      opts: { name: 'Nessuna tassa sul lusso', neg: {} } },
    { id: 'prescrizione', name: 'Depenalizzazione dei reati minori', cost: 10, desc: 'Riduce il carico carcerario.',
      support: { freedom: 2, stability: -0.5, approval: -1 },
      opts: { name: 'Mano dura sulla criminalità', neg: { freedom: -1.5, stability: 1, approval: 2 } } },
    { id: 'accordoGlobale', name: 'Accordo climatico globale', cost: 40, desc: 'Impegno internazionale per il clima: serve prestigio e diplomazia.',
      support: { green: 0.8, growth: -0.3, prestige: 3 },
      opts: { name: 'Nessun nuovo accordo', neg: { prestige: -1 } } }
  ];

  // ---- Scelte di risposta {id, testo, effetti} per eventi ----
  const DIFFICULTY = {
    facile: { name: 'Facile', aiAggro: 0.6, eventRate: 0.6, stabilityBonus: 1.2, popularityBonus: 1.1, desc: 'Mondo più tranquillo, AI meno aggressiva.' },
    normale: { name: 'Normale', aiAggro: 1.0, eventRate: 1.0, stabilityBonus: 1.0, popularityBonus: 1.0, desc: 'Equilibrato.' },
    difficile: { name: 'Difficile', aiAggro: 1.4, eventRate: 1.4, stabilityBonus: 0.85, popularityBonus: 0.9, desc: 'Mondo instabile, AI aggressiva.' }
  };

  // ---- Partiti fittizi ----
  const PARTIES = [
    { id: 'P0', name: 'Alleanza democratica', short: 'AD', pos: 'centro', color: '#4da3ff' },
    { id: 'P1', name: 'Partito liberale', short: 'PL', pos: 'centro-destra liberale', color: '#ffd166' },
    { id: 'P2', name: 'Fronte sociale', short: 'FS', pos: 'centro-sinistra', color: '#ff6b6b' },
    { id: 'P3', name: 'Coalizione nazionale', short: 'CN', pos: 'destra conservatrice', color: '#7bd389' },
    { id: 'P4', name: 'Movimento verde', short: 'MV', pos: 'ambientalista', color: '#a0e7a0' },
    { id: 'P5', name: 'Voce popolare', short: 'VP', pos: 'populista', color: '#e0aaff' }
  ];

  // ---- Organizzazioni internazionali ----
  // kind: militare | economica | politica | energetica | commerciale
  // members: array di id (anche paesi IA). maxMembers: 0 = nessun limite
  // weight: chiave del paese usata per i voti: 'gdp' | 'pop' | 'equal'
  // rules: effetti dichiarativi mostrati nella UI e applicati da js/orgs.js
  const ORGS = [
    { id: 'onu', name: 'ONU', short: 'ONU', kind: 'politica', color: '#5b8def', weight: 'equal', maxMembers: 0,
      members: 'all', rivalOf: null,
      rules: { prestige: 1, vote: true, peace: true },
      desc: 'Organizzazione delle Nazioni Unite: forum universale, risoluzioni, missioni di pace.' },
    { id: 'ue', name: 'Unione Europea (fittizia)', short: 'UE', kind: 'economica', color: '#3f7fd6', weight: 'gdp', maxMembers: 32,
      members: ['IT', 'FR', 'DE', 'ES', 'NL', 'SE', 'PL', 'CH', 'UA', 'AT', 'BE', 'PT', 'GR', 'IE', 'DK', 'FI', 'CZ', 'HU', 'RO', 'BG', 'HR', 'SK', 'SI', 'LT', 'LV', 'EE', 'LU', 'MT', 'CY'],
      rivalOf: null,
      rules: { growth: 0.55, trade: 0.25, aid: 0.15, singleMarket: true, vote: true },
      desc: 'Mercato unico: libera circolazione di merci, capitali e persone. Dà crescita e aiuti ai membri. Chi esce perde crescita e mercato.' },
    { id: 'nato', name: 'Alleanza Atlantica (NATO)', short: 'NATO', kind: 'militare', color: '#4da3ff', weight: 'gdp', maxMembers: 34,
      members: ['US', 'CA', 'GB', 'FR', 'DE', 'IT', 'ES', 'NL', 'SE', 'PL', 'TR', 'NO', 'DK', 'BE', 'PT', 'GR', 'CZ', 'HU', 'RO', 'BG', 'HR', 'SK', 'SI', 'LT', 'LV', 'EE', 'IS', 'AL', 'ME', 'MK'],
      rivalOf: 'russo',
      rules: { defense: 0.25, deterrence: 0.3, readiness: 6, vote: true, mutualDefense: true },
      desc: 'Patto di difesa collettiva: chi viene attaccato riceve aiuto dagli alleati. Alza la deterrenza e la prontezza.' },
    { id: 'brics', name: 'BRICS', short: 'BRICS', kind: 'economica', color: '#e8a33d', weight: 'gdp', maxMembers: 20,
      members: ['CN', 'RU', 'IN', 'BR', 'ZA', 'ET', 'IR', 'EG', 'SA', 'ID', 'AR'],
      rivalOf: 'occidente',
      rules: { growth: 0.3, trade: 0.15, finance: 0.12, vote: true },
      desc: 'Blocco delle economie emergenti: banca di sviluppo, commercio in valute locali, alternativa agli occidentali.' },
    { id: 'opec', name: 'OPEC+', short: 'OPEC+', kind: 'energetica', color: '#7bd389', weight: 'equal', maxMembers: 15,
      members: ['SA', 'IR', 'RU', 'NG', 'AE', 'IQ', 'KW', 'DZ', 'LY', 'VE', 'OM'],
      rivalOf: null,
      rules: { oilPrice: 0.12, energyCoordination: true, vote: true },
      desc: 'Coordina la produzione di petrolio: quando è unito tiene alti i prezzi energetici.' },
    { id: 'asean', name: 'ASEAN', short: 'ASEAN', kind: 'commerciale', color: '#e0aaff', weight: 'equal', maxMembers: 12,
      members: ['ID', 'VN', 'SG', 'MY', 'PH', 'TH', 'KH', 'LA', 'MM'],
      rivalOf: null,
      rules: { growth: 0.25, trade: 0.12, vote: true },
      desc: 'Cooperazione del Sud-est asiatico: commercio regionale e crescita.' },
    { id: 'mercosur', name: 'Mercato del Sud', short: 'MERCOSUR', kind: 'commerciale', color: '#ffd166', weight: 'equal', maxMembers: 10,
      members: ['BR', 'AR', 'CL', 'CO', 'PY', 'PE', 'UY'],
      rivalOf: null,
      rules: { growth: 0.25, trade: 0.12, vote: true },
      desc: 'Integrazione commerciale sudamericana: mercato comune e crescita.' },
    { id: 'russo', name: 'Unione Eurasiatica (fittizia)', short: 'UEE', kind: 'militare', color: '#ff6b6b', weight: 'gdp', maxMembers: 12,
      members: ['RU', 'BY', 'KZ', 'AM', 'KG', 'UA'],
      rivalOf: 'nato',
      rules: { defense: 0.2, deterrence: 0.2, readiness: 4, trade: 0.1, vote: true, mutualDefense: true },
      desc: 'Blocco guidato da Mosca: difesa comune e scambi interni.' },
    { id: 'occidente', name: 'Patto Pacifico (fittizio)', short: 'PAC', kind: 'commerciale', color: '#7cf0d0', weight: 'gdp', maxMembers: 30,
      members: ['US', 'JP', 'KR', 'AU', 'CA', 'GB', 'NZ', 'PH', 'SG', 'MX'],
      rivalOf: 'brics',
      rules: { growth: 0.3, trade: 0.18, vote: true },
      desc: 'Intesa commerciale e tecnologica tra economie avanzate del Pacifico e dell Atlantico.' }
  ];

  const REGION_NAMES = { Europa: 'Europa', America: 'Americhe', Asia: 'Asia e Pacifico', Africa: 'Africa', Oceania: 'Oceania', Antartide: 'Antartide' };

  // pool nomi fittizi per aziende
  const COMPANY_PREFIX = ['Nord', 'Atlas', 'Vega', 'Orion', 'Meridian', 'Kairos', 'Solara', 'Nimbus', 'Aurora', 'Zenith', 'Astra', 'Titan', 'Faro', 'Lumen', 'Helios', 'Cobalto', 'Ferro', 'Eolo', 'Terra', 'Mar', 'Argo', 'Iris', 'Nova', 'Delta', 'Sigma', 'Etra', 'Vesper', 'Calliope', 'Dorio', 'Alba', 'Crono', 'Mira', 'Polo', 'Rivo', 'Sette', 'Sintesi', 'Vetta', 'Onda', 'Prisma', 'Quarzo'];
  const COMPANY_SUFFIX = ['Holding', 'Group', 'Industries', 'Corp', 'SpA', 'Costruzioni', 'Energia', 'Food', 'Tech', 'Logistica', 'Servizi', 'Finanziaria', 'Mobility', 'Pharma', 'Lab', 'Retail', 'Lines', 'Systems', 'Materials', 'Partners'];

  const LEADER_FIRST = ['Marco', 'Elena', 'Luca', 'Sofia', 'Andrea', 'Giulia', 'Paolo', 'Chiara', 'Davide', 'Francesca', 'Matteo', 'Alessia', 'Stefano', 'Martina', 'Giorgio', 'Laura', 'Pietro', 'Anna', 'Fabio', 'Silvia', 'Dario', 'Nadia', 'Tomas', 'Ingrid', 'Henrik', 'Klara', 'Viktor', 'Oksana', 'Ivan', 'Petra', 'Hiro', 'Yuki', 'Mei', 'Wei', 'Arjun', 'Priya', 'Omar', 'Layla', 'Kofi', 'Amara', 'Diego', 'Lucia', 'Mateo', 'Camila', 'Rafael', 'Beatriz', 'Carlos', 'Ana', 'Jean', 'Sophie', 'Hans', 'Ursula', 'Olof', 'Freya', 'Paulo', 'Ines'];
  const LEADER_LAST = ['Rossi', 'Bianchi', 'Conti', 'Ferri', 'Gallо', 'Lombardi', 'Moretti', 'Rinaldi', 'Sartori', 'Valenti', 'Duval', 'Lefevre', 'Moreau', 'Bernard', 'Schmidt', 'Keller', 'Weber', 'Vogel', 'Smith', 'Clarke', 'Hughes', 'Doyle', 'Novak', 'Kowalski', 'Zielinski', 'Sokolov', 'Volkov', 'Koval', 'Melnyk', 'Andersen', 'Lindqvist', 'Berg', 'Tanaka', 'Sato', 'Nakamura', 'Chen', 'Wang', 'Li', 'Zhang', 'Kim', 'Park', 'Sharma', 'Patel', 'Singh', 'Rao', 'Al-Farsi', 'Haddad', 'Nasser', 'Mansour', 'Okafor', 'Mensah', 'Diallo', 'Costa', 'Silva', 'Pereira', 'Garcia', 'Lopez', 'Hernandez', 'Torres', 'Morales', 'Yilmaz', 'Demir', 'Kaya', 'Petrov', 'Ivanov'];

  AP.data.config = { SECTOR_META, TAXES, SPENDING, LAWS, DIFFICULTY, PARTIES, ORGS, REGION_NAMES, COMPANY_PREFIX, COMPANY_SUFFIX, LEADER_FIRST, LEADER_LAST };
})(typeof window !== 'undefined' ? window : globalThis);

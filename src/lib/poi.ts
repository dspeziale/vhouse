/**
 * Luoghi interessanti per chi soggiorna (turisti, eventi, trasferte): elenco curato a mano,
 * coordinate approssimate al centro del luogo. Roma in dettaglio, mete principali del Lazio,
 * centri di Firenze e Napoli.
 */
import type { StrPoi, StrPoiKind } from '@/lib/str-labels';

type P = [name: string, lat: number, lon: number, kind: StrPoiKind];

const POI: P[] = [
  // ---- Roma: monumenti e archeologia ----
  ['Colosseo', 41.8902, 12.4922, 'MONUMENTO'],
  ['Foro Romano', 41.8925, 12.4853, 'MONUMENTO'],
  ['Palatino', 41.8894, 12.4875, 'MONUMENTO'],
  ['Circo Massimo', 41.8861, 12.4851, 'MONUMENTO'],
  ['Pantheon', 41.8986, 12.4769, 'MONUMENTO'],
  ['Fontana di Trevi', 41.9009, 12.4833, 'MONUMENTO'],
  ['Piazza di Spagna', 41.9058, 12.4823, 'PIAZZA'],
  ['Piazza Navona', 41.8992, 12.4731, 'PIAZZA'],
  ['Campo de’ Fiori', 41.8956, 12.4722, 'PIAZZA'],
  ['Piazza del Popolo', 41.9107, 12.4763, 'PIAZZA'],
  ['Piazza Venezia e Vittoriano', 41.8946, 12.4831, 'MONUMENTO'],
  ['Campidoglio e Musei Capitolini', 41.8933, 12.4828, 'MUSEO'],
  ['Bocca della Verità', 41.8881, 12.4815, 'MONUMENTO'],
  ['Terme di Caracalla', 41.879, 12.4925, 'MONUMENTO'],
  ['Castel Sant’Angelo', 41.9031, 12.4663, 'MONUMENTO'],
  ['Ara Pacis', 41.9063, 12.4754, 'MUSEO'],
  ['Piramide Cestia', 41.8765, 12.481, 'MONUMENTO'],
  ['Ghetto ebraico', 41.8925, 12.4775, 'QUARTIERE'],
  ['Isola Tiberina', 41.8906, 12.4775, 'MONUMENTO'],
  ['Appia Antica e Catacombe', 41.8587, 12.5108, 'MONUMENTO'],
  ['Parco degli Acquedotti', 41.8556, 12.5578, 'PARCO'],
  ['Ostia Antica (scavi)', 41.7556, 12.292, 'MONUMENTO'],
  // ---- Roma: chiese e Vaticano ----
  ['San Pietro', 41.9022, 12.4539, 'CHIESA'],
  ['Musei Vaticani', 41.9065, 12.4536, 'MUSEO'],
  ['San Giovanni in Laterano', 41.8859, 12.5057, 'CHIESA'],
  ['Santa Maria Maggiore', 41.8976, 12.4984, 'CHIESA'],
  ['San Paolo fuori le Mura', 41.8587, 12.4769, 'CHIESA'],
  ['Santa Maria in Trastevere', 41.8895, 12.4699, 'CHIESA'],
  ['San Pietro in Vincoli', 41.8938, 12.4932, 'CHIESA'],
  // ---- Roma: musei ----
  ['Galleria Borghese', 41.9142, 12.4921, 'MUSEO'],
  ['Palazzo Massimo (Museo Nazionale Romano)', 41.9015, 12.498, 'MUSEO'],
  ['Palazzo Barberini', 41.9033, 12.4897, 'MUSEO'],
  ['Galleria Doria Pamphilj', 41.8977, 12.4815, 'MUSEO'],
  ['MAXXI', 41.9286, 12.4669, 'MUSEO'],
  // ---- Roma: parchi e panorami ----
  ['Villa Borghese', 41.9128, 12.4852, 'PARCO'],
  ['Villa Doria Pamphili', 41.8858, 12.4497, 'PARCO'],
  ['Gianicolo', 41.8919, 12.461, 'PARCO'],
  ['Giardino degli Aranci', 41.8847, 12.4797, 'PARCO'],
  ['Villa Ada', 41.9311, 12.4986, 'PARCO'],
  ['Villa Torlonia', 41.9145, 12.5113, 'PARCO'],
  // ---- Roma: quartieri della vita serale ----
  ['Trastevere', 41.8894, 12.4703, 'QUARTIERE'],
  ['Rione Monti', 41.8954, 12.4935, 'QUARTIERE'],
  ['Testaccio', 41.877, 12.4755, 'QUARTIERE'],
  ['San Lorenzo', 41.897, 12.515, 'QUARTIERE'],
  ['Pigneto', 41.8885, 12.53, 'QUARTIERE'],
  ['Quartiere Coppedè', 41.9183, 12.5, 'QUARTIERE'],
  ['EUR e Colosseo Quadrato', 41.8361, 12.4643, 'QUARTIERE'],
  ['Lido di Ostia (pontile)', 41.7323, 12.2797, 'MARE'],
  // ---- Roma: eventi, congressi, università, ospedali ----
  ['Auditorium Parco della Musica', 41.9295, 12.4745, 'EVENTI'],
  ['Stadio Olimpico', 41.9339, 12.4547, 'EVENTI'],
  ['La Nuvola (congressi EUR)', 41.834, 12.47, 'EVENTI'],
  ['Fiera di Roma', 41.802, 12.329, 'EVENTI'],
  ['Cinecittà', 41.853, 12.576, 'EVENTI'],
  ['Università La Sapienza', 41.903, 12.514, 'UNIVERSITA'],
  ['Università Roma Tre', 41.864, 12.479, 'UNIVERSITA'],
  ['Policlinico Gemelli', 41.931, 12.429, 'OSPEDALE'],
  ['Policlinico Umberto I', 41.907, 12.513, 'OSPEDALE'],
  ['Ospedale Bambino Gesù', 41.8966, 12.4614, 'OSPEDALE'],
  // ---- Roma: stazioni e aeroporti ----
  ['Stazione Termini', 41.901, 12.5016, 'STAZIONE'],
  ['Stazione Tiburtina', 41.9104, 12.5306, 'STAZIONE'],
  ['Stazione Trastevere', 41.873, 12.466, 'STAZIONE'],
  ['Stazione Ostiense', 41.8722, 12.484, 'STAZIONE'],
  ['Stazione San Pietro', 41.8975, 12.4555, 'STAZIONE'],
  ['Aeroporto di Fiumicino', 41.8003, 12.2389, 'AEROPORTO'],
  ['Aeroporto di Ciampino', 41.7994, 12.5949, 'AEROPORTO'],
  // ---- Lazio ----
  ['Villa d’Este', 41.9629, 12.7958, 'MONUMENTO'],
  ['Villa Adriana', 41.9426, 12.7745, 'MONUMENTO'],
  ['Palazzo Papale di Castel Gandolfo', 41.7469, 12.6503, 'MONUMENTO'],
  ['Lago Albano', 41.75, 12.66, 'LAGO'],
  ['Villa Aldobrandini (Frascati)', 41.8063, 12.68, 'MONUMENTO'],
  ['Castello Odescalchi (Bracciano)', 42.1037, 12.1757, 'MONUMENTO'],
  ['Lago di Bracciano', 42.12, 12.23, 'LAGO'],
  ['Civita di Bagnoregio', 42.6275, 12.1137, 'MONUMENTO'],
  ['Palazzo dei Papi (Viterbo)', 42.414, 12.1035, 'MONUMENTO'],
  ['Lago di Bolsena', 42.645, 11.986, 'LAGO'],
  ['Necropoli della Banditaccia (Cerveteri)', 42.0072, 12.1069, 'MONUMENTO'],
  ['Necropoli di Tarquinia', 42.256, 11.77, 'MONUMENTO'],
  ['Centro storico di Gaeta', 41.211, 13.572, 'MARE'],
  ['Sperlonga', 41.26, 13.433, 'MARE'],
  ['Tempio di Giove Anxur (Terracina)', 41.288, 13.257, 'MONUMENTO'],
  ['Sabaudia e lago di Paola', 41.3, 13.029, 'MARE'],
  ['Parco del Circeo', 41.234, 13.095, 'PARCO'],
  ['Porto di Anzio', 41.447, 12.627, 'MARE'],
  ['Monasteri di Subiaco', 41.918, 13.105, 'CHIESA'],
  ['Centro storico di Anagni', 41.743, 13.158, 'MONUMENTO'],
  ['Abbazia di Montecassino', 41.49, 13.814, 'CHIESA'],
  ['Abbazia di Fossanova', 41.438, 13.196, 'CHIESA'],
  ['Centro storico di Rieti', 42.404, 12.862, 'MONUMENTO'],
  // ---- Firenze ----
  ['Duomo di Firenze', 43.7731, 11.256, 'CHIESA'],
  ['Galleria degli Uffizi', 43.7678, 11.2553, 'MUSEO'],
  ['Ponte Vecchio', 43.768, 11.2531, 'MONUMENTO'],
  ['Palazzo Pitti e Boboli', 43.7651, 11.25, 'MUSEO'],
  ['Galleria dell’Accademia', 43.7768, 11.2586, 'MUSEO'],
  ['Santa Croce', 43.7686, 11.2623, 'CHIESA'],
  ['Piazzale Michelangelo', 43.7629, 11.265, 'PARCO'],
  ['Stazione Santa Maria Novella', 43.7765, 11.248, 'STAZIONE'],
  // ---- Napoli ----
  ['Piazza del Plebiscito', 40.8359, 14.2488, 'PIAZZA'],
  ['Museo Archeologico Nazionale', 40.8535, 14.2508, 'MUSEO'],
  ['Duomo di Napoli', 40.8524, 14.26, 'CHIESA'],
  ['Cappella Sansevero', 40.8494, 14.2546, 'MUSEO'],
  ['Castel dell’Ovo e lungomare', 40.8283, 14.2475, 'MARE'],
  ['Quartieri Spagnoli', 40.842, 14.246, 'QUARTIERE'],
  ['Stazione Napoli Centrale', 40.853, 14.272, 'STAZIONE'],
];

const km = (a: [number, number], b: [number, number]) => {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLon = ((b[1] - a[1]) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** minuti a piedi: in linea d'aria × 1,3 per le strade, a 4,8 km/h */
const walkMin = (d: number) => Math.max(1, Math.round(((d * 1.3) / 4.8) * 60));

/**
 * Luoghi interessanti vicino a una posizione: fino a 8 entro 2,5 km (a piedi), più la stazione
 * più vicina (entro 6 km) e l'aeroporto (entro 30 km). Se a piedi sono meno di 3, si arriva a 4 con le mete entro 25 km.
 */
export function nearbyPois(pos: [number, number]): StrPoi[] {
  const all = POI.map(([name, lat, lon, kind]) => ({ name, kind, km: km(pos, [lat, lon]) })).sort((a, b) => a.km - b.km);
  // il quartiere in cui si trova già l'immobile non è un "luogo vicino"
  const cand = all.filter((x) => x.kind !== 'AEROPORTO' && !(x.kind === 'QUARTIERE' && x.km < 0.4));
  const out = cand.filter((x) => x.km <= 2.5).slice(0, 8);
  // a piedi poco o niente: aggiungi le mete più vicine raggiungibili in auto
  if (out.length < 3) out.push(...cand.filter((x) => x.km > 2.5 && x.km <= 25 && x.kind !== 'STAZIONE').slice(0, 4 - out.length));
  const station = all.find((x) => x.kind === 'STAZIONE' && x.km <= 6);
  if (station && !out.includes(station)) out.push(station);
  const airport = all.find((x) => x.kind === 'AEROPORTO' && x.km <= 30);
  if (airport) out.push(airport);
  return out.map((x) => ({ name: x.name, kind: x.kind, km: Math.round(x.km * 10) / 10, walkMin: x.km <= 2.5 ? walkMin(x.km) : null }));
}

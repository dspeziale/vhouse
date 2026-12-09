import { JUNK_ADVERTISER_NAMES } from '../src/lib/connectors/advertiser-name';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { CONNECTOR_DEFINITIONS } from '../src/lib/connectors/registry';
import { approximateCoordinates } from '../src/lib/connectors/geo-fallback';
import { detectGeo } from '../src/lib/connectors/listing-extract';

const prisma = new PrismaClient();

const ROME_LOCATIONS = [
  { name: 'Centro Storico', slug: 'centro-storico', type: 'QUARTIERE', municipio: 'Municipio I', lat: 41.8986, lng: 12.4768 },
  { name: 'Prati', slug: 'prati', type: 'QUARTIERE', municipio: 'Municipio I', lat: 41.9082, lng: 12.4596 },
  { name: 'Trastevere', slug: 'trastevere', type: 'QUARTIERE', municipio: 'Municipio I', lat: 41.8897, lng: 12.4706 },
  { name: 'Parioli', slug: 'parioli', type: 'QUARTIERE', municipio: 'Municipio II', lat: 41.9265, lng: 12.4872 },
  { name: 'Trieste', slug: 'trieste', type: 'QUARTIERE', municipio: 'Municipio II', lat: 41.9234, lng: 12.5078 },
  { name: 'Salario', slug: 'salario', type: 'QUARTIERE', municipio: 'Municipio II', lat: 41.9165, lng: 12.4995 },
  { name: 'Flaminio', slug: 'flaminio', type: 'QUARTIERE', municipio: 'Municipio II', lat: 41.9278, lng: 12.4675 },
  { name: 'San Lorenzo', slug: 'san-lorenzo', type: 'QUARTIERE', municipio: 'Municipio II', lat: 41.8988, lng: 12.5152 },
  { name: 'Montesacro', slug: 'montesacro', type: 'QUARTIERE', municipio: 'Municipio III', lat: 41.9436, lng: 12.5338 },
  { name: 'Talenti', slug: 'talenti', type: 'QUARTIERE', municipio: 'Municipio III', lat: 41.9491, lng: 12.5533 },
  { name: 'Tiburtina', slug: 'tiburtina', type: 'QUARTIERE', municipio: 'Municipio IV', lat: 41.9102, lng: 12.5334 },
  { name: 'Pigneto', slug: 'pigneto', type: 'QUARTIERE', municipio: 'Municipio V', lat: 41.8891, lng: 12.5276 },
  { name: 'Tor Bella Monaca', slug: 'tor-bella-monaca', type: 'QUARTIERE', municipio: 'Municipio VI', lat: 41.8654, lng: 12.6345 },
  { name: 'San Giovanni', slug: 'san-giovanni', type: 'QUARTIERE', municipio: 'Municipio VII', lat: 41.8842, lng: 12.5112 },
  { name: 'Appio Latino', slug: 'appio-latino', type: 'QUARTIERE', municipio: 'Municipio VII', lat: 41.8746, lng: 12.5142 },
  { name: 'Tuscolano', slug: 'tuscolano', type: 'QUARTIERE', municipio: 'Municipio VII', lat: 41.8615, lng: 12.5484 },
  { name: 'Cinecittà', slug: 'cinecitta', type: 'QUARTIERE', municipio: 'Municipio VII', lat: 41.8511, lng: 12.5702 },
  { name: 'Garbatella', slug: 'garbatella', type: 'QUARTIERE', municipio: 'Municipio VIII', lat: 41.8621, lng: 12.4871 },
  { name: 'Ostiense', slug: 'ostiense', type: 'QUARTIERE', municipio: 'Municipio VIII', lat: 41.8712, lng: 12.4812 },
  { name: 'EUR', slug: 'eur', type: 'QUARTIERE', municipio: 'Municipio IX', lat: 41.8321, lng: 12.4709 },
  { name: 'Laurentina', slug: 'laurentina', type: 'QUARTIERE', municipio: 'Municipio IX', lat: 41.8256, lng: 12.4852 },
  { name: 'Ostia', slug: 'ostia', type: 'QUARTIERE', municipio: 'Municipio X', lat: 41.7322, lng: 12.2798 },
  { name: 'Acilia', slug: 'acilia', type: 'QUARTIERE', municipio: 'Municipio X', lat: 41.7812, lng: 12.3522 },
  { name: 'Monteverde', slug: 'monteverde', type: 'QUARTIERE', municipio: 'Municipio XII', lat: 41.8781, lng: 12.4533 },
  { name: 'Aurelio', slug: 'aurelio', type: 'QUARTIERE', municipio: 'Municipio XIII', lat: 41.8965, lng: 12.4265 },
  { name: 'Boccea', slug: 'boccea', type: 'QUARTIERE', municipio: 'Municipio XIII', lat: 41.9032, lng: 12.4041 },
  { name: 'Balduina', slug: 'balduina', type: 'QUARTIERE', municipio: 'Municipio XIV', lat: 41.9182, lng: 12.4411 },
  { name: 'Fleming', slug: 'fleming', type: 'QUARTIERE', municipio: 'Municipio XV', lat: 41.9462, lng: 12.4731 },
  { name: 'Cassia', slug: 'cassia', type: 'QUARTIERE', municipio: 'Municipio XV', lat: 41.9642, lng: 12.4422 },
  { name: 'Frascati', slug: 'frascati', type: 'COMUNE', municipio: 'Città Metropolitana', lat: 41.8077, lng: 12.6806 },
  { name: 'Fiumicino', slug: 'fiumicino', type: 'COMUNE', municipio: 'Città Metropolitana', lat: 41.7667, lng: 12.2333 },
] as const;

const VENDITORI_STAGES = [
  { code: 'VEND_1_NUOVO', name: 'Nuovo potenziale contatto', sortOrder: 1, color: '#64748b' },
  { code: 'VEND_2_VERIFICA', name: 'Da verificare', sortOrder: 2, color: '#0284c7' },
  { code: 'VEND_3_CONTATTARE', name: 'Da contattare', sortOrder: 3, color: '#2563eb' },
  { code: 'VEND_4_PRIMO_CONTATTO', name: 'Primo contatto', sortOrder: 4, color: '#7c3aed' },
  { code: 'VEND_5_APPUNTAMENTO', name: 'Appuntamento fissato', sortOrder: 5, color: '#d97706' },
  { code: 'VEND_6_VALUTAZIONE', name: 'Valutazione immobile', sortOrder: 6, color: '#ea580c' },
  { code: 'VEND_7_PROPOSTA', name: 'Proposta di incarico', sortOrder: 7, color: '#0d9488' },
  { code: 'VEND_8_INCARICO', name: 'Incarico acquisito', sortOrder: 8, color: '#059669' },
  { code: 'VEND_9_CONCLUSO', name: 'Concluso', sortOrder: 9, color: '#0f172a' },
  { code: 'VEND_10_NON_INTERESSATO', name: 'Non interessato', sortOrder: 10, color: '#94a3b8' },
];

const ACQUIRENTI_STAGES = [
  { code: 'ACQ_1_NUOVO', name: 'Nuovo cliente', sortOrder: 1, color: '#64748b' },
  { code: 'ACQ_2_QUALIFICAZIONE', name: 'Qualificazione', sortOrder: 2, color: '#0284c7' },
  { code: 'ACQ_3_RICERCA', name: 'Ricerca immobile', sortOrder: 3, color: '#2563eb' },
  { code: 'ACQ_4_PROPOSTI', name: 'Immobili proposti', sortOrder: 4, color: '#7c3aed' },
  { code: 'ACQ_5_VISITA', name: 'Visita programmata', sortOrder: 5, color: '#d97706' },
  { code: 'ACQ_6_TRATTATIVA', name: 'Trattativa', sortOrder: 6, color: '#0d9488' },
  { code: 'ACQ_7_PROPOSTA', name: 'Proposta', sortOrder: 7, color: '#059669' },
  { code: 'ACQ_8_CONCLUSA', name: 'Compravendita conclusa', sortOrder: 8, color: '#0f172a' },
  { code: 'ACQ_9_NON_INTERESSATO', name: 'Non interessato', sortOrder: 9, color: '#94a3b8' },
];

async function main() {
  const adminHash = await bcrypt.hash('RomaAdmin2026!', 12);
  const agentHash = await bcrypt.hash('RomaAgente2026!', 12);

  await prisma.user.upsert({
    where: { email: 'admin@romarealestate.it' },
    update: {},
    create: {
      email: 'admin@romarealestate.it',
      name: 'Amministratore',
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { email: 'agente@romarealestate.it' },
    update: {},
    create: {
      email: 'agente@romarealestate.it',
      name: 'Agente Immobiliare',
      passwordHash: agentHash,
      role: 'AGENT',
    },
  });

  for (const loc of ROME_LOCATIONS) {
    await prisma.location.upsert({
      where: { slug: loc.slug },
      update: {},
      create: {
        name: loc.name,
        slug: loc.slug,
        type: loc.type,
        municipality: loc.type === 'COMUNE' ? loc.name : 'Roma',
        municipio: loc.municipio,
        latitude: loc.lat,
        longitude: loc.lng,
      },
    });
  }

  for (const def of CONNECTOR_DEFINITIONS) {
    await prisma.source.upsert({
      where: { code: def.code },
      update: {
        name: def.name,
        authorizationStatus: def.authorizationStatus,
        authRequirements: def.authRequirements,
        isDemo: false,
      },
      create: {
        code: def.code,
        name: def.name,
        type: def.type,
        status: def.defaultStatus,
        authorizationStatus: def.authorizationStatus,
        authRequirements: def.authRequirements,
        isDemo: false,
      },
    });
  }

  for (const st of VENDITORI_STAGES) {
    await prisma.dealStage.upsert({
      where: { code: st.code },
      update: { name: st.name, sortOrder: st.sortOrder, color: st.color },
      create: { pipelineType: 'VENDITORI', ...st },
    });
  }

  for (const st of ACQUIRENTI_STAGES) {
    await prisma.dealStage.upsert({
      where: { code: st.code },
      update: { name: st.name, sortOrder: st.sortOrder, color: st.color },
      create: { pipelineType: 'ACQUIRENTI', ...st },
    });
  }

  // nomi dell'inserzionista che non sono nomi ("Informazioni utente", "Agenzia"…): si tolgono
  const junk = await prisma.property.updateMany({
    where: { advertiserName: { in: JUNK_ADVERTISER_NAMES, mode: 'insensitive' } },
    data: { advertiserName: null },
  });
  if (junk.count) console.log(`Nomi inserzionista finti tolti: ${junk.count}`);

  // Immobili importati senza coordinate: centroide approssimativo di zona/comune per la mappa
  const missingCoords = await prisma.property.findMany({
    where: { OR: [{ latitude: null }, { longitude: null }] },
    select: { id: true, comune: true, quartiere: true, title: true, description: true },
  });
  let geoFilled = 0;
  for (const p of missingCoords) {
    // zona persa nelle importazioni precedenti: si ricostruisce da titolo/descrizione
    let quartiere = p.quartiere;
    if (!quartiere) {
      const geo = detectGeo(p.title, p.description.slice(0, 1500));
      if (geo.quartiere && (geo.comune ?? p.comune) === p.comune) quartiere = geo.quartiere;
    }
    const c = approximateCoordinates(p.comune, quartiere, p.id);
    if (!c) continue;
    await prisma.property.update({ where: { id: p.id }, data: { ...c, ...(quartiere ? { quartiere } : {}) } });
    geoFilled++;
  }
  if (missingCoords.length) {
    console.log(`Coordinate approssimative assegnate a ${geoFilled}/${missingCoords.length} immobili.`);
  }

  console.log('Structural seed completed (no demo properties).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { prisma } from '@/lib/prisma';
import type { PropertyType } from '@prisma/client';
import { italiaOmiBand } from '@/lib/geo/omi-italia';

// Tipologie confrontabili tra loro per il prezzo al mq
const PROPERTY_TYPE_GROUPS: PropertyType[][] = [
  ['APPARTAMENTO', 'ATTICO', 'LOFT'],
  ['VILLA', 'VILLINO', 'STABILE'],
  ['NEGOZIO', 'UFFICIO'],
  ['TERRENO'],
  ['ALTRO'],
];

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface OpportunityScoringWeights {
  priceDeviationWeight: number; // default 40
  priceReductionWeight: number; // default 20
  daysOnMarketWeight: number; // default 15
  featuresConditionWeight: number; // default 15
  zoneDemandWeight: number; // default 10
}

export const DEFAULT_SCORING_WEIGHTS: OpportunityScoringWeights = {
  priceDeviationWeight: 40,
  priceReductionWeight: 20,
  daysOnMarketWeight: 15,
  featuresConditionWeight: 15,
  zoneDemandWeight: 10,
};

export async function analyzePropertyOpportunity(
  propertyId: string,
  weights: OpportunityScoringWeights = DEFAULT_SCORING_WEIGHTS
) {
  const property = await prisma.property.findUnique({
    where: { id: propertyId },
    include: {
      features: true,
      priceHistory: { orderBy: { recordedAt: 'desc' } },
      location: true,
    },
  });

  if (!property) {
    throw new Error('Immobile non trovato');
  }

  // Comparabili: stessa tipologia omogenea e stesso comune; riferimento = MEDIANA €/mq
  // (robusta rispetto a immobili di lusso o fuori scala). Prima la zona, poi il comune.
  const sameGroupTypes = PROPERTY_TYPE_GROUPS.find((g) => g.includes(property.propertyType)) ?? [property.propertyType];
  const comuneComparables = await prisma.property.findMany({
    where: {
      id: { not: property.id },
      status: { in: ['ACTIVE', 'PRICE_REDUCED'] },
      isDemoData: false,
      propertyType: { in: sameGroupTypes },
      // vendite con vendite, affitti con affitti (per gli affitti il prezzo è il canone)
      contractType: property.contractType,
      comune: { equals: property.comune, mode: 'insensitive' },
    },
    select: { pricePerSqm: true, quartiere: true },
  });
  const zoneComparables = property.quartiere
    ? comuneComparables.filter((c) => (c.quartiere || '').toLowerCase() === property.quartiere!.toLowerCase())
    : [];

  let comparables = zoneComparables;
  let zoneAvgAskingSqm = property.pricePerSqm;
  let confidenceLevel: 'ALTA' | 'MEDIA' | 'BASSA' = 'BASSA';
  // fattore di attenuazione dello scostamento quando il riferimento non è la zona
  let deviationFactor = 1;
  // il riferimento è la zona (comparabili di zona o OMI), non il comune
  let zoneBased = false;
  let regionalOmi: ReturnType<typeof italiaOmiBand> = null;

  if (zoneComparables.length >= 3) {
    zoneAvgAskingSqm = median(zoneComparables.map((c) => c.pricePerSqm));
    confidenceLevel = zoneComparables.length >= 6 ? 'ALTA' : 'MEDIA';
    zoneBased = true;
  } else if (property.contractType === 'VENDITA' && property.location?.omiMinSqm && property.location?.omiMaxSqm) {
    zoneAvgAskingSqm = (property.location.omiMinSqm + property.location.omiMaxSqm) / 2;
    confidenceLevel = 'MEDIA';
    zoneBased = true;
  } else if (property.comune !== 'Roma' && (regionalOmi = italiaOmiBand(property)) && (property.contractType === 'VENDITA' || regionalOmi.rentBand)) {
    // regioni aperte: quotazione OMI della zona (o mediana delle zone centrali del comune); per gli affitti il canone €/mq al mese
    const b = property.contractType === 'VENDITA' ? regionalOmi.band : regionalOmi.rentBand!;
    zoneAvgAskingSqm = (b[0] + b[1]) / 2;
    confidenceLevel = regionalOmi.scope === 'zona' ? 'MEDIA' : 'BASSA';
    if (regionalOmi.scope === 'comune') deviationFactor = 0.7;
    zoneBased = true;
  } else if (comuneComparables.length >= 3) {
    // riferimento comunale: troppo eterogeneo (es. tutta Roma) per un segnale pieno
    comparables = comuneComparables;
    zoneAvgAskingSqm = median(comuneComparables.map((c) => c.pricePerSqm));
    confidenceLevel = 'BASSA';
    deviationFactor = 0.35;
  } else if (comuneComparables.length > 0) {
    comparables = comuneComparables;
    zoneAvgAskingSqm = median(comuneComparables.map((c) => c.pricePerSqm));
    deviationFactor = 0.35;
  }

  const rawDeviationPct = ((property.pricePerSqm - zoneAvgAskingSqm) / Math.max(zoneAvgAskingSqm, 1)) * 100;
  // scostamento mostrato: quello reale; per il punteggio si usa quello attenuato
  const deviationPct = Number(rawDeviationPct.toFixed(1));
  const scoringDeviation = rawDeviationPct * deviationFactor;

  // 1. Price deviation score (0..40) - negative deviation = cheaper asking price than zone comparables
  let priceScore = weights.priceDeviationWeight * 0.4;
  if (scoringDeviation <= -15) priceScore = weights.priceDeviationWeight;
  else if (scoringDeviation <= -8) priceScore = weights.priceDeviationWeight * 0.85;
  else if (scoringDeviation <= -3) priceScore = weights.priceDeviationWeight * 0.65;
  else if (scoringDeviation <= 3) priceScore = weights.priceDeviationWeight * 0.45;
  else if (scoringDeviation <= 10) priceScore = weights.priceDeviationWeight * 0.25;
  else priceScore = weights.priceDeviationWeight * 0.1;

  // 2. Price reduction score (0..20)
  const reductions = property.priceHistory.filter((h) => (h.changePct ?? 0) < 0);
  const totalDropPct = reductions.reduce((acc, r) => acc + Math.abs(r.changePct ?? 0), 0);
  let reductionScore = 0;
  if (totalDropPct >= 10) reductionScore = weights.priceReductionWeight;
  else if (totalDropPct >= 5) reductionScore = weights.priceReductionWeight * 0.75;
  else if (reductions.length > 0) reductionScore = weights.priceReductionWeight * 0.5;

  // 3. Days on market (0..15) -> longer permanence may indicate negotiation margin
  let domScore = weights.daysOnMarketWeight * 0.3;
  if (property.daysOnMarket >= 120) domScore = weights.daysOnMarketWeight;
  else if (property.daysOnMarket >= 60) domScore = weights.daysOnMarketWeight * 0.75;
  else if (property.daysOnMarket >= 30) domScore = weights.daysOnMarketWeight * 0.5;

  // 4. Features & Condition (0..15)
  let featScore = 0;
  if (property.features?.hasTerrace) featScore += 4;
  if (property.features?.hasElevator) featScore += 3;
  if (property.features?.hasBalcony) featScore += 2;
  if (property.features?.hasGarage || property.features?.hasParking) featScore += 3;
  if (property.condition === 'DA_RISTRUTTURARE') featScore += 3; // value-add potential
  else if (property.condition === 'RISTRUTTURATO' || property.condition === 'NUOVA_COSTRUZIONE') featScore += 2;
  featScore = Math.min(weights.featuresConditionWeight, featScore);

  // 5. Zone demand / OMI alignment (0..10)
  const zoneScore = property.location?.isMonitored ? weights.zoneDemandWeight * 0.8 : weights.zoneDemandWeight * 0.5;

  // Dati non forniti dalla fonte (tipico degli annunci importati): la componente non viene
  // conteggiata né a favore né contro, e il punteggio viene normalizzato sulle componenti note.
  const f = property.features;
  const featuresKnown =
    Boolean(f && (f.hasTerrace || f.hasElevator || f.hasBalcony || f.hasGarage || f.hasParking || f.hasGarden)) ||
    property.condition !== 'BUONO';
  const reductionKnown = property.priceHistory.length > 1;
  const publishedKnown = Math.abs(property.publishedAt.getTime() - property.createdAt.getTime()) > 60 * 60 * 1000;
  const domKnown = publishedKnown || property.daysOnMarket > 0;

  const parts = [
    { score: priceScore, max: weights.priceDeviationWeight, known: true },
    { score: reductionScore, max: weights.priceReductionWeight, known: reductionKnown },
    { score: domScore, max: weights.daysOnMarketWeight, known: domKnown },
    { score: featScore, max: weights.featuresConditionWeight, known: featuresKnown },
    { score: zoneScore, max: weights.zoneDemandWeight, known: true },
  ];
  const knownMax = parts.filter((p) => p.known).reduce((a, p) => a + p.max, 0);
  const knownScore = parts.filter((p) => p.known).reduce((a, p) => a + p.score, 0);
  const totalMax = parts.reduce((a, p) => a + p.max, 0);
  // Con dati parziali il punteggio normalizzato viene avvicinato al valore neutro (50) in proporzione
  // ai dati mancanti: evita che poche componenti note producano score estremi (es. con solo prezzo e
  // zona note, ≥75 solo per immobili almeno ~15% sotto la media di zona).
  const knownFraction = knownMax / totalMax;
  const rawNormalized = knownMax > 0 ? (knownScore / knownMax) * totalMax : 0;
  const shrink = 0.5 + 0.5 * knownFraction;
  const normalized = totalMax / 2 + (rawNormalized - totalMax / 2) * shrink;
  const missingData = parts.filter((p) => !p.known).length > 0;

  const opportunityScore = Math.min(100, Math.max(0, Math.round(normalized)));

  // Strengths & Risks
  const strengths: string[] = [];
  const risks: string[] = [];

  if (deviationPct <= -5) {
    strengths.push(
      `Prezzo richiesto inferiore del ${Math.abs(deviationPct)}% rispetto alla mediana dei comparabili ${
        deviationFactor < 1 ? `del comune di ${property.comune} (zona non disponibile: segnale attenuato)` : 'in zona'
      }`
    );
  }
  if (reductions.length > 0) {
    strengths.push(`Prezzo già ribassato (${totalDropPct.toFixed(1)}% complessivo), possibile disponibilità alla trattativa`);
  }
  if (property.features?.hasTerrace) strengths.push('Presenza di terrazzo, elemento molto richiesto sul mercato romano');
  if (property.features?.hasElevator) strengths.push('Stabile dotato di ascensore');
  if (property.features?.hasGarage || property.features?.hasParking) strengths.push('Pertinenza auto (box o posto auto)');
  if (property.daysOnMarket >= 90) {
    strengths.push(`Permanenza online di ${property.daysOnMarket} giorni: potenziale margine negoziale`);
  }

  if (deviationPct > 8) {
    risks.push(`Prezzo richiesto superiore del ${deviationPct}% rispetto ai comparabili rilevati`);
  }
  if (property.condition === 'DA_RISTRUTTURARE') {
    risks.push('Richiede interventi di ristrutturazione: stimare capex prima della proposta');
  }
  if (!property.isAddressVerified) {
    risks.push('Localizzazione esatta non ancora verificata: confermare via e contesto condominiale');
  }
  if (!property.features?.hasElevator && property.floor && !['T', '0', '1', 'Piano Terra'].includes(property.floor)) {
    risks.push(`Piano ${property.floor} senza ascensore: possibile impatto sulla rivendibilità`);
  }
  if (confidenceLevel === 'BASSA') {
    risks.push('Numero ridotto di comparabili in zona nel database: attendibilità statistica parziale');
  }
  if (missingData) {
    risks.push(
      'Dati parziali dalla fonte (dotazioni, storico prezzi o data di pubblicazione non disponibili): score normalizzato sulle sole componenti note'
    );
  }
  if (property.title.startsWith('[ASTA]')) {
    strengths.push('Asta giudiziaria: prezzo base d’asta, verificare offerta minima, perizia e stato di occupazione');
    risks.push('Vendita giudiziaria: tempi e condizioni di aggiudicazione, possibile occupazione dell’immobile');
  }

  const estimatedNegotiation =
    property.daysOnMarket >= 90 || reductions.length > 0
      ? '8% - 14% sul prezzo richiesto (stima indicativa)'
      : '4% - 8% sul prezzo richiesto (stima indicativa)';

  let summary = `Immobile in ${property.quartiere || property.comune} proposto a ${property.price.toLocaleString('it-IT')} € (${property.pricePerSqm.toLocaleString('it-IT')} €/mq richiesti) contro una media di zona rilevata di ${Math.round(zoneAvgAskingSqm).toLocaleString('it-IT')} €/mq richiesti (scostamento ${deviationPct > 0 ? '+' : ''}${deviationPct}%). `;
  if (opportunityScore >= 75) {
    summary += 'Profilo ad alta attrattività commerciale: consigliata verifica documentale e contatto prioritario.';
  } else if (opportunityScore >= 55) {
    summary += 'Profilo interessante da monitorare, soprattutto in ottica di trattativa mirata o per acquirenti in target.';
  } else {
    summary += 'Prezzo richiesto allineato o superiore alla media di zona; valutare solo in presenza di caratteristiche specifiche richieste dal cliente.';
  }

  let modelUsed = 'deterministic-v1';

  // Optional Gemini enhancement if GEMINI_API_KEY is configured
  if (process.env.GEMINI_API_KEY) {
    try {
      const prompt = `Sei un analista immobiliare esperto del mercato di Roma. Scrivi una sintesi professionale di massimo 3 frasi in italiano per un agente immobiliare.
Dati:
- Immobile: ${property.title} (${property.quartiere || property.comune})
- Prezzo richiesto: €${property.price} (€${property.pricePerSqm}/mq), Superficie: ${property.surfaceSqm} mq
- Media prezzo richiesto comparabili in zona: €${Math.round(zoneAvgAskingSqm)}/mq (scostamento: ${deviationPct}%)
- Stato: ${property.condition}, Giorni online: ${property.daysOnMarket}, Opportunity Score: ${opportunityScore}/100
- Punti di forza: ${strengths.join('; ')}
- Criticità: ${risks.join('; ')}
IMPORTANTE: Distingui sempre tra "prezzo richiesto" e "prezzo effettivo di compravendita" e non presentare mai questa analisi come una perizia ufficiale.`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text && typeof text === 'string') {
          summary = text.trim();
          modelUsed = 'gemini-2.5-flash';
        }
      }
    } catch {
      // Fallback gracefully to deterministic summary
    }
  }

  const scoringBreakdown = {
    priceScore: Math.round(priceScore),
    reductionScore: Math.round(reductionScore),
    domScore: Math.round(domScore),
    featScore: Math.round(featScore),
    zoneScore: Math.round(zoneScore),
    comparablesCount: comparables.length,
    knownComponentsMax: knownMax,
    rawScore: Math.round(knownScore),
    normalized: missingData,
  };

  const analysis = await prisma.aiAnalysis.create({
    data: {
      propertyId: property.id,
      opportunityScore,
      zoneAvgAskingSqm: Math.round(zoneAvgAskingSqm),
      deviationPct,
      estimatedNegotiation,
      strengths,
      risks,
      summary,
      scoringBreakdown,
      confidenceLevel,
      modelUsed,
    },
  });

  // ultimo score sull'immobile: usato per ordinare e filtrare nel database
  await prisma.property.update({
    where: { id: property.id },
    data: {
      latestScore: opportunityScore,
      zoneDeviationPct: zoneBased && property.pricePerSqm > 0 ? deviationPct : null,
      zoneAvgSqm: zoneBased ? Math.round(zoneAvgAskingSqm) : null,
    },
  });

  return analysis;
}

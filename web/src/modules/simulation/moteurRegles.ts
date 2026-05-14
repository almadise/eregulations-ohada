import type { SimulationInput, SimulationOutput, FormeJuridique } from "./types";
import regles from "../../config/regles.json";

const DISCLAIMER = regles.disclaimer_standard;

const DISCLAIMER_INCOMPLET =
  "Cette simulation est fournie à titre informatif uniquement. Elle ne constitue pas un conseil juridique. Consultez un professionnel du droit OHADA avant toute décision.";

// ─── Évaluateurs d'éligibilité ────────────────────────────────────────────────

function evaluerSARL(input: SimulationInput): FormeJuridique {
  const r = regles.formes.SARL;

  // Art. 309 AUSCGIE 2014 — appel public interdit pour la SARL
  if (input.appel_public_epargne) {
    return {
      code: "SARL",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.appel_public,
      score: 0,
    };
  }

  // Art. 311 AUSCGIE 2014 — capital minimum 1 000 000 FCFA
  if (input.capital < 1_000_000) {
    return {
      code: "SARL",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.capital_insuffisant,
      score: 0,
    };
  }

  // Art. 309 AUSCGIE 2014 — maximum 50 associés
  if (input.nombre_associes > 50) {
    return {
      code: "SARL",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.associes_excessif,
      score: 0,
    };
  }

  const scoreBase = r.scoring[input.objectif];
  return {
    code: "SARL",
    nom: r.nom,
    eligible: true,
    score: scoreBase,
  };
}

function evaluerSA(input: SimulationInput): FormeJuridique {
  const r = regles.formes.SA;

  // Art. 824 AUSCGIE 2014 — SA avec appel public : capital >= 100 000 000 FCFA
  if (input.appel_public_epargne && input.capital < 100_000_000) {
    return {
      code: "SA",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite:
        r.messages_ineligibilite.capital_insuffisant_appel_public,
      score: 0,
    };
  }

  // Art. 387 AUSCGIE 2014 — capital minimum 10 000 000 FCFA
  if (input.capital < 10_000_000) {
    return {
      code: "SA",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.capital_insuffisant,
      score: 0,
    };
  }

  // Art. 385 AUSCGIE 2014 — associé unique autorisé depuis réforme 2014
  // Pas de minimum supérieur à 1, pas de blocage sur nombre_associes >= 1

  const scoreBase = r.scoring[input.objectif];
  return {
    code: "SA",
    nom: r.nom,
    eligible: true,
    score: scoreBase,
  };
}

function evaluerSAS(input: SimulationInput): FormeJuridique {
  const r = regles.formes.SAS;

  // Art. 853-4 AUSCGIE 2014 — SAS ne peut pas faire appel public à l'épargne
  if (input.appel_public_epargne) {
    return {
      code: "SAS",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.appel_public,
      score: 0,
    };
  }

  // Art. 853-2 AUSCGIE 2014 — SAS peut avoir 1 ou plusieurs associés
  // Pas de minimum autre que 1 (déjà garanti par la vérification globale)

  // Art. 853-3 AUSCGIE 2014 — pas de capital minimum imposé
  const scoreBase = r.scoring[input.objectif];
  return {
    code: "SAS",
    nom: r.nom,
    eligible: true,
    score: scoreBase,
  };
}

function evaluerSASU(input: SimulationInput): FormeJuridique {
  const r = regles.formes.SASU;

  // Art. 853-4 AUSCGIE 2014 — SASU ne peut pas faire appel public à l'épargne
  if (input.appel_public_epargne) {
    return {
      code: "SASU",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.appel_public,
      score: 0,
    };
  }

  // Art. 853-2 AUSCGIE 2014 — SASU réservée à un associé unique
  if (input.nombre_associes !== 1) {
    return {
      code: "SASU",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.associes_multiples,
      score: 0,
    };
  }

  // Art. 853-3 AUSCGIE 2014 — pas de capital minimum imposé
  const scoreBase = r.scoring[input.objectif];
  return {
    code: "SASU",
    nom: r.nom,
    eligible: true,
    score: scoreBase,
  };
}

function evaluerSNC(input: SimulationInput): FormeJuridique {
  const r = regles.formes.SNC;

  // Art. 270 AUSCGIE 2014 — SNC requiert au minimum 2 associés
  if (input.nombre_associes < 2) {
    return {
      code: "SNC",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.associe_unique,
      score: 0,
    };
  }

  // Art. 270 AUSCGIE 2014 — pas de capital minimum, pas d'appel public autorisé
  // (appel public non applicable : la SNC ne peut émettre de titres négociables)

  const scoreBase = r.scoring[input.objectif];
  return {
    code: "SNC",
    nom: r.nom,
    eligible: true,
    score: scoreBase,
  };
}

function evaluerSCS(input: SimulationInput): FormeJuridique {
  const r = regles.formes.SCS;

  // Art. 293 AUSCGIE 2014 — SCS requiert au minimum 2 associés (1 commandité + 1 commanditaire)
  if (input.nombre_associes < 2) {
    return {
      code: "SCS",
      nom: r.nom,
      eligible: false,
      raison_ineligibilite: r.messages_ineligibilite.associe_unique,
      score: 0,
    };
  }

  // Art. 293 AUSCGIE 2014 — pas de capital minimum imposé

  const scoreBase = r.scoring[input.objectif];
  return {
    code: "SCS",
    nom: r.nom,
    eligible: true,
    score: scoreBase,
  };
}

// ─── Collecte des risques ────────────────────────────────────────────────────

function collecterRisques(formeCode: string): string[] {
  const formeMap: Record<string, { risques: string[] }> = regles.formes;
  const forme = formeMap[formeCode];
  if (!forme) return [];
  return forme.risques;
}

function collecterAvertissementsLegaux(formeCode: string): string[] {
  const formeMap: Record<string, { avertissements_legaux: string[] }> =
    regles.formes;
  const forme = formeMap[formeCode];
  if (!forme) return [];
  return forme.avertissements_legaux;
}

// ─── Fonction principale ─────────────────────────────────────────────────────

export function evaluerFormes(input: SimulationInput): SimulationOutput {
  // Vérification globale : au moins 1 associé requis pour toutes les formes
  if (input.nombre_associes < 1) {
    return {
      status: "erreur",
      message:
        "Le nombre d'associés doit être au minimum 1 pour toute forme juridique OHADA.",
      risques: [],
      avertissements_legaux: [],
      disclaimer: DISCLAIMER,
    };
  }

  // Vérification globale : le capital ne peut pas être négatif
  if (input.capital < 0) {
    return {
      status: "erreur",
      message: "Le capital social ne peut pas être négatif.",
      risques: [],
      avertissements_legaux: [],
      disclaimer: DISCLAIMER,
    };
  }

  // Évaluation de chaque forme juridique
  let sarl: FormeJuridique;
  let sa: FormeJuridique;
  let sas: FormeJuridique;
  let sasu: FormeJuridique;
  let snc: FormeJuridique;
  let scs: FormeJuridique;

  try {
    sarl = evaluerSARL(input);
    sa = evaluerSA(input);
    sas = evaluerSAS(input);
    sasu = evaluerSASU(input);
    snc = evaluerSNC(input);
    scs = evaluerSCS(input);
  } catch {
    return {
      status: "incomplet",
      message: "Règle juridique non implémentée",
      risques: [],
      avertissements_legaux: [],
      disclaimer: DISCLAIMER_INCOMPLET,
    };
  }

  const toutes: FormeJuridique[] = [sarl, sa, sas, sasu, snc, scs];

  // Filtrer les formes éligibles et les trier par score décroissant
  const eligibles = toutes
    .filter((f) => f.eligible)
    .sort((a, b) => b.score - a.score);

  if (eligibles.length === 0) {
    return {
      status: "erreur",
      message:
        "Aucune forme juridique OHADA n'est éligible avec les paramètres fournis. Vérifiez le capital, le nombre d'associés et les options choisies.",
      risques: [],
      avertissements_legaux: [],
      disclaimer: DISCLAIMER,
    };
  }

  const [recommandee, ...alternatives] = eligibles;

  const risques = collecterRisques(recommandee.code);
  const avertissementsLegaux = collecterAvertissementsLegaux(recommandee.code);

  return {
    status: "ok",
    forme_recommandee: recommandee,
    formes_alternatives: alternatives,
    risques,
    avertissements_legaux: avertissementsLegaux,
    disclaimer: DISCLAIMER,
  };
}

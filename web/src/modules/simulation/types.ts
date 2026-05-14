export interface SimulationInput {
  nombre_associes: number;
  capital: number; // en FCFA
  activite: string;
  objectif: "controle" | "croissance" | "levee_fonds";
  appel_public_epargne: boolean;
}

export interface FormeJuridique {
  code: string;
  nom: string;
  eligible: boolean;
  raison_ineligibilite?: string;
  score: number;
}

export interface SimulationOutput {
  status: "ok" | "incomplet" | "erreur";
  message?: string;
  forme_recommandee?: FormeJuridique;
  formes_alternatives?: FormeJuridique[];
  risques: string[];
  avertissements_legaux: string[];
  explication_ia?: string;
  disclaimer: string;
}

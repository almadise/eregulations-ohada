import type { SimulationInput } from "../modules/simulation/types";

type ValidationResult =
  | { valid: true }
  | { valid: false; errors: string[] };

const OBJECTIFS_VALIDES = ["controle", "croissance", "levee_fonds"] as const;

export function validateInput(raw: unknown): ValidationResult {
  const errors: string[] = [];

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { valid: false, errors: ["Le corps de la requête doit être un objet JSON valide"] };
  }

  const input = raw as Record<string, unknown>;

  // nombre_associes : entier, >= 1, <= 999
  if (!("nombre_associes" in input)) {
    errors.push("nombre_associes est requis");
  } else {
    const val = input.nombre_associes;
    if (typeof val !== "number" || !Number.isInteger(val)) {
      errors.push("nombre_associes doit être un entier");
    } else if (val < 1) {
      errors.push("nombre_associes doit être >= 1");
    } else if (val > 999) {
      errors.push("nombre_associes doit être <= 999");
    }
  }

  // capital : nombre, >= 0, <= 999_999_999_999
  if (!("capital" in input)) {
    errors.push("capital est requis");
  } else {
    const val = input.capital;
    if (typeof val !== "number" || !Number.isFinite(val)) {
      errors.push("capital doit être un nombre fini");
    } else if (val < 0) {
      errors.push("capital doit être >= 0");
    } else if (val > 999_999_999_999) {
      errors.push("capital doit être <= 999 999 999 999 FCFA");
    }
  }

  // activite : string, non vide, <= 500 caractères
  if (!("activite" in input)) {
    errors.push("activite est requis");
  } else {
    const val = input.activite;
    if (typeof val !== "string") {
      errors.push("activite doit être une chaîne de caractères");
    } else if (val.trim().length === 0) {
      errors.push("activite ne peut pas être vide");
    } else if (val.length > 500) {
      errors.push("activite doit être <= 500 caractères");
    }
  }

  // objectif : exactement "controle" | "croissance" | "levee_fonds"
  if (!("objectif" in input)) {
    errors.push("objectif est requis");
  } else {
    const val = input.objectif;
    if (!OBJECTIFS_VALIDES.includes(val as typeof OBJECTIFS_VALIDES[number])) {
      errors.push(
        `objectif doit être l'une des valeurs suivantes : ${OBJECTIFS_VALIDES.join(", ")}`
      );
    }
  }

  // appel_public_epargne : boolean
  if (!("appel_public_epargne" in input)) {
    errors.push("appel_public_epargne est requis");
  } else {
    const val = input.appel_public_epargne;
    if (typeof val !== "boolean") {
      errors.push("appel_public_epargne doit être un booléen (true ou false)");
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true };
}

export function castToSimulationInput(raw: Record<string, unknown>): SimulationInput {
  return {
    nombre_associes: raw.nombre_associes as number,
    capital: raw.capital as number,
    activite: (raw.activite as string).trim(),
    objectif: raw.objectif as SimulationInput["objectif"],
    appel_public_epargne: raw.appel_public_epargne as boolean,
  };
}

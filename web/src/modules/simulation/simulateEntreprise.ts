import { evaluerFormes } from "./moteurRegles";
import type { SimulationInput, SimulationOutput } from "./types";

export async function simulateEntreprise(
  input: SimulationInput
): Promise<SimulationOutput> {
  // Le moteur de règles est déterministe et synchrone.
  // L'appel IA est délibérément absent ici — il est géré dans la route API.
  const output = evaluerFormes(input);
  return output;
}

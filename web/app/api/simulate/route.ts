import { NextRequest, NextResponse } from "next/server";
import { validateInput, castToSimulationInput } from "@/src/lib/validation";
import { simulateEntreprise } from "@/src/modules/simulation/simulateEntreprise";
import { genererExplicationIA } from "@/src/modules/ai/explicationIA";
import { query } from "@/src/lib/db";

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    // 1. Parser le body JSON
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { errors: ["Le corps de la requête doit être un JSON valide"] },
        { status: 400 }
      );
    }

    // 2. Valider l'entrée
    const validation = validateInput(body);
    if (!validation.valid) {
      return NextResponse.json({ errors: validation.errors }, { status: 400 });
    }

    const input = castToSimulationInput(body as Record<string, unknown>);

    // 3. Exécuter le moteur de règles
    const output = await simulateEntreprise(input);

    // Si le moteur retourne un résultat incomplet, le renvoyer sans persister
    if (output.status === "incomplet") {
      return NextResponse.json(output, { status: 200 });
    }

    // 4. Sauvegarder en base
    const insertResult = await query<{ id: string }>(
      "INSERT INTO simulations (input_json, output_json) VALUES ($1, $2) RETURNING id",
      [JSON.stringify(input), JSON.stringify(output)]
    );

    const id: string = insertResult.rows[0].id;

    // 5. Générer l'explication IA
    const explicationIA = await genererExplicationIA(output);

    // 6. Construire la réponse finale
    const outputFinal = {
      ...output,
      explication_ia: explicationIA,
    };

    // 7. Retourner le résultat avec l'id de simulation
    return NextResponse.json({ id, ...outputFinal }, { status: 200 });
  } catch {
    // Ne jamais exposer les détails d'erreur interne en production
    return NextResponse.json(
      { errors: ["Une erreur interne est survenue. Veuillez réessayer."] },
      { status: 500 }
    );
  }
}

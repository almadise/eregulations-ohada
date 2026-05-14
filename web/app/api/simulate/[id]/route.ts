import { NextRequest, NextResponse } from "next/server";
import { query } from "@/src/lib/db";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await params;

  // Valider que l'id est un UUID valide
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "Identifiant de simulation invalide" },
      { status: 400 }
    );
  }

  try {
    const result = await query<{
      id: string;
      input_json: unknown;
      output_json: Record<string, unknown>;
      created_at: string;
    }>("SELECT * FROM simulations WHERE id = $1", [id]);

    if (result.rows.length === 0) {
      return NextResponse.json(
        { error: "Simulation introuvable" },
        { status: 404 }
      );
    }

    const row = result.rows[0];

    return NextResponse.json(
      {
        id: row.id,
        ...row.output_json,
        created_at: row.created_at,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Une erreur interne est survenue. Veuillez réessayer." },
      { status: 500 }
    );
  }
}

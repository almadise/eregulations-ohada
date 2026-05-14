const API_BASE = process.env.EREGULATIONS_API_URL ?? "http://localhost:3000";
const API_KEY = process.env.EREGULATIONS_API_KEY ?? "";

export async function fetchEregulations<T = unknown>(
  path: string
): Promise<{ data: T | null; error?: string }> {
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (API_KEY) headers["X-Api-Key"] = API_KEY;

    const res = await fetch(`${API_BASE}${path}`, {
      headers,
      cache: "no-store",
    });

    if (!res.ok) {
      return { data: null, error: `API eRegulations: ${res.status}` };
    }

    return { data: (await res.json()) as T };
  } catch {
    return {
      data: null,
      error: "API eRegulations indisponible. Lancez npm run dev:api.",
    };
  }
}

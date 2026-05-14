import { NextRequest, NextResponse } from "next/server";

const API_BASE = process.env.EREGULATIONS_API_URL ?? "http://localhost:3000";
const API_KEY = process.env.EREGULATIONS_API_KEY ?? "";

async function proxy(
  request: NextRequest,
  pathSegments: string[]
): Promise<NextResponse> {
  const path = pathSegments.join("/");
  const url = new URL(`${API_BASE}/${path}`);
  request.nextUrl.searchParams.forEach((value, key) => {
    url.searchParams.set(key, value);
  });

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (API_KEY) {
    headers["X-Api-Key"] = API_KEY;
  }

  try {
    const upstream = await fetch(url.toString(), {
      method: request.method,
      headers,
      cache: "no-store",
    });

    const body = await upstream.text();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "API eRegulations indisponible. Lancez npm run dev:api sur le port 3000." },
      { status: 502 }
    );
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path } = await params;
  return proxy(request, path);
}

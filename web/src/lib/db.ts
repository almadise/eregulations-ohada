import { Pool, QueryResult, QueryResultRow } from "pg";

function resolveDatabaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const host = process.env.PG_HOST ?? "localhost";
  const port = process.env.PG_PORT ?? "5432";
  const user = process.env.PG_USER ?? "postgres";
  const password = process.env.PG_PASSWORD ?? "";
  const database =
    process.env.OHADA_DATABASE ?? process.env.PG_DATABASE ?? "eregulations_cameroun";

  return `postgresql://${user}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
}

const pool = new Pool({
  connectionString: resolveDatabaseUrl(),
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

export async function query<T extends QueryResultRow = any>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}

export default pool;

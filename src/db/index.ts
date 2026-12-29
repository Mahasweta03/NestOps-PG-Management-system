import * as mssql from "mssql/msnodesqlv8";

const parsedPort = Number.parseInt(process.env.MSSQL_PORT ?? "1433", 10);
const port = Number.isNaN(parsedPort) ? 1433 : parsedPort;
// An empty MSSQL_PORT means "no port", so a local server can use shared memory.
const portSuffix = process.env.MSSQL_PORT === "" ? "" : `,${port}`;

const config = {
  server: process.env.MSSQL_SERVER ?? "localhost",
  port,
  database: process.env.MSSQL_DATABASE ?? "nestops_db",
  driver: "msnodesqlv8",
  connectionString: `Driver={ODBC Driver 17 for SQL Server};Server=${process.env.MSSQL_SERVER ?? "localhost"}${portSuffix};Database=${process.env.MSSQL_DATABASE ?? "nestops_db"};Trusted_Connection=Yes;Encrypt=No;`,
  options: {
    trustServerCertificate: true,
    trustedConnection: process.env.MSSQL_TRUSTED_CONNECTION !== "false",
    ...(process.env.MSSQL_INSTANCE ? { instanceName: process.env.MSSQL_INSTANCE } : {}),
  },
  ...(process.env.MSSQL_TRUSTED_CONNECTION === "false" && {
    user: process.env.MSSQL_USER,
    password: process.env.MSSQL_PASSWORD,
  }),
} as mssql.config;

const globalForDb = globalThis as typeof globalThis & {
  __nestopsMssqlPool?: mssql.ConnectionPool;
};

export const pool: mssql.ConnectionPool =
  globalForDb.__nestopsMssqlPool ?? new mssql.ConnectionPool(config);

if (process.env.NODE_ENV !== "production") {
  globalForDb.__nestopsMssqlPool = pool;
}

// Ensure pool is connected
let poolConnect: Promise<mssql.ConnectionPool> | null = null;

function getPoolConnection() {
  poolConnect ??= pool.connect();
  return poolConnect;
}

/** Run a parameterized query. Usage:
 *  const rows = await query<MyType>(
 *    "SELECT * FROM users WHERE id = @id",
 *    { id: { value: "abc", type: mssql.NVarChar } }
 *  );
 */
export async function query<T = Record<string, unknown>>(
  sql: string,
  params?: Record<string, { value: unknown; type: mssql.ISqlType | (() => mssql.ISqlType) }>
): Promise<T[]> {
  await getPoolConnection();
  const request = pool.request();
  if (params) {
    for (const [key, { value, type }] of Object.entries(params)) {
      request.input(key, type, value);
    }
  }
  const result = await request.query<T>(sql);
  return result.recordset;
}

/** Run a query and return a single row or null */
export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  params?: Record<string, { value: unknown; type: mssql.ISqlType | (() => mssql.ISqlType) }>
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

/** Execute a non-SELECT statement (INSERT/UPDATE/DELETE) */
export async function execute(
  sql: string,
  params?: Record<string, { value: unknown; type: mssql.ISqlType | (() => mssql.ISqlType) }>
): Promise<mssql.IResult<unknown>> {
  await getPoolConnection();
  const request = pool.request();
  if (params) {
    for (const [key, { value, type }] of Object.entries(params)) {
      request.input(key, type, value);
    }
  }
  return request.query(sql);
}

/** True when SQL Server rejected a write because of a unique constraint or index. */
export function isUniqueViolation(err: unknown): boolean {
  const number = Number((err as { number?: unknown } | null)?.number);
  return number === 2601 || number === 2627;
}

// Re-export mssql types for convenience in routes
export { mssql };

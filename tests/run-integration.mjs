// Integration tests against the production build and a throwaway database.
//
//   npm run build && npm run test:integration
//
// Creates a uniquely named database from db/setup.sql, puts back the outdated
// constraints, applies the migration, runs the tests, then drops that database.
// It never connects to the database configured in .env.local.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { standInEnv } from "./stand-ins.mjs";

const server = process.env.TEST_SQL_SERVER ?? "lpc:(local)"; // shared memory: needs no TCP port
const port = process.env.TEST_PORT ?? "3123";
const database = `nestops_test_${Date.now()}`;
const migration = path.resolve("db/migrations/001_phase1_bed_and_approver.sql");
const work = mkdtempSync(path.join(tmpdir(), "nestops-test-"));

function sqlcmd(db, ...args) {
  const result = spawnSync("sqlcmd", ["-S", server, "-d", db, "-E", "-b", "-l", "10", "-f", "65001", ...args], { encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`sqlcmd failed: ${result.stdout}${result.stderr}`);
  return result.stdout;
}

function check(label, sql, expected) {
  const actual = sqlcmd(database, "-h", "-1", "-W", "-Q", `SET NOCOUNT ON; ${sql}`).trim();
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}`);
  console.log(`ok - ${label}`);
}

const schemaState = `SELECT CONCAT(
  (SELECT COUNT(*) FROM sys.indexes WHERE name = 'uq_tenant_bed' AND is_unique = 1 AND has_filter = 1), ',',
  (SELECT COUNT(*) FROM sys.key_constraints WHERE name = 'uq_old_bed'), ',',
  (SELECT OBJECT_NAME(referenced_object_id) FROM sys.foreign_key_columns WHERE parent_object_id = OBJECT_ID('visitors')
     AND COL_NAME(parent_object_id, parent_column_id) = 'approved_by_id'))`;

// The tests run a stand-in for Razorpay at this address; the real service is never called.
const razorpay = {
  RAZORPAY_API_URL: "http://127.0.0.1:3199",
  RAZORPAY_KEY_ID: "rzp_test_key",
  RAZORPAY_KEY_SECRET: "key-secret",
  RAZORPAY_WEBHOOK_SECRET: "webhook-secret",
};

let app;
let created = false;
let exitCode = 1;
try {
  const setup = readFileSync("db/setup.sql", "utf8").replaceAll("nestops_db", database);
  const setupFile = path.join(work, "setup.sql");
  writeFileSync(setupFile, setup);
  created = true;
  sqlcmd("master", "-i", setupFile);
  check("fresh setup.sql has the corrected schema", schemaState, "1,0,users");

  sqlcmd(database, "-I", "-Q", `
    DROP INDEX uq_tenant_bed ON tenants;
    ALTER TABLE tenants ADD CONSTRAINT uq_old_bed UNIQUE (bed_id);
    DECLARE @fk NVARCHAR(200) = (SELECT OBJECT_NAME(constraint_object_id) FROM sys.foreign_key_columns
      WHERE parent_object_id = OBJECT_ID('visitors') AND COL_NAME(parent_object_id, parent_column_id) = 'approved_by_id');
    EXEC('ALTER TABLE visitors DROP CONSTRAINT [' + @fk + ']');
    ALTER TABLE visitors ADD CONSTRAINT fk_old_approver FOREIGN KEY (approved_by_id) REFERENCES staff(user_id);`);
  check("outdated constraints reproduced", schemaState, "0,1,staff");
  sqlcmd(database, "-i", migration);
  check("migration corrects the outdated schema", schemaState, "1,0,users");
  sqlcmd(database, "-i", migration);
  check("migration is safe to run again", schemaState, "1,0,users");

  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", port], {
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      ...process.env,
      // src/db/index.ts always appends ",<port>", which shared memory rejects, so the
      // trailing APP attribute absorbs it.
      MSSQL_SERVER: `${server};APP=nestops-tests`,
      MSSQL_PORT: "1433",
      MSSQL_DATABASE: database,
      MSSQL_TRUSTED_CONNECTION: "true",
      JWT_SECRET: "integration-test-secret",
      ...razorpay,
      ...standInEnv,
    },
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    if (app.exitCode !== null) throw new Error("The app exited before it was ready");
    ready = await fetch(`${baseUrl}/api/health`).then(r => r.ok, () => false);
    if (!ready) await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("The app did not become healthy");

  const tests = spawn(process.execPath, ["--test", "--test-reporter=spec", "tests/phase1.test.mjs"], {
    stdio: "inherit",
    env: { ...process.env, ...razorpay, TEST_BASE_URL: baseUrl, TEST_DATABASE: database, TEST_SQL_SERVER: server },
  });
  exitCode = await new Promise(resolve => tests.on("exit", code => resolve(code ?? 1)));
} catch (err) {
  console.error(err);
} finally {
  if (app && app.exitCode === null) {
    const exited = new Promise(resolve => app.on("exit", resolve));
    app.kill();
    await exited;
  }
  if (created) {
    sqlcmd("master", "-Q", `IF DB_ID('${database}') IS NOT NULL BEGIN
      ALTER DATABASE [${database}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${database}]; END`);
    console.log(`Dropped ${database}`);
  }
  rmSync(work, { recursive: true, force: true });
}
process.exit(exitCode);

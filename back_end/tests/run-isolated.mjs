import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const containerName = `rabbit-hole-vitest-${process.pid}-${randomUUID().slice(0, 8)}`;
const databaseName = "rabbit_hole_test";
const databaseUser = "rabbit_test";
const databasePassword = randomUUID();
const run = (command, args, options = {}) => spawnSync(command, args, {
  encoding: "utf8",
  stdio: "pipe",
  ...options,
});

const fail = (result, label) => {
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
    if (result.error) process.stderr.write(`${result.error.message}\n`);
    throw new Error(`${label} failed with exit code ${result.status}`);
  }
};

try {
  const started = run("docker", [
    "run", "--detach", "--name", containerName,
    "--publish", "127.0.0.1::5432",
    "--env", `POSTGRES_DB=${databaseName}`,
    "--env", `POSTGRES_USER=${databaseUser}`,
    "--env", `POSTGRES_PASSWORD=${databasePassword}`,
    "postgres:15.3",
  ]);
  fail(started, "Starting isolated PostgreSQL container");

  const portResult = run("docker", ["port", containerName, "5432/tcp"]);
  fail(portResult, "Reading isolated PostgreSQL port");
  const port = portResult.stdout.match(/127\.0\.0\.1:(\d+)/)?.[1];
  if (!port) throw new Error("Docker did not return a localhost PostgreSQL port");

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const readiness = run("docker", ["exec", containerName, "pg_isready", "-U", databaseUser, "-d", databaseName]);
    if (readiness.status === 0) {
      ready = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Isolated PostgreSQL did not become ready");

  const isolatedDatabaseUrl = `postgresql://${databaseUser}:${databasePassword}@127.0.0.1:${port}/${databaseName}?schema=public`;
  const env = {
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: isolatedDatabaseUrl,
    DIRECT_URL: isolatedDatabaseUrl,
  };

  if (!env.DATABASE_URL.includes("127.0.0.1") || !env.DIRECT_URL.includes("127.0.0.1")) {
    throw new Error("Refusing to run isolated migrations without a local 127.0.0.1 database URL");
  }

  const migrate = run(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env });
  fail(migrate, "Applying schema to isolated PostgreSQL");
  process.stdout.write(migrate.stdout);

  const tests = run(process.execPath, ["node_modules/vitest/vitest.mjs", "run"], { env, stdio: "inherit" });
  if (tests.status !== 0) process.exitCode = tests.status ?? 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  const removed = run("docker", ["rm", "--force", containerName]);
  if (removed.status !== 0 && !removed.stderr.includes("No such container")) {
    process.stderr.write(removed.stderr);
    process.exitCode = 1;
  }
}

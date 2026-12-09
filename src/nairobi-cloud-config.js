"use strict";

const { Pool } = require("pg");
const { assertV03Database } = require("./v03-database-mode");

const NEON_HOST =
  "ep-shy-unit-ardaqdbk.c-4.us-west-2.aws.neon.tech";

function getCloudDatabaseConfig() {
  const required = [
    "PGHOST",
    "PGPORT",
    "PGDATABASE",
    "PGUSER",
    "PGPASSWORD"
  ];

  for (const key of required) {
    if (!process.env[key]) {
      throw new Error(`Variable Render absente : ${key}`);
    }
  }

  const port = Number(process.env.PGPORT);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Port PostgreSQL invalide.");
  }

  assertV03Database(process.env.PGDATABASE);

  if (process.env.EDUKAI_V03_CLOUD_PROVIDER === "neon") {
    if (
      process.env.EDUKAI_V03_MODE !== "nairobi_cloud" ||
      process.env.PGHOST !== NEON_HOST ||
      port !== 5432 ||
      process.env.PGDATABASE !== "neondb" ||
      process.env.PGUSER !== "edukai_app" ||
      process.env.PGSSLMODE !== "verify-full" ||
      process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0"
    ) {
      throw new Error("Configuration Neon non autorisee.");
    }

    return {
      host: NEON_HOST,
      port: 5432,
      database: "neondb",
      user: "edukai_app",
      password: process.env.PGPASSWORD,
      ssl: {
        rejectUnauthorized: true,
        servername: NEON_HOST,
        minVersion: "TLSv1.2"
      },
      enableChannelBinding: true,
      application_name: "EDUKAI_NAIROBI_V03_NEON"
    };
  }

  return {
    host: process.env.PGHOST,
    port,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    ssl: process.env.PGSSLMODE === "disable"
      ? false
      : { rejectUnauthorized: true }
  };
}

function createCloudPool() {
  return new Pool({
    ...getCloudDatabaseConfig(),
    max: 5,
    connectionTimeoutMillis:
      process.env.EDUKAI_V03_CLOUD_PROVIDER === "neon"
        ? 30000
        : 5000,
    idleTimeoutMillis: 30000
  });
}

module.exports = {
  getCloudDatabaseConfig,
  createCloudPool
};

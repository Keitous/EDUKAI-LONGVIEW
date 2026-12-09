"use strict";
// EDUKAI_CLOUD_PATCH_V1

const express = require("express");
const path = require("path");

if (process.env.EDUKAI_V03_MODE !== "nairobi_cloud") {
    throw new Error("Mode cloud obligatoire.");
}

const { assertV03Database } =
    require("./v03-database-mode");

assertV03Database(process.env.PGDATABASE);

const { createV03App } =
    require("./web-app-v03");

const { pool: authPool } =
    require("./db/postgres-v03");

const { pool: pedagogicalPool } =
    require("./db/postgres-pedagogical-v03");

async function main() {
    if (process.env.EDUKAI_V03_CLOUD_PROVIDER === "neon") {
        for (const pool of [authPool, pedagogicalPool]) {
            const result = await pool.query(
                "SELECT current_database() AS db, " +
                "current_user AS usr, session_user AS login"
            );

            const identity = result.rows[0];

            if (
                identity?.db !== "neondb" ||
                identity?.usr !== "edukai_app" ||
                identity?.login !== "edukai_app"
            ) {
                throw new Error("Identite PostgreSQL Neon refusee.");
            }
        }

        const sessions = await authPool.query(
            "SELECT sid, sess, expire " +
            "FROM public.edukai_cloud_sessions WHERE FALSE"
        );

        console.log("EDUKAI Neon : identite et sessions verifiees.");
    } else {
        await authPool.query("SELECT 1");
        await pedagogicalPool.query("SELECT 1");
    }

    const app = createV03App();

    app.set("trust proxy", 1);

    const directory = path.resolve(
        __dirname,
        "../public/excellence/NAIROBI_EXCELLENCE_INTEGRATION_V03"
    );

    app.use(
        "/nairobi-excellence",
        express.static(directory, {
            index: "index.html"
        })
    );

    app.get("/", (req, res) => {
        res.redirect("/nairobi-excellence/");
    });

    app.get("/health", (req, res) => {
        res.json({
            status: "ok",
            service: "EDUKAI Nairobi Cloud",
            api: "/api/v03",
            dashboard: "/nairobi-excellence/"
        });
    });

    if (process.env.EDUKAI_V03_MODE !== "nairobi_cloud") {
        throw new Error("AUDIT_CLOUD_MODE_REQUIRED");
    }
    if (process.env.EDUKAI_AUDIT_STORAGE !== "postgresql") {
        throw new Error("AUDIT_POSTGRESQL_REQUIRED");
    }

    const auditStorage = process.env.EDUKAI_AUDIT_STORAGE;

    if (
        auditStorage &&
        !["jsonl", "postgresql"].includes(auditStorage)
    ) {
        throw new Error("AUDIT_STORAGE_INVALID");
    }

    if (auditStorage === "postgresql") {

        if (
            process.env.EDUKAI_V03_MODE !== "nairobi_cloud"
        ) {
            throw new Error("AUDIT_CLOUD_MODE_REQUIRED");
        }

        const {
            pool: auditPool
        } = require("./db/postgres-pedagogical-v03");

        const {
            configureAuditPostgresStore
        } = require("./audit-logger");

        configureAuditPostgresStore(auditPool);

        console.log("AUDIT_STORAGE=postgresql");
        console.log("AUDIT_POOL=pedagogical_shared");

    } else {

        console.log("AUDIT_STORAGE=jsonl");
    }

    const port = Number(process.env.PORT || 10000);

    app.listen(port, "0.0.0.0", () => {
        console.log(
            "EDUKAI Nairobi Cloud : port " + port
        );
    });
}

main().catch(async error => {
    console.error(
        "EDUKAI Nairobi Cloud :",
        process.env.EDUKAI_V03_MODE === "nairobi_cloud" ? "CLOUD_STARTUP_ERROR" : error.message
    );
    await Promise.allSettled([
        authPool.end(),
        pedagogicalPool.end()
    ]);

    process.exitCode = 1;
});
// EDUKAI_CLOUD_ERROR_PRIVACY_V1

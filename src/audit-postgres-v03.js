"use strict";

const PROVIDERS = new Set([
    "groq",
    "mistral",
    "openai",
    "openrouter"
]);

const STATUSES = new Set([
    "completed",
    "failed"
]);

const EVENT_TYPES = new Set([
    "agent_started",
    "agent_completed",
    "agent_failed",
    "mcp_tool_called",
    "mcp_tool_result",
    "response_safety_rejected",
    "other_event"
]);

const TOOLS = new Set([
    "get_learner_profile",
    "analyze_longitudinal_trends",
    "retrieve_evidence",
    "read_pedagogical_guidance"
]);

const BOOLEAN_FIELDS = [
    "humanReviewRequired",
    "consequentialActionExecuted",
    "success",
    "isError",
    "safe"
];

const NUMBER_FIELDS = [
    "step",
    "durationMs",
    "toolCount"
];

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalid(code) {

    const error = new Error(code);

    error.code = code;

    return error;
}

// 03 - Normaliser les horodatages.

function normalizeDate(value) {

    if (typeof value !== "string") {
        throw invalid("AUDIT_DATE_INVALID");
    }

    if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/
            .test(value)
    ) {
        throw invalid("AUDIT_DATE_INVALID");
    }

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        throw invalid("AUDIT_DATE_INVALID");
    }

    const normalized = date.toISOString();

    const expected = value.replace(
        /(?:\.(\d{1,3}))?Z$/,
        (_, fraction) =>
            "." + (fraction || "").padEnd(3, "0") + "Z"
    );

    if (normalized !== expected) {
        throw invalid("AUDIT_DATE_INVALID");
    }

    return normalized;
}

// 04 - Reconstruire les evenements autorises.
// Aucun champ libre ou objet imbrique n'est conserve.

function sanitizeEvent(event) {

    if (
        !event ||
        typeof event !== "object" ||
        Array.isArray(event)
    ) {
        throw invalid("AUDIT_EVENT_INVALID");
    }

    const result = {

        timestamp: normalizeDate(event.timestamp),

        type: EVENT_TYPES.has(event.type)
            ? event.type
            : "other_event"
    };

    for (const key of BOOLEAN_FIELDS) {

        if (typeof event[key] === "boolean") {
            result[key] = event[key];
        }
    }

    for (const key of NUMBER_FIELDS) {

        if (
            Number.isSafeInteger(event[key]) &&
            event[key] >= 0
        ) {
            result[key] = event[key];
        }
    }

    for (const key of ["tool", "toolName"]) {

        if (TOOLS.has(event[key])) {
            result[key] = event[key];
        }
    }

    return result;
}

// 05 - Valider et filtrer le document complet.

function normalizeAudit(record) {

    if (
        !record ||
        typeof record !== "object" ||
        Array.isArray(record)
    ) {
        throw invalid("AUDIT_RECORD_INVALID");
    }

    if (
        typeof record.auditId !== "string" ||
        !UUID_PATTERN.test(record.auditId)
    ) {
        throw invalid("AUDIT_UUID_INVALID");
    }

    if (!PROVIDERS.has(record.provider)) {
        throw invalid("AUDIT_PROVIDER_INVALID");
    }

    if (!STATUSES.has(record.status)) {
        throw invalid("AUDIT_STATUS_INVALID");
    }

    if (record.humanReviewRequired !== true) {
        throw invalid("AUDIT_HUMAN_REVIEW_REQUIRED");
    }

    if (record.consequentialActionExecuted !== false) {
        throw invalid("AUDIT_AUTONOMOUS_ACTION_FORBIDDEN");
    }

    const startedAt = normalizeDate(record.startedAt);
    const completedAt = normalizeDate(record.completedAt);

    if (completedAt < startedAt) {
        throw invalid("AUDIT_CHRONOLOGY_INVALID");
    }

    if (
        !Array.isArray(record.events) ||
        record.events.length < 1 ||
        record.events.length > 200
    ) {
        throw invalid("AUDIT_EVENTS_INVALID");
    }

    const events = record.events.map(sanitizeEvent);

    if (
        events.some(
            event => event.consequentialActionExecuted === true
        )
    ) {
        throw invalid("AUDIT_AUTONOMOUS_ACTION_FORBIDDEN");
    }

    const eventsJSON = JSON.stringify(events);

    if (Buffer.byteLength(eventsJSON, "utf8") > 65536) {
        throw invalid("AUDIT_EVENTS_TOO_LARGE");
    }

    return {
        auditId: record.auditId.toLowerCase(),
        startedAt,
        completedAt,
        provider: record.provider,
        status: record.status,
        events,
        humanReviewRequired: true,
        consequentialActionExecuted: false
    };
}

// 06 - Requete SQL parametree.
// Aucun SELECT, RETURNING, UPDATE ou DELETE.

const INSERT_SQL = `
    INSERT INTO edukai.journal_audit_ia (
        audit_id,
        started_at,
        completed_at,
        provider,
        status,
        events,
        human_review_required,
        consequential_action_executed
    )
    VALUES (
        $1, $2, $3, $4,
        $5, $6::jsonb, $7, $8
    )
`;

// 07 - Injecter le pool PostgreSQL autorise.
// Le module ne cree aucune connexion lui-meme.

function createAuditPostgresStore(pool) {

    if (!pool || typeof pool.query !== "function") {
        throw invalid("AUDIT_POOL_INVALID");
    }

    return Object.freeze({

        async save(record) {

            const safe = normalizeAudit(record);

            const params = [
                safe.auditId,
                safe.startedAt,
                safe.completedAt,
                safe.provider,
                safe.status,
                JSON.stringify(safe.events),
                safe.humanReviewRequired,
                safe.consequentialActionExecuted
            ];

            let result;

            try {

                result = await pool.query(
                    INSERT_SQL,
                    params
                );

            } catch (error) {

                // Ne jamais exposer les details SQL,
                // les identifiants ou les secrets.

                if (error?.code === "23505") {
                    throw invalid("AUDIT_DUPLICATE_UUID");
                }

                throw invalid("AUDIT_PERSISTENCE_FAILED");
            }

            if (!result || result.rowCount !== 1) {
                throw invalid("AUDIT_INSERT_NOT_CONFIRMED");
            }

            return Object.freeze({
                auditId: safe.auditId,
                persisted: true,
                storage: "postgresql"
            });
        }
    });
}

module.exports = Object.freeze({
    normalizeAudit,
    createAuditPostgresStore
});
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
  createAuditPostgresStore
} = require("./audit-postgres-v03");

let cloudAuditStore = null;

function configureAuditPostgresStore(pool) {

  if (cloudAuditStore !== null) {
    throw new Error("AUDIT_STORE_ALREADY_CONFIGURED");
  }

  cloudAuditStore = createAuditPostgresStore(pool);
}

const LOG_DIRECTORY = path.join(
  __dirname,
  "..",
  "logs"
);

const AUDIT_FILE = path.join(
  LOG_DIRECTORY,
  "agent-audit.jsonl"
);

function sanitize(value) {
  if (value === undefined) {
    return null;
  }

  return value;
}


// EDUKAI_CLOUD_AUDIT_PRIVACY_V1
function isCloudAudit() {
  return process.env.EDUKAI_V03_MODE === "nairobi_cloud";
}

const SAFE_AUDIT_TOOLS = new Set([
  "get_learner_profile",
  "analyze_longitudinal_trends",
  "retrieve_evidence",
  "read_pedagogical_guidance"
]);

const SAFE_AUDIT_TYPES = new Set([
  "agent_started",
  "agent_completed",
  "agent_failed",
  "mcp_tool_called",
  "mcp_tool_result",
  "response_safety_rejected"
]);

function safeAuditDetails(details) {
  const result = {};

  for (const key of [
    "step", "durationMs", "toolCount"
  ]) {
    if (Number.isSafeInteger(details?.[key]) &&
        details[key] >= 0) {
      result[key] = details[key];
    }
  }

  for (const key of [
    "humanReviewRequired",
    "consequentialActionExecuted",
    "success", "isError", "safe"
  ]) {
    if (typeof details?.[key] === "boolean") {
      result[key] = details[key];
    }
  }

  for (const key of [
    "tool", "toolName"
  ]) {
    if (SAFE_AUDIT_TOOLS.has(details?.[key])) {
      result[key] = details[key];
    }
  }

  return result;
}
// EDUKAI_CLOUD_AUDIT_PRIVACY_V2
function safeAuditProvider(value) {
  return ["groq", "mistral", "openai", "openrouter"].includes(value)
    ? value : "unknown";
}

function safeAuditId(value) {
  if (typeof value !== "string") return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value : null;
}

function safeAuditTimestamp(value) {
  if (typeof value !== "string") return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) &&
    date.toISOString() === value ? value : null;
}

function createAuditSession({
  question,
  provider,
  model
}) {
  return {
    auditId: crypto.randomUUID(),
    startedAt: new Date().toISOString(),
    question: isCloudAudit() ? "[REDACTED]" : sanitize(question),
    provider: isCloudAudit() ? safeAuditProvider(provider) : sanitize(provider),
    model: isCloudAudit() ? "[CONFIGURED_MODEL]" : sanitize(model),
    events: []
  };
}

function addAuditEvent(
  session,
  type,
  details = {}
) {
  if (!session || !Array.isArray(session.events)) {
    throw new Error(
      "A valid audit session is required."
    );
  }

  session.events.push({
    timestamp: new Date().toISOString(),
    type: isCloudAudit()
      ? (SAFE_AUDIT_TYPES.has(type) ? type : "other_event")
      : type,
    ...(isCloudAudit()
      ? safeAuditDetails(details)
      : details)
  });
}

function saveAuditSession(
  session,
  status = "completed"
) {
  if (!session) {
    throw new Error(
      "A valid audit session is required."
    );
  }

  const record = {
    ...(isCloudAudit() ? {
      auditId: safeAuditId(session.auditId),
      startedAt: safeAuditTimestamp(session.startedAt),
      question: "[REDACTED]",
      provider: safeAuditProvider(session.provider),
      model: "[CONFIGURED_MODEL]",
      events: session.events.map(event => ({
        timestamp: safeAuditTimestamp(event.timestamp),
        type: SAFE_AUDIT_TYPES.has(event.type)
          ? event.type : "other_event",
        ...safeAuditDetails(event)
      }))
    } : session),
    completedAt: new Date().toISOString(),
    status: isCloudAudit() ? (["completed", "failed", "rejected"].includes(status) ? status : "other") : status,
    humanReviewRequired: true,
    consequentialActionExecuted: false
  };

  const storage = process.env.EDUKAI_AUDIT_STORAGE;

  if (isCloudAudit() && storage === "postgresql") {

    if (!cloudAuditStore) {
      throw new Error("AUDIT_STORE_NOT_CONFIGURED");
    }

    const postgresRecord = {
      ...record,
      status: record.status === "rejected"
        ? "failed"
        : record.status
    };

    return cloudAuditStore.save(postgresRecord)
      .then(() => record);
  }

  if (
    isCloudAudit() &&
    storage &&
    storage !== "jsonl"
  ) {
    throw new Error("AUDIT_STORAGE_INVALID");
  }

  fs.mkdirSync(
    LOG_DIRECTORY,
    { recursive: true }
  );

  fs.appendFileSync(
    AUDIT_FILE,
    JSON.stringify(record) + "\n",
    "utf8"
  );

  return record;
}

module.exports = {
  createAuditSession,
  addAuditEvent,
  saveAuditSession,
  configureAuditPostgresStore
};
import { neon } from "@neondatabase/serverless";
import { createDemoStore } from "./demo-data";
import { AuditLog, CoopHubStore, User } from "./types";

declare global {
  // eslint-disable-next-line no-var
  var __tbuCoopHubStore: CoopHubStore | undefined;
  // eslint-disable-next-line no-var
  var __tbuCoopHubSchemaReady: boolean | undefined;
}

const STATE_ROW_ID = "default-demo-v2";

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

export function getStorageMode(): "neon-postgres" | "memory-demo" {
  return getDatabaseUrl() ? "neon-postgres" : "memory-demo";
}

async function ensureNeonTable() {
  const url = getDatabaseUrl();
  if (!url || globalThis.__tbuCoopHubSchemaReady) return;
  const sql = neon(url);
  await sql`
    CREATE TABLE IF NOT EXISTS coophub_state (
      id TEXT PRIMARY KEY,
      payload JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  globalThis.__tbuCoopHubSchemaReady = true;
}

export function getStore(): CoopHubStore {
  if (!globalThis.__tbuCoopHubStore) {
    globalThis.__tbuCoopHubStore = createDemoStore();
  }
  return globalThis.__tbuCoopHubStore;
}

export async function loadStore(): Promise<CoopHubStore> {
  const url = getDatabaseUrl();
  if (!url) {
    return getStore();
  }

  try {
    await ensureNeonTable();
    const sql = neon(url);
    const rows = (await sql`
      SELECT payload FROM coophub_state WHERE id = ${STATE_ROW_ID} LIMIT 1
    `) as Array<{ payload: CoopHubStore }>;

    if (rows.length > 0 && rows[0]?.payload) {
      globalThis.__tbuCoopHubStore = rows[0].payload;
      return rows[0].payload;
    }

    const fresh = createDemoStore();
    await sql`
      INSERT INTO coophub_state (id, payload, updated_at)
      VALUES (${STATE_ROW_ID}, ${JSON.stringify(fresh)}::jsonb, NOW())
      ON CONFLICT (id) DO NOTHING
    `;
    globalThis.__tbuCoopHubStore = fresh;
    return fresh;
  } catch (err) {
    console.error("[TBU CoopHub] Lỗi đọc Neon Postgres, tạm dùng bộ nhớ DEMO:", err);
    return getStore();
  }
}

export async function saveStore(store: CoopHubStore): Promise<void> {
  globalThis.__tbuCoopHubStore = store;
  const url = getDatabaseUrl();
  if (!url) return;

  try {
    await ensureNeonTable();
    const sql = neon(url);
    await sql`
      INSERT INTO coophub_state (id, payload, updated_at)
      VALUES (${STATE_ROW_ID}, ${JSON.stringify(store)}::jsonb, NOW())
      ON CONFLICT (id) DO UPDATE
      SET payload = EXCLUDED.payload, updated_at = NOW()
    `;
  } catch (err) {
    console.error("[TBU CoopHub] Lỗi ghi Neon Postgres:", err);
  }
}

export function resetStore(actor?: User): CoopHubStore {
  const fresh = createDemoStore();
  if (actor) {
    fresh.auditLogs.unshift({
      id: `log-reset-${Date.now()}`,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actorUnitId: actor.unitId,
      action: "RESET_DEMO",
      entityType: "SYSTEM",
      entityId: "demo-store",
      summary: `${actor.fullName} đã khôi phục dữ liệu DEMO về trạng thái ban đầu.`,
      createdAt: new Date().toISOString(),
    });
  }
  globalThis.__tbuCoopHubStore = fresh;
  return fresh;
}

export async function resetStoreAsync(actor?: User): Promise<CoopHubStore> {
  const fresh = resetStore(actor);
  await saveStore(fresh);
  return fresh;
}

export function addAuditLog(
  actor: User,
  entry: Pick<AuditLog, "action" | "entityType" | "entityId" | "summary">,
  targetStore?: CoopHubStore
): AuditLog {
  const store = targetStore || getStore();
  const log: AuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    actorUnitId: actor.unitId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    summary: entry.summary,
    createdAt: new Date().toISOString(),
  };
  store.auditLogs.unshift(log);
  if (store.auditLogs.length > 200) {
    store.auditLogs.length = 200;
  }
  return log;
}

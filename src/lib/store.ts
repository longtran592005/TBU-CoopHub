import { createDemoStore } from "./demo-data";
import { AuditLog, CoopHubStore, User } from "./types";

declare global {
  // eslint-disable-next-line no-var
  var __tbuCoopHubStore: CoopHubStore | undefined;
}

export function getStore(): CoopHubStore {
  if (!globalThis.__tbuCoopHubStore) {
    globalThis.__tbuCoopHubStore = createDemoStore();
  }
  return globalThis.__tbuCoopHubStore;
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

export function addAuditLog(
  actor: User,
  entry: Pick<AuditLog, "action" | "entityType" | "entityId" | "summary">
): AuditLog {
  const store = getStore();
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

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { filterVisibleRecords } from "@/lib/rbac";
import { computePendingReminders } from "@/lib/reminders";
import { getStorageMode, loadStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  const store = await loadStore();

  const visiblePartners = filterVisibleRecords(user, store.partners);
  const visibleAgreements = filterVisibleRecords(user, store.agreements);
  const visiblePartnerIds = new Set(visiblePartners.map((p) => p.id));
  const visibleAgreementIds = new Set(visibleAgreements.map((a) => a.id));

  const visibleCommitments = store.commitments.filter((c) =>
    visibleAgreementIds.has(c.agreementId)
  );
  const visibleScores = store.partnerScores.filter((s) =>
    visiblePartnerIds.has(s.partnerId)
  );
  const pendingReminders = computePendingReminders(
    visibleAgreements,
    store.reminders
  );
  const visibleReminderLogs = store.reminders.filter((r) =>
    visibleAgreementIds.has(r.agreementId)
  );

  // Nhật ký thay đổi: ADMIN/BGH/HTPT xem toàn trường, DON_VI chỉ xem đơn vị mình
  const visibleAuditLogs =
    user.role === "DON_VI"
      ? store.auditLogs.filter((l) => l.actorUnitId === user.unitId)
      : store.auditLogs;

  return NextResponse.json({
    currentUser: user,
    demoUsers: store.users,
    units: store.units,
    partners: visiblePartners,
    agreements: visibleAgreements,
    commitments: visibleCommitments,
    periods: store.periods,
    partnerScores: visibleScores,
    pendingReminders,
    reminderLogs: visibleReminderLogs,
    auditLogs: visibleAuditLogs,
    lastResetAt: store.lastResetAt,
    aiProvider: process.env.AI_PROVIDER === "gemini" ? "gemini" : "mock",
    storageMode: getStorageMode(),
  });
}

import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository, getStorageMode } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { filterVisibleRecords } from "@/lib/rbac";
import { computePendingReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuth();
    const repo = getRepository();
    const store = await repo.listAllState();

    const visiblePartners = filterVisibleRecords(user, store.partners);
    const visibleAgreements = filterVisibleRecords(user, store.agreements);
    const visiblePartnerIds = new Set(visiblePartners.map((p) => p.id));
    const visibleAgreementIds = new Set(visibleAgreements.map((a) => a.id));

    const visibleCommitments = store.commitments.filter((c) =>
      visibleAgreementIds.has(c.agreementId)
    );
    const visibleActivities = store.activities.filter((a) =>
      visibleAgreementIds.has(a.agreementId)
    );
    const visibleEvidences = store.evidences.filter((e) =>
      visibleAgreementIds.has(e.agreementId)
    );
    const visibleRubrics = store.rubricEvaluations.filter((r) =>
      visiblePartnerIds.has(r.partnerId)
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

    const visibleAuditLogs =
      user.role === "DON_VI"
        ? store.auditLogs.filter((l) => l.actorUnitId === user.unitId)
        : store.auditLogs;

    return NextResponse.json({
      currentUser: user,
      units: store.units,
      partners: visiblePartners,
      agreements: visibleAgreements,
      commitments: visibleCommitments,
      activities: visibleActivities,
      evidences: visibleEvidences,
      rubricEvaluations: visibleRubrics,
      periods: store.periods,
      partnerScores: visibleScores,
      periodSnapshots: store.periodSnapshots,
      pendingReminders,
      reminderLogs: visibleReminderLogs,
      auditLogs: visibleAuditLogs,
      lastResetAt: store.lastResetAt,
      aiProvider: process.env.AI_PROVIDER === "gemini" ? "gemini" : "mock",
      storageMode: getStorageMode(),
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

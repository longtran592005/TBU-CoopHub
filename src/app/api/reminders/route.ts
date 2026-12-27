import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { filterVisibleRecords } from "@/lib/rbac";
import { computePendingReminders, createReminderLogs } from "@/lib/reminders";

export async function POST() {
  try {
    const user = await requireAuth();
    if (user.role === "DON_VI") {
      return NextResponse.json(
        { error: "Chỉ HTPT, BGH hoặc Admin được phát thông báo nhắc hạn toàn trường." },
        { status: 403 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const visible = filterVisibleRecords(user, store.agreements);
    const pending = computePendingReminders(visible, store.reminders);
    const toCreate = createReminderLogs(pending, store.reminders);

    const created = await repo.saveReminders(toCreate, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "DISPATCH_REMINDERS",
      entityType: "REMINDER",
      entityId: "batch",
      summary: `Đã gửi ${toCreate.length} nhắc hạn 90/60/30 ngày (đảm bảo không gửi trùng).`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      createdCount: created.length,
      created,
      pendingReminders: computePendingReminders(visible, [...store.reminders, ...created]),
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

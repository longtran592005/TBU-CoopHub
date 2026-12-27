import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { filterVisibleRecords } from "@/lib/rbac";
import { computePendingReminders, createReminderLogs } from "@/lib/reminders";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";

export async function POST() {
  const user = await getCurrentUser();
  if (user.role === "DON_VI") {
    return NextResponse.json(
      { error: "Chỉ HTPT, BGH hoặc Admin được phát thông báo nhắc hạn toàn trường." },
      { status: 403 }
    );
  }

  const store = await loadStore();
  const visible = filterVisibleRecords(user, store.agreements);
  const pending = computePendingReminders(visible, store.reminders);
  const created = createReminderLogs(pending, store.reminders);

  store.reminders.unshift(...created);

  if (created.length > 0) {
    addAuditLog(user, {
      action: "DISPATCH_REMINDERS",
      entityType: "REMINDER",
      entityId: "batch",
      summary: `Đã gửi ${created.length} nhắc hạn 90/60/30 ngày (đảm bảo không gửi trùng).`,
    }, store);
    await saveStore(store);
  }

  return NextResponse.json({
    createdCount: created.length,
    created,
    pendingReminders: computePendingReminders(visible, store.reminders),
  });
}

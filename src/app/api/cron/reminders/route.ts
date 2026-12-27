import crypto from "crypto";
import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { computePendingReminders, createReminderLogs } from "@/lib/reminders";

export const dynamic = "force-dynamic";

function isAuthorizedCron(req: Request): { ok: boolean; status: number; error?: string } {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 16) {
    return {
      ok: false,
      status: 503,
      error: "Chưa cấu hình CRON_SECRET hợp lệ (tối thiểu 16 ký tự).",
    };
  }
  const authHeader = req.headers.get("authorization") || "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Không có quyền kích hoạt cron nhắc hạn." };
  }
  return { ok: true, status: 200 };
}

export async function GET(req: Request) {
  try {
    const auth = isAuthorizedCron(req);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const pending = computePendingReminders(store.agreements, store.reminders);
    const toCreate = createReminderLogs(pending, store.reminders);

    const created = await repo.saveReminders(toCreate, {
      id: `log-cron-${Date.now()}`,
      actorId: "system-cron",
      actorName: "Hệ thống nhắc hạn tự động",
      actorRole: "ADMIN",
      actorUnitId: "unit-htpt",
      action: "CRON_REMINDERS",
      entityType: "REMINDER",
      entityId: "daily-cron",
      summary: `Cron hằng ngày đã tạo ${toCreate.length} nhắc hạn 90/60/30 ngày (không trùng lặp).`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      createdCount: created.length,
      pendingCount: pending.length - created.length,
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

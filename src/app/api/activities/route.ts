import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { getQuarterFromDate } from "@/lib/format";
import { canEditUnitRecord } from "@/lib/rbac";

const createActivitySchema = z.object({
  commitmentId: z.string().min(1),
  title: z.string().min(3).max(200),
  activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày hoạt động không hợp lệ."),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = createActivitySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu hoạt động chưa hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const cm = store.commitments.find((c) => c.id === parsed.data.commitmentId);
    if (!cm) return NextResponse.json({ error: "Không tìm thấy cam kết." }, { status: 404 });
    const ag = store.agreements.find((a) => a.id === cm.agreementId);
    if (!ag || !canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền thêm hoạt động vào hồ sơ của đơn vị khác." },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const activity = {
      id: `act-${Date.now()}`,
      commitmentId: cm.id,
      agreementId: ag.id,
      partnerId: ag.partnerId,
      unitId: ag.unitId,
      title: parsed.data.title.trim(),
      activityDate: parsed.data.activityDate,
      quarter: getQuarterFromDate(parsed.data.activityDate),
      createdByUserId: user.id,
      createdAt: nowIso,
      isDemo: true,
    };

    const created = await repo.createActivity(activity, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "CREATE_ACTIVITY",
      entityType: "ACTIVITY",
      entityId: activity.id,
      summary: `Thêm hoạt động "${activity.title}" (Q${activity.quarter}).`,
      createdAt: nowIso,
    });

    return NextResponse.json({ activity: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

const patchActivitySchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(3).max(200).optional(),
    activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày hoạt động không hợp lệ.").optional(),
    cancelled: z.boolean().optional(),
    cancelReason: z.string().max(400).optional(),
  })
  .refine(
    (d) => !d.cancelled || (d.cancelReason && d.cancelReason.trim().length >= 3),
    { message: "Vui lòng nhập lý do hủy hoạt động (tối thiểu 3 ký tự)." }
  );

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = patchActivitySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật hoạt động chưa hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const existing = store.activities.find((a) => a.id === parsed.data.id);
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy hoạt động." }, { status: 404 });
    }
    const ag = store.agreements.find((a) => a.id === existing.agreementId);
    if (!ag || !canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền sửa hoặc hủy hoạt động của đơn vị khác." },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const action = parsed.data.cancelled ? "CANCEL_ACTIVITY" : "UPDATE_ACTIVITY";
    const summary = parsed.data.cancelled
      ? `Hủy hoạt động "${existing.title}". Lý do: ${parsed.data.cancelReason?.trim()}.`
      : `Cập nhật hoạt động "${parsed.data.title || existing.title}".`;

    const result = await repo.updateActivity(parsed.data, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action,
      entityType: "ACTIVITY",
      entityId: existing.id,
      summary,
      createdAt: nowIso,
    });

    return NextResponse.json(result);
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

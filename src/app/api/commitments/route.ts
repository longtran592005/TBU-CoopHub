import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canEditUnitRecord } from "@/lib/rbac";

const createCommitmentSchema = z.object({
  agreementId: z.string().min(1),
  title: z.string().min(3).max(200),
  targetValue: z.number().positive(),
  unitLabel: z.string().min(1).max(40),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = createCommitmentSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu cam kết chưa hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const ag = store.agreements.find((a) => a.id === parsed.data.agreementId);
    if (!ag) {
      return NextResponse.json({ error: "Không tìm thấy thỏa thuận." }, { status: 404 });
    }
    if (!canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền thêm cam kết vào thỏa thuận của đơn vị khác." },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const item = {
      id: `cm-${Date.now()}`,
      agreementId: ag.id,
      partnerId: ag.partnerId,
      unitId: ag.unitId,
      title: parsed.data.title.trim(),
      targetValue: parsed.data.targetValue,
      unitLabel: parsed.data.unitLabel.trim(),
      updatedAt: nowIso,
      rowVersion: 1,
      isDemo: true,
    };

    const created = await repo.createCommitment(item, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "CREATE_COMMITMENT",
      entityType: "COMMITMENT",
      entityId: item.id,
      summary: `Thêm cam kết: ${item.title} (${ag.code}).`,
      createdAt: nowIso,
    });

    return NextResponse.json({ commitment: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

const patchCommitmentSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(3).max(200).optional(),
    targetValue: z.number().positive().optional(),
    unitLabel: z.string().min(1).max(40).optional(),
    cancelled: z.boolean().optional(),
    cancelReason: z.string().max(400).optional(),
  })
  .refine(
    (d) => !d.cancelled || (d.cancelReason && d.cancelReason.trim().length >= 3),
    { message: "Vui lòng nhập lý do hủy cam kết (tối thiểu 3 ký tự)." }
  );

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = patchCommitmentSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật cam kết chưa hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const existing = store.commitments.find((c) => c.id === parsed.data.id);
    if (!existing) {
      return NextResponse.json({ error: "Không tìm thấy cam kết." }, { status: 404 });
    }
    const ag = store.agreements.find((a) => a.id === existing.agreementId);
    if (!ag || !canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền sửa hoặc hủy cam kết của đơn vị khác." },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const action = parsed.data.cancelled ? "CANCEL_COMMITMENT" : "UPDATE_COMMITMENT";
    const summary = parsed.data.cancelled
      ? `Hủy cam kết "${existing.title}" (${ag.code}). Lý do: ${parsed.data.cancelReason?.trim()}.`
      : `Cập nhật cam kết "${parsed.data.title || existing.title}" (${ag.code}).`;

    const result = await repo.updateCommitment(parsed.data, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action,
      entityType: "COMMITMENT",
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

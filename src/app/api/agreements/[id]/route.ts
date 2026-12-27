import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canEditUnitRecord, canViewRecord } from "@/lib/rbac";
import { canDeleteAgreement, canTransitionAgreement } from "@/lib/workflow";

const patchSchema = z.object({
  expectedRowVersion: z.number().int().positive("Thiếu expectedRowVersion để kiểm tra đồng thời."),
  targetStatus: z
    .enum(["NHAP", "DE_XUAT", "THAM_DINH", "HIEU_LUC", "TU_CHOI", "GIA_HAN", "HET_HAN"])
    .optional(),
  note: z.string().max(400).optional(),
  newFileName: z.string().max(180).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuth();
    const repo = getRepository();
    const store = await repo.listAllState();
    const ag = store.agreements.find((a) => a.id === id);

    if (!ag) {
      return NextResponse.json({ error: "Không tìm thấy thỏa thuận." }, { status: 404 });
    }

    if (!canViewRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền truy cập thỏa thuận hạn chế của đơn vị khác." },
        { status: 403 }
      );
    }

    const json = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Yêu cầu không hợp lệ." },
        { status: 400 }
      );
    }

    if (parsed.data.newFileName && !canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền tải phiên bản tệp lên thỏa thuận của đơn vị khác." },
        { status: 403 }
      );
    }

    let marksSigned = false;
    if (parsed.data.targetStatus) {
      const check = canTransitionAgreement(user, ag, parsed.data.targetStatus);
      if (!check.allowed) {
        return NextResponse.json({ error: check.reason }, { status: 403 });
      }
      const needsReason =
        parsed.data.targetStatus === "TU_CHOI" ||
        (ag.status === "DE_XUAT" && parsed.data.targetStatus === "NHAP") ||
        (ag.status === "THAM_DINH" && parsed.data.targetStatus === "DE_XUAT");
      if (needsReason && (!parsed.data.note || parsed.data.note.trim().length < 3)) {
        return NextResponse.json(
          { error: "Bắt buộc nhập lý do khi trả lại hoặc từ chối thỏa thuận." },
          { status: 400 }
        );
      }
      marksSigned = Boolean(check.rule?.marksSigned);
    }

    const summary = parsed.data.targetStatus
      ? `Chuyển trạng thái ${ag.code}: ${ag.status} → ${parsed.data.targetStatus}${
          parsed.data.note ? ` (${parsed.data.note})` : ""
        }.`
      : `Tải lên phiên bản mới cho thỏa thuận ${ag.code} (${parsed.data.newFileName}).`;

    const updated = await repo.updateAgreementWithLock({
      id: ag.id,
      expectedRowVersion: parsed.data.expectedRowVersion,
      nextStatus: parsed.data.targetStatus,
      marksSigned,
      newVersionFile: parsed.data.newFileName
        ? {
            fileName: parsed.data.newFileName,
            note: parsed.data.note || "Cập nhật phiên bản tài liệu",
            uploadedBy: user.fullName,
          }
        : undefined,
      log: {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: parsed.data.targetStatus ? "TRANSITION_AGREEMENT" : "UPLOAD_VERSION",
        entityType: "AGREEMENT",
        entityId: ag.id,
        summary,
        createdAt: new Date().toISOString(),
      },
    });

    return NextResponse.json({ agreement: updated });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuth();
    const repo = getRepository();
    const store = await repo.listAllState();
    const ag = store.agreements.find((a) => a.id === id);

    if (!ag) {
      return NextResponse.json({ error: "Không tìm thấy thỏa thuận." }, { status: 404 });
    }
    if (!canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền xóa bản nháp của đơn vị khác." },
        { status: 403 }
      );
    }
    const check = canDeleteAgreement(ag);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 409 });
    }

    await repo.deleteAgreement(ag.id, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "DELETE_DRAFT_AGREEMENT",
      entityType: "AGREEMENT",
      entityId: ag.id,
      summary: `Xóa bản nháp thỏa thuận chưa ký: ${ag.code}.`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ deleted: true, id: ag.id });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

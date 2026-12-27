import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { canViewRecord } from "@/lib/rbac";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";
import { canDeleteAgreement, canTransitionAgreement } from "@/lib/workflow";

const patchSchema = z.object({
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
  const { id } = await context.params;
  const user = await getCurrentUser();
  const store = await loadStore();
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
    return NextResponse.json({ error: "Yêu cầu không hợp lệ." }, { status: 400 });
  }

  // Thêm phiên bản tệp mới
  if (parsed.data.newFileName) {
    const nextVersion = ag.version + 1;
    ag.version = nextVersion;
    ag.versions.unshift({
      id: `ver-${Date.now()}`,
      agreementId: ag.id,
      version: nextVersion,
      fileName: parsed.data.newFileName,
      note: parsed.data.note || "Cập nhật phiên bản tài liệu",
      uploadedBy: user.fullName,
      uploadedAt: new Date().toISOString(),
    });
    ag.updatedAt = new Date().toISOString();
    addAuditLog(user, {
      action: "UPLOAD_VERSION",
      entityType: "AGREEMENT",
      entityId: ag.id,
      summary: `Tải lên phiên bản v${nextVersion} cho thỏa thuận ${ag.code} (${parsed.data.newFileName}).`,
    }, store);
  }

  // Chuyển trạng thái theo state machine
  if (parsed.data.targetStatus) {
    const check = canTransitionAgreement(user, ag, parsed.data.targetStatus);
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason }, { status: 403 });
    }
    const prev = ag.status;
    ag.status = parsed.data.targetStatus;
    if (check.rule?.marksSigned) {
      ag.isSigned = true;
      ag.signedDate = ag.signedDate || new Date().toISOString().slice(0, 10);
    }
    ag.updatedAt = new Date().toISOString();

    addAuditLog(user, {
      action: "TRANSITION_AGREEMENT",
      entityType: "AGREEMENT",
      entityId: ag.id,
      summary: `Chuyển trạng thái ${ag.code}: ${prev} → ${ag.status}${
        parsed.data.note ? ` (${parsed.data.note})` : ""
      }.`,
    }, store);
  }

  await saveStore(store);
  return NextResponse.json({ agreement: ag });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const user = await getCurrentUser();
  const store = await loadStore();
  const idx = store.agreements.findIndex((a) => a.id === id);

  if (idx === -1) {
    return NextResponse.json({ error: "Không tìm thấy thỏa thuận." }, { status: 404 });
  }

  const ag = store.agreements[idx];
  if (!canViewRecord(user, ag)) {
    return NextResponse.json({ error: "Không có quyền." }, { status: 403 });
  }

  const check = canDeleteAgreement(ag);
  if (!check.allowed) {
    return NextResponse.json({ error: check.reason }, { status: 409 });
  }

  store.agreements.splice(idx, 1);
  addAuditLog(user, {
    action: "DELETE_DRAFT_AGREEMENT",
    entityType: "AGREEMENT",
    entityId: ag.id,
    summary: `Xóa bản nháp thỏa thuận chưa ký: ${ag.code}.`,
  }, store);
  await saveStore(store);

  return NextResponse.json({ deleted: true, id: ag.id });
}

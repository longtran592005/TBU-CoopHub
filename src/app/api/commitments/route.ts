import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { canViewRecord } from "@/lib/rbac";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";

const createCommitmentSchema = z.object({
  agreementId: z.string().min(1),
  title: z.string().min(3).max(200),
  stage: z.enum(["CAM_KET", "HOAT_DONG", "KET_QUA", "TAC_DONG"]),
  targetValue: z.number().positive(),
  achievedValue: z.number().min(0).nullable().optional(),
  unitLabel: z.string().min(1).max(40),
  evidenceNote: z.string().max(400).default(""),
});

const patchCommitmentSchema = z.object({
  id: z.string().min(1),
  achievedValue: z.number().min(0).nullable().optional(),
  evidenceNote: z.string().max(400).optional(),
  verified: z.boolean().optional(),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  const json = await req.json().catch(() => null);
  const parsed = createCommitmentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu cam kết chưa hợp lệ." },
      { status: 400 }
    );
  }

  const store = await loadStore();
  const ag = store.agreements.find((a) => a.id === parsed.data.agreementId);
  if (!ag) {
    return NextResponse.json({ error: "Không tìm thấy thỏa thuận." }, { status: 404 });
  }
  if (!canViewRecord(user, ag)) {
    return NextResponse.json({ error: "Không có quyền với thỏa thuận này." }, { status: 403 });
  }

  const item = {
    id: `cm-${Date.now()}`,
    agreementId: ag.id,
    partnerId: ag.partnerId,
    unitId: ag.unitId,
    title: parsed.data.title,
    stage: parsed.data.stage,
    targetValue: parsed.data.targetValue,
    achievedValue: parsed.data.achievedValue ?? null,
    unitLabel: parsed.data.unitLabel,
    evidenceNote: parsed.data.evidenceNote,
    verified: false,
    updatedAt: new Date().toISOString(),
    isDemo: true,
  };

  store.commitments.unshift(item);
  addAuditLog(user, {
    action: "CREATE_COMMITMENT",
    entityType: "COMMITMENT",
    entityId: item.id,
    summary: `Thêm mục ${item.stage}: ${item.title} (${ag.code}).`,
  }, store);
  await saveStore(store);

  return NextResponse.json({ commitment: item }, { status: 201 });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  const json = await req.json().catch(() => null);
  const parsed = patchCommitmentSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Dữ liệu cập nhật chưa hợp lệ." }, { status: 400 });
  }

  const store = await loadStore();
  const cm = store.commitments.find((c) => c.id === parsed.data.id);
  if (!cm) {
    return NextResponse.json({ error: "Không tìm thấy cam kết." }, { status: 404 });
  }

  if (parsed.data.achievedValue !== undefined) {
    cm.achievedValue = parsed.data.achievedValue;
  }
  if (parsed.data.evidenceNote !== undefined) {
    cm.evidenceNote = parsed.data.evidenceNote;
  }
  if (parsed.data.verified !== undefined) {
    if (user.role === "DON_VI") {
      return NextResponse.json(
        { error: "Chỉ Phòng KHCN & HTPT, Ban Giám hiệu hoặc Admin mới được xác nhận minh chứng." },
        { status: 403 }
      );
    }
    cm.verified = parsed.data.verified;
    cm.verifiedBy = parsed.data.verified ? user.fullName : undefined;
  }
  cm.updatedAt = new Date().toISOString();

  addAuditLog(user, {
    action: "UPDATE_COMMITMENT",
    entityType: "COMMITMENT",
    entityId: cm.id,
    summary: `Cập nhật cam kết "${cm.title}" (xác nhận: ${cm.verified ? "Đã xác nhận" : "Chưa"}).`,
  }, store);
  await saveStore(store);

  return NextResponse.json({ commitment: cm });
}

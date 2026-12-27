import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canViewRecord } from "@/lib/rbac";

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
  expectedRowVersion: z.number().int().positive("Thiếu expectedRowVersion để kiểm tra đồng thời."),
  achievedValue: z.number().min(0).nullable().optional(),
  evidenceNote: z.string().max(400).optional(),
  verified: z.boolean().optional(),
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
    if (!canViewRecord(user, ag)) {
      return NextResponse.json({ error: "Không có quyền với thỏa thuận này." }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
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
      summary: `Thêm mục ${item.stage}: ${item.title} (${ag.code}).`,
      createdAt: nowIso,
    });

    return NextResponse.json({ commitment: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = patchCommitmentSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu cập nhật chưa hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const cm = store.commitments.find((c) => c.id === parsed.data.id);
    if (!cm) {
      return NextResponse.json({ error: "Không tìm thấy cam kết." }, { status: 404 });
    }
    const parentAg = store.agreements.find((a) => a.id === cm.agreementId);
    if (parentAg && !canViewRecord(user, parentAg)) {
      return NextResponse.json(
        { error: "Bạn không có quyền truy cập cam kết thuộc hồ sơ hạn chế của đơn vị khác." },
        { status: 403 }
      );
    }

    if (parsed.data.verified !== undefined && user.role === "DON_VI") {
      return NextResponse.json(
        { error: "Chỉ Phòng KHCN & HTPT, Ban Giám hiệu hoặc Admin mới được xác nhận minh chứng." },
        { status: 403 }
      );
    }

    const updated = await repo.updateCommitmentWithLock({
      id: cm.id,
      expectedRowVersion: parsed.data.expectedRowVersion,
      achievedValue: parsed.data.achievedValue,
      evidenceNote: parsed.data.evidenceNote,
      verified: parsed.data.verified,
      verifiedBy: parsed.data.verified ? user.fullName : undefined,
      log: {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: "UPDATE_COMMITMENT",
        entityType: "COMMITMENT",
        entityId: cm.id,
        summary: `Cập nhật cam kết "${cm.title}" (xác nhận: ${
          (parsed.data.verified ?? cm.verified) ? "Đã xác nhận" : "Chưa"
        }).`,
        createdAt: new Date().toISOString(),
      },
    });

    return NextResponse.json({ commitment: updated });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

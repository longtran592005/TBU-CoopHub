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

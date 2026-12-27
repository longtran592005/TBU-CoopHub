import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { RubricLevel } from "@/lib/types";

const schema = z.object({
  periodId: z.string().min(1),
  partnerId: z.string().min(1),
  dimension: z.enum(["OUTCOME", "IMPACT"]),
  level: z.union([z.literal(0), z.literal(40), z.literal(70), z.literal(100)]),
  reason: z.string().min(3, "Bắt buộc nhập lý do chấm.").max(500),
  evidenceIds: z.array(z.string().min(1)).min(1, "Bắt buộc gắn ít nhất 1 minh chứng đã xác nhận."),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu chấm điểm chưa hợp lệ." },
        { status: 400 }
      );
    }

    const result = await getRepository().saveRubricEvaluation({
      periodId: parsed.data.periodId,
      partnerId: parsed.data.partnerId,
      dimension: parsed.data.dimension,
      level: parsed.data.level as RubricLevel,
      reason: parsed.data.reason,
      evidenceIds: parsed.data.evidenceIds,
      actor: user,
      log: {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: `GRADE_${parsed.data.dimension}`,
        entityType: "SCORING",
        entityId: `${parsed.data.periodId}:${parsed.data.partnerId}`,
        summary: `Chấm ${parsed.data.dimension === "OUTCOME" ? "Đầu ra" : "Tác động"} mức ${parsed.data.level} cho ${parsed.data.partnerId}.`,
        createdAt: new Date().toISOString(),
      },
    });

    return NextResponse.json(result);
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canConfigureWeights } from "@/lib/rbac";
import { validateWeights } from "@/lib/scoring";

const weightsSchema = z.object({
  periodId: z.string().min(1),
  weights: z.object({
    execution: z.number(),
    output: z.number(),
    impact: z.number(),
    continuity: z.number(),
  }),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    if (!canConfigureWeights(user)) {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên, Ban Giám hiệu hoặc Phòng KHCN & HTPT được đổi trọng số." },
        { status: 403 }
      );
    }

    const json = await req.json().catch(() => null);
    const parsed = weightsSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dữ liệu trọng số chưa hợp lệ." }, { status: 400 });
    }

    const check = validateWeights(parsed.data.weights);
    if (!check.valid) {
      return NextResponse.json({ error: check.error }, { status: 400 });
    }

    const result = await getRepository().updatePeriodWeights(
      parsed.data.periodId,
      parsed.data.weights,
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: "UPDATE_WEIGHTS",
        entityType: "SCORING",
        entityId: parsed.data.periodId,
        summary: `Cập nhật trọng số kỳ ${parsed.data.periodId}: TH ${parsed.data.weights.execution} / ĐR ${parsed.data.weights.output} / TĐ ${parsed.data.weights.impact} / LT ${parsed.data.weights.continuity}.`,
        createdAt: new Date().toISOString(),
      }
    );

    return NextResponse.json(result);
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

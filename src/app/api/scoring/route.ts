import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { canConfigureWeights } from "@/lib/rbac";
import { calculatePartnerScore, validateWeights } from "@/lib/scoring";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";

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
  const user = await getCurrentUser();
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

  const store = await loadStore();
  const period = store.periods.find((p) => p.id === parsed.data.periodId);
  if (!period) {
    return NextResponse.json({ error: "Không tìm thấy kỳ đánh giá." }, { status: 404 });
  }

  period.weights = { ...parsed.data.weights };
  const nowIso = new Date().toISOString();

  // Tính lại điểm của kỳ này và lưu snapshot trọng số
  store.partnerScores = store.partnerScores.map((sc) => {
    if (sc.periodId !== period.id) return sc;
    const calc = calculatePartnerScore(sc.inputs, period.weights);
    return {
      ...sc,
      weightsSnapshot: calc.weightsSnapshot,
      totalScore: calc.totalScore,
      classification: calc.classification,
      classificationLabel: calc.classificationLabel,
      rationale: calc.rationale,
      computedAt: nowIso,
    };
  });

  addAuditLog(user, {
    action: "UPDATE_WEIGHTS",
    entityType: "SCORING",
    entityId: period.id,
    summary: `Cập nhật trọng số kỳ "${period.name}": TH ${period.weights.execution} / ĐR ${period.weights.output} / TĐ ${period.weights.impact} / LT ${period.weights.continuity}.`,
  }, store);
  await saveStore(store);

  return NextResponse.json({
    period,
    partnerScores: store.partnerScores,
  });
}

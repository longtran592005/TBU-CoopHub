import { formatDateVN, getQuarterFromDate } from "./format";
import {
  Activity,
  Agreement,
  Commitment,
  CommitmentBreakdown,
  EvaluationPeriod,
  Evidence,
  PartnerScoreInput,
  PartnerScoreResult,
  RubricEvaluation,
  SCORE_CLASSIFICATION_LABELS,
  ScoreClassification,
  ScoreWeights,
  SourceEvidenceRef,
} from "./types";

export const DEFAULT_WEIGHTS: ScoreWeights = {
  execution: 40,
  output: 25,
  impact: 25,
  continuity: 10,
};

export const PROPOSAL_NOTICE = "Đề xuất, chờ chuyên gia xác nhận";

export function validateWeights(weights: ScoreWeights): {
  valid: boolean;
  sum: number;
  error?: string;
} {
  const values = [
    weights.execution,
    weights.output,
    weights.impact,
    weights.continuity,
  ];

  if (values.some((v) => !Number.isFinite(v) || v < 0 || v > 100)) {
    return {
      valid: false,
      sum: values.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0),
      error: "Mỗi trọng số phải nằm trong khoảng từ 0 đến 100.",
    };
  }

  const sum = Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
  if (sum !== 100) {
    return {
      valid: false,
      sum,
      error: `Tổng trọng số hiện là ${sum}, bắt buộc phải bằng 100.`,
    };
  }

  return { valid: true, sum: 100 };
}

export function classifyScore(score: number | null): ScoreClassification {
  if (score === null || !Number.isFinite(score)) {
    return "CHUA_DU_CO_SO";
  }
  if (score >= 70) return "HIEU_QUA";
  if (score >= 40) return "CAN_THUC_DAY";
  return "KEM_HIEU_QUA";
}

function clampComponent(value: number): number {
  if (value < 0) return 0;
  if (value > 100) return 100;
  return value;
}

/**
 * Tính điểm từ 4 thành phần đã biết (dùng cho test công thức thuần và tổng hợp cuối).
 */
export function calculatePartnerScore(
  inputs: PartnerScoreInput,
  weights: ScoreWeights = DEFAULT_WEIGHTS
): {
  totalScore: number | null;
  classification: ScoreClassification;
  classificationLabel: string;
  rationale: string[];
  weightsSnapshot: ScoreWeights;
} {
  const check = validateWeights(weights);
  if (!check.valid) {
    throw new Error(check.error || "Trọng số không hợp lệ.");
  }

  const missing: string[] = [];
  if (inputs.execution === null || inputs.execution === undefined)
    missing.push("Thực hiện");
  if (inputs.output === null || inputs.output === undefined)
    missing.push("Đầu ra");
  if (inputs.impact === null || inputs.impact === undefined)
    missing.push("Tác động");
  if (inputs.continuity === null || inputs.continuity === undefined)
    missing.push("Liên tục");

  const weightsSnapshot: ScoreWeights = { ...weights };

  if (missing.length > 0) {
    return {
      totalScore: null,
      classification: "CHUA_DU_CO_SO",
      classificationLabel: SCORE_CLASSIFICATION_LABELS.CHUA_DU_CO_SO,
      rationale: [
        `Thiếu cơ sở thành phần: ${missing.join(", ")}.`,
        "Không quy đổi dữ liệu thiếu thành 0 điểm.",
      ],
      weightsSnapshot,
    };
  }

  const exec = clampComponent(inputs.execution as number);
  const out = clampComponent(inputs.output as number);
  const imp = clampComponent(inputs.impact as number);
  const cont = clampComponent(inputs.continuity as number);

  const cExec = Math.round(((exec * weights.execution) / 100) * 100) / 100;
  const cOut = Math.round(((out * weights.output) / 100) * 100) / 100;
  const cImp = Math.round(((imp * weights.impact) / 100) * 100) / 100;
  const cCont = Math.round(((cont * weights.continuity) / 100) * 100) / 100;

  const rawTotal =
    (exec * weights.execution +
      out * weights.output +
      imp * weights.impact +
      cont * weights.continuity) /
    100;
  const totalScore = Math.round(rawTotal * 10) / 10;
  const classification = classifyScore(totalScore);

  const rationale = [
    `Thực hiện: ${exec.toFixed(1)} × ${weights.execution}% = ${cExec.toFixed(1)}`,
    `Đầu ra: ${out.toFixed(1)} × ${weights.output}% = ${cOut.toFixed(1)}`,
    `Tác động: ${imp.toFixed(1)} × ${weights.impact}% = ${cImp.toFixed(1)}`,
    `Liên tục: ${cont.toFixed(1)} × ${weights.continuity}% = ${cCont.toFixed(1)}`,
    `Tổng: ${totalScore.toFixed(1)} / 100 → ${SCORE_CLASSIFICATION_LABELS[classification]}`,
  ];

  return {
    totalScore,
    classification,
    classificationLabel: SCORE_CLASSIFICATION_LABELS[classification],
    rationale,
    weightsSnapshot,
  };
}

/**
 * Xác định số quý đã bắt đầu trong kỳ 12 tháng (1..4) theo ngày tham chiếu `asOfDate`.
 */
export function getStartedQuartersInfo(
  period: EvaluationPeriod,
  asOfDate: Date = new Date()
): { isProvisional: boolean; startedQuarters: number; periodEnded: boolean } {
  const start = new Date(`${period.startDate}T00:00:00Z`);
  const end = new Date(`${period.endDate}T23:59:59Z`);
  const nowMs = asOfDate.getTime();

  if (nowMs > end.getTime()) {
    return { isProvisional: false, startedQuarters: 4, periodEnded: true };
  }
  if (nowMs < start.getTime()) {
    return { isProvisional: true, startedQuarters: 0, periodEnded: false };
  }

  // Kỳ đang chạy: chỉ tính các quý đã bắt đầu
  const month = asOfDate.getUTCMonth() + 1;
  const startedQuarters = Math.min(4, Math.max(1, Math.ceil(month / 3)));
  return { isProvisional: true, startedQuarters, periodEnded: false };
}

/**
 * Kiểm tra xem thỏa thuận của đối tác đã có hiệu lực ít nhất 1 quý (>= 90 ngày)
 * tính đến cuối kỳ hoặc ngày hiện tại (với kỳ đang chạy).
 */
export function getEffectiveDaysInPeriod(
  agreement: Agreement,
  period: EvaluationPeriod,
  asOfDate: Date = new Date()
): number {
  if (agreement.status !== "HIEU_LUC" && agreement.status !== "GIA_HAN") {
    return 0;
  }
  if (!agreement.signedDate) return 0;

  const signed = new Date(`${agreement.signedDate}T00:00:00Z`).getTime();
  const periodEnd = new Date(`${period.endDate}T23:59:59Z`).getTime();
  const refEnd = Math.min(periodEnd, asOfDate.getTime());

  if (signed > refEnd) return 0;
  return Math.floor((refEnd - signed) / (1000 * 60 * 60 * 24));
}

function isDateInPeriod(dateStr: string, period: EvaluationPeriod): boolean {
  return dateStr >= period.startDate && dateStr <= period.endDate;
}

/**
 * Tính điểm đầy đủ cho 1 đối tác TỪ DỮ LIỆU LIÊN KẾT THẬT:
 * - Gộp cam kết của MỌI thỏa thuận hiệu lực của đối tác trong kỳ.
 * - Minh chứng thuộc kỳ theo NGÀY HOẠT ĐỘNG (`activity.activityDate`).
 * - Chỉ tính minh chứng đã xác nhận (`verified === true`).
 * - Thực hiện = trung bình các tỷ lệ `min(100, đạt / chỉ tiêu * 100)` của từng cam kết (KHÔNG cộng chỉ tiêu khác đơn vị).
 * - Liên tục = số quý có hoạt động (kèm minh chứng xác nhận) / số quý đã bắt đầu (kỳ đang chạy -> "Tạm tính", đã qua -> 4 quý, không có hoạt động -> 0).
 * - Đầu ra & Tác động = lấy từ RubricEvaluation đã chấm (có minh chứng xác nhận & lý do chấm).
 * - Thỏa thuận hiệu lực < 1 quý (90 ngày) -> "Chưa đủ cơ sở".
 */
export function computePartnerScoreFromChain(params: {
  partnerId: string;
  period: EvaluationPeriod;
  agreements: Agreement[];
  commitments: Commitment[];
  activities: Activity[];
  evidences: Evidence[];
  rubricEvaluations: RubricEvaluation[];
  asOfDate?: Date;
}): PartnerScoreResult {
  const {
    partnerId,
    period,
    agreements,
    commitments,
    activities,
    evidences,
    rubricEvaluations,
    asOfDate = new Date(),
  } = params;

  const { isProvisional, startedQuarters, periodEnded } = getStartedQuartersInfo(
    period,
    asOfDate
  );

  const activeAgreements = agreements.filter(
    (a) =>
      a.partnerId === partnerId &&
      (a.status === "HIEU_LUC" || a.status === "GIA_HAN")
  );
  const activeAgreementIds = new Set(activeAgreements.map((a) => a.id));
  const agreementById = new Map(activeAgreements.map((a) => [a.id, a]));

  const maxEffectiveDays = activeAgreements.reduce(
    (max, ag) => Math.max(max, getEffectiveDaysInPeriod(ag, period, asOfDate)),
    0
  );

  // Hoạt động thuộc các thỏa thuận hiệu lực của đối tác trong kỳ (theo activityDate), bỏ qua hoạt động đã hủy
  const periodActivities = activities.filter(
    (act) =>
      !act.cancelled &&
      act.partnerId === partnerId &&
      activeAgreementIds.has(act.agreementId) &&
      isDateInPeriod(act.activityDate, period)
  );
  const activityById = new Map(periodActivities.map((a) => [a.id, a]));

  const partnerCommitments = commitments.filter(
    (c) => !c.cancelled && c.partnerId === partnerId && activeAgreementIds.has(c.agreementId)
  );
  const commitmentById = new Map(partnerCommitments.map((c) => [c.id, c]));

  // Chỉ lấy minh chứng ĐÃ XÁC NHẬN thuộc các hoạt động trong kỳ
  const verifiedEvidences = evidences.filter(
    (ev) => ev.verified && activityById.has(ev.activityId)
  );

  const sourceEvidences: SourceEvidenceRef[] = verifiedEvidences.map((ev) => {
    const act = activityById.get(ev.activityId)!;
    const cm = commitmentById.get(ev.commitmentId);
    return {
      evidenceId: ev.id,
      title: ev.title,
      fileName: ev.fileName,
      contributedValue: ev.contributedValue,
      unitLabel: cm?.unitLabel || "",
      activityTitle: act.title,
      activityDate: act.activityDate,
      quarter: getQuarterFromDate(act.activityDate),
      commitmentTitle: cm?.title || "",
      verifiedByName: ev.verifiedByName,
    };
  });

  // Kiểm tra điều kiện tối thiểu: thỏa thuận hiệu lực >= 1 quý (90 ngày)
  if (activeAgreements.length === 0 || maxEffectiveDays < 90) {
    const reason =
      activeAgreements.length === 0
        ? "Chưa có thỏa thuận hiệu lực trong kỳ."
        : `Thỏa thuận mới hiệu lực ${maxEffectiveDays} ngày (dưới 1 quý / 90 ngày).`;
    return {
      id: `sc-${period.id}-${partnerId}`,
      periodId: period.id,
      partnerId,
      inputs: { execution: null, output: null, impact: null, continuity: null },
      weightsSnapshot: { ...period.weights },
      totalScore: null,
      classification: "CHUA_DU_CO_SO",
      classificationLabel: SCORE_CLASSIFICATION_LABELS.CHUA_DU_CO_SO,
      isProvisional,
      quartersEvaluated: startedQuarters,
      activeQuarters: 0,
      insufficientReason: reason,
      commitmentBreakdowns: [],
      sourceEvidences,
      outcomeEvaluation: null,
      impactEvaluation: null,
      formulaNote: `Trọng số ${period.weights.execution}/${period.weights.output}/${period.weights.impact}/${period.weights.continuity} (${PROPOSAL_NOTICE})`,
      rationale: [reason, "Ghi nhận Chưa đủ cơ sở, không tính là 0 điểm."],
      computedAt: asOfDate.toISOString(),
    };
  }

  // 1. Thực hiện: trung bình tỷ lệ min(100, đạt / chỉ tiêu * 100) của từng cam kết
  const commitmentBreakdowns: CommitmentBreakdown[] = partnerCommitments
    .filter((cm) => cm.targetValue > 0)
    .map((cm) => {
      const achieved = verifiedEvidences
        .filter((ev) => ev.commitmentId === cm.id)
        .reduce((sum, ev) => sum + (Number(ev.contributedValue) || 0), 0);
      const ratio = Math.min(
        100,
        Math.round((achieved / cm.targetValue) * 1000) / 10
      );
      return {
        commitmentId: cm.id,
        agreementCode: agreementById.get(cm.agreementId)?.code || cm.agreementId,
        title: cm.title,
        targetValue: cm.targetValue,
        verifiedAchieved: achieved,
        unitLabel: cm.unitLabel,
        ratio,
      };
    });

  let executionScore: number | null = null;
  if (commitmentBreakdowns.length > 0) {
    if (verifiedEvidences.length > 0 || periodEnded) {
      const avg =
        commitmentBreakdowns.reduce((sum, b) => sum + b.ratio, 0) /
        commitmentBreakdowns.length;
      executionScore = Math.round(avg * 10) / 10;
    }
  }

  // 2. Liên tục: số quý đã bắt đầu có >= 1 hoạt động kèm minh chứng đã xác nhận
  const activeQuarterSet = new Set<number>();
  for (const ev of verifiedEvidences) {
    const act = activityById.get(ev.activityId)!;
    const q = getQuarterFromDate(act.activityDate);
    if (q <= startedQuarters) {
      activeQuarterSet.add(q);
    }
  }
  const activeQuarters = activeQuarterSet.size;
  const continuityScore: number | null =
    startedQuarters > 0
      ? Math.round((activeQuarters / startedQuarters) * 1000) / 10
      : null;

  // 3. Đầu ra & 4. Tác động: bắt buộc có RubricEvaluation gắn minh chứng đã xác nhận hợp lệ.
  // Nếu BẤT KỲ minh chứng nào trong danh sách evidenceIds bị bỏ xác nhận -> đánh giá không còn hiệu lực.
  const validVerifiedIds = new Set(verifiedEvidences.map((e) => e.id));
  const outcomeEval =
    rubricEvaluations.find(
      (r) =>
        r.periodId === period.id &&
        r.partnerId === partnerId &&
        r.dimension === "OUTCOME" &&
        r.reason.trim().length > 0 &&
        r.evidenceIds.length > 0 &&
        r.evidenceIds.every((id) => validVerifiedIds.has(id))
    ) || null;

  const impactEval =
    rubricEvaluations.find(
      (r) =>
        r.periodId === period.id &&
        r.partnerId === partnerId &&
        r.dimension === "IMPACT" &&
        r.reason.trim().length > 0 &&
        r.evidenceIds.length > 0 &&
        r.evidenceIds.every((id) => validVerifiedIds.has(id))
    ) || null;

  const inputs: PartnerScoreInput = {
    execution: executionScore,
    output: outcomeEval ? outcomeEval.level : null,
    impact: impactEval ? impactEval.level : null,
    continuity: continuityScore,
  };

  const calc = calculatePartnerScore(inputs, period.weights);

  const detailedRationale: string[] = [];
  if (executionScore !== null) {
    const parts = commitmentBreakdowns
      .map((b) => `${b.verifiedAchieved}/${b.targetValue} ${b.unitLabel} = ${b.ratio}%`)
      .join("; ");
    detailedRationale.push(
      `Thực hiện (TB tỷ lệ ${commitmentBreakdowns.length} cam kết): ${parts} → ${executionScore}`
    );
  } else {
    detailedRationale.push("Thực hiện: Chưa có minh chứng xác nhận trong kỳ.");
  }

  detailedRationale.push(
    outcomeEval
      ? `Đầu ra (mức hoàn thiện): ${outcomeEval.level} — ${outcomeEval.reason}`
      : "Đầu ra: Chưa có đánh giá kèm minh chứng xác nhận."
  );

  detailedRationale.push(
    impactEval
      ? `Tác động (người học/giảng viên/Trường): ${impactEval.level} — ${impactEval.reason}`
      : "Tác động: Chưa có đánh giá kèm minh chứng xác nhận."
  );

  detailedRationale.push(
    `Liên tục: ${activeQuarters}/${startedQuarters} quý có hoạt động xác nhận${
      isProvisional ? " (tạm tính theo quý đã bắt đầu)" : " (đủ 4 quý)"
    } → ${continuityScore ?? "—"}`
  );

  detailedRationale.push(...calc.rationale.slice(-1));
  if (isProvisional && calc.totalScore !== null) {
    detailedRationale.push(`Ghi chú: Điểm tạm tính đến ${formatDateVN(asOfDate)}.`);
  }

  return {
    id: `sc-${period.id}-${partnerId}`,
    periodId: period.id,
    partnerId,
    inputs,
    weightsSnapshot: calc.weightsSnapshot,
    totalScore: calc.totalScore,
    classification: calc.classification,
    classificationLabel: calc.classificationLabel,
    isProvisional,
    quartersEvaluated: startedQuarters,
    activeQuarters,
    commitmentBreakdowns,
    sourceEvidences,
    outcomeEvaluation: outcomeEval,
    impactEvaluation: impactEval,
    formulaNote: `Trọng số ${period.weights.execution}/${period.weights.output}/${period.weights.impact}/${period.weights.continuity} (${PROPOSAL_NOTICE})`,
    rationale: detailedRationale,
    computedAt: asOfDate.toISOString(),
  };
}

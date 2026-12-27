import {
  PartnerScoreInput,
  SCORE_CLASSIFICATION_LABELS,
  ScoreClassification,
  ScoreWeights,
} from "./types";

export const DEFAULT_WEIGHTS: ScoreWeights = {
  execution: 40,
  output: 25,
  impact: 25,
  continuity: 10,
};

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
        `Thiếu dữ liệu thành phần: ${missing.join(", ")}.`,
        "Hệ thống không quy đổi dữ liệu thiếu thành 0 điểm để tránh đánh giá sai đối tác.",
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
    `Thực hiện: ${exec} × ${weights.execution}% = ${cExec.toFixed(1)} điểm`,
    `Đầu ra: ${out} × ${weights.output}% = ${cOut.toFixed(1)} điểm`,
    `Tác động: ${imp} × ${weights.impact}% = ${cImp.toFixed(1)} điểm`,
    `Liên tục: ${cont} × ${weights.continuity}% = ${cCont.toFixed(1)} điểm`,
    `Tổng điểm kỳ đánh giá: ${totalScore.toFixed(1)} / 100 → ${SCORE_CLASSIFICATION_LABELS[classification]}`,
  ];

  return {
    totalScore,
    classification,
    classificationLabel: SCORE_CLASSIFICATION_LABELS[classification],
    rationale,
    weightsSnapshot,
  };
}

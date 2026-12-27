import { formatDateVN } from "./format";
import { filterVisibleRecords } from "./rbac";
import { CoopHubStore, EvaluationPeriod, PartnerScoreResult, User } from "./types";

export interface ReportSummaryRow {
  partnerName: string;
  country: string;
  unitName: string;
  execution: string;
  output: string;
  impact: string;
  continuity: string;
  totalScore: string;
  classification: string;
}

export function buildScopedReportRows(
  user: User,
  store: CoopHubStore,
  period?: EvaluationPeriod
): ReportSummaryRow[] {
  const visiblePartners = filterVisibleRecords(user, store.partners);
  const unitMap = new Map(store.units.map((u) => [u.id, u.shortName]));
  const scoreMap = new Map<string, PartnerScoreResult>();

  const targetPeriod = period || store.periods.find((p) => p.isCurrent) || store.periods[0];
  if (targetPeriod) {
    for (const s of store.partnerScores) {
      if (s.periodId === targetPeriod.id) scoreMap.set(s.partnerId, s);
    }
  }

  return visiblePartners.map((p) => {
    const sc = scoreMap.get(p.id);
    return {
      partnerName: p.name,
      country: p.country,
      unitName: unitMap.get(p.unitId) || p.unitId,
      execution: sc?.inputs.execution !== null && sc?.inputs.execution !== undefined ? String(sc.inputs.execution) : "—",
      output: sc?.inputs.output !== null && sc?.inputs.output !== undefined ? String(sc.inputs.output) : "—",
      impact: sc?.inputs.impact !== null && sc?.inputs.impact !== undefined ? String(sc.inputs.impact) : "—",
      continuity: sc?.inputs.continuity !== null && sc?.inputs.continuity !== undefined ? String(sc.inputs.continuity) : "—",
      totalScore: sc?.totalScore !== null && sc?.totalScore !== undefined ? sc.totalScore.toFixed(1) : "Chưa đủ cơ sở",
      classification: sc?.classificationLabel || "Chưa đủ cơ sở",
    };
  });
}

function csvEscape(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

/**
 * Tạo nội dung CSV có UTF-8 BOM để mở trực tiếp trên Microsoft Excel giữ nguyên dấu tiếng Việt.
 */
export function buildReportCsv(
  user: User,
  store: CoopHubStore,
  scope: "summary" | "unit" | "partner" = "summary"
): string {
  const rows = buildScopedReportRows(user, store);
  const period = store.periods.find((p) => p.isCurrent) || store.periods[0];
  const headerLines = [
    `Báo cáo TBU CoopHub (${scope})`,
    `Kỳ đánh giá: ${period?.name || "—"} (${formatDateVN(period?.startDate)} - ${formatDateVN(period?.endDate)})`,
    `Người xuất: ${user.fullName} (${user.roleLabel})`,
    "",
  ];

  const tableHeader = [
    "Đối tác",
    "Quốc gia",
    "Đơn vị phụ trách",
    "Thực hiện",
    "Đầu ra",
    "Tác động",
    "Liên tục",
    "Tổng điểm",
    "Xếp loại",
  ]
    .map(csvEscape)
    .join(",");

  const bodyLines = rows.map((r) =>
    [
      r.partnerName,
      r.country,
      r.unitName,
      r.execution,
      r.output,
      r.impact,
      r.continuity,
      r.totalScore,
      r.classification,
    ]
      .map(csvEscape)
      .join(",")
  );

  return "\uFEFF" + [...headerLines, tableHeader, ...bodyLines].join("\r\n");
}

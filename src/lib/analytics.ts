import { formatDateVN } from "./format";
import { Activity, Agreement, PartnerScoreResult, PeriodSnapshot } from "./types";

export interface PeriodComparisonRow {
  partnerId: string;
  previousScore: number | null;
  currentScore: number | null;
  delta: number | null;
  trend: "UP" | "DOWN" | "FLAT" | "INSUFFICIENT";
}

export function comparePeriodScores(
  previousSnapshot: PeriodSnapshot | undefined,
  currentScores: PartnerScoreResult[]
): PeriodComparisonRow[] {
  const prevMap = new Map<string, PartnerScoreResult>();
  if (previousSnapshot) {
    for (const s of previousSnapshot.scores) prevMap.set(s.partnerId, s);
  }

  return currentScores.map((cur) => {
    const prev = prevMap.get(cur.partnerId);
    const prevScore = prev?.totalScore ?? null;
    const curScore = cur.totalScore ?? null;

    if (prevScore === null || curScore === null) {
      return {
        partnerId: cur.partnerId,
        previousScore: prevScore,
        currentScore: curScore,
        delta: null,
        trend: "INSUFFICIENT" as const,
      };
    }

    const delta = Math.round((curScore - prevScore) * 10) / 10;
    const trend = delta > 0 ? "UP" : delta < 0 ? "DOWN" : "FLAT";
    return {
      partnerId: cur.partnerId,
      previousScore: prevScore,
      currentScore: curScore,
      delta,
      trend,
    };
  });
}

export interface StaleAgreementAlert {
  agreementId: string;
  agreementCode: string;
  title: string;
  daysInactive: number;
  lastActivityDate: string | null;
  reason: string;
}

/**
 * Phát hiện thỏa thuận đang hiệu lực nhưng quá `thresholdDays` (mặc định 120 ngày)
 * chưa ghi nhận hoạt động mới, kèm giải thích rõ lý do cảnh báo.
 */
export function detectStaleAgreements(
  agreements: Agreement[],
  activities: Activity[],
  thresholdDays = 120,
  asOfDate: Date = new Date()
): StaleAgreementAlert[] {
  const alerts: StaleAgreementAlert[] = [];

  for (const ag of agreements) {
    if (ag.status !== "HIEU_LUC" && ag.status !== "GIA_HAN") continue;
    const agActivities = activities
      .filter((a) => a.agreementId === ag.id && !a.cancelled)
      .sort((a, b) => b.activityDate.localeCompare(a.activityDate));

    const lastDateStr = agActivities[0]?.activityDate || ag.signedDate || null;
    if (!lastDateStr) continue;

    const lastMs = new Date(`${lastDateStr}T00:00:00Z`).getTime();
    const diffDays = Math.floor((asOfDate.getTime() - lastMs) / (1000 * 60 * 60 * 24));

    if (diffDays >= thresholdDays) {
      const reason =
        agActivities.length > 0
          ? `Hoạt động gần nhất vào ${formatDateVN(lastDateStr)} (${diffDays} ngày trước, vượt ngưỡng ${thresholdDays} ngày).`
          : `Đã ký ngày ${formatDateVN(lastDateStr)} nhưng chưa có hoạt động nào sau ${diffDays} ngày (vượt ngưỡng ${thresholdDays} ngày).`;

      alerts.push({
        agreementId: ag.id,
        agreementCode: ag.code,
        title: ag.title,
        daysInactive: diffDays,
        lastActivityDate: agActivities[0]?.activityDate || null,
        reason,
      });
    }
  }

  return alerts.sort((a, b) => b.daysInactive - a.daysInactive);
}

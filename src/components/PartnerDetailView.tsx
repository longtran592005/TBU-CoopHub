"use client";

import { ArrowLeft, Calendar, Mail, User as UserIcon } from "lucide-react";
import {
  Activity,
  Agreement,
  EvaluationPeriod,
  PARTNER_TYPE_LABELS,
  Partner,
  PartnerScoreResult,
  PeriodSnapshot,
  Unit,
} from "@/lib/types";
import { formatDateVN } from "@/lib/format";
import { AccessBadge, ScoreBadge, StatusBadge } from "./StatusBadges";

interface PartnerDetailViewProps {
  partner: Partner;
  units: Unit[];
  agreements: Agreement[];
  activities: Activity[];
  periods: EvaluationPeriod[];
  currentScores: PartnerScoreResult[];
  periodSnapshots: PeriodSnapshot[];
  onBack: () => void;
}

export function PartnerDetailView({
  partner,
  units,
  agreements,
  activities,
  periods,
  currentScores,
  periodSnapshots,
  onBack,
}: PartnerDetailViewProps) {
  const unitName = units.find((u) => u.id === partner.unitId)?.name || partner.unitId;
  const ptAgreements = agreements.filter((a) => a.partnerId === partner.id);
  const ptActivities = activities
    .filter((a) => a.partnerId === partner.id)
    .sort((a, b) => b.activityDate.localeCompare(a.activityDate));

  // Điểm qua các kỳ (gộp điểm kỳ hiện tại và bản chụp các kỳ đã chốt)
  const periodScoreRows = periods.map((per) => {
    const snap = periodSnapshots.find((s) => s.periodId === per.id);
    const sc =
      snap?.scores.find((s) => s.partnerId === partner.id) ||
      currentScores.find((s) => s.periodId === per.id && s.partnerId === partner.id) ||
      null;
    return { period: per, score: sc };
  });

  return (
    <div className="animate-soft-reveal space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-3.5 py-2 text-xs font-medium text-[#16529A] hover:bg-[#F2F7FD]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Quay lại danh bạ đối tác
      </button>

      {/* Thông tin chung & người liên hệ */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-[#0E243E]">{partner.name}</h2>
              <AccessBadge level={partner.accessLevel} />
            </div>
            <p className="mt-1 text-sm text-[#5B7492]">
              {PARTNER_TYPE_LABELS[partner.type]} — {partner.country} · Phụ trách:{" "}
              <span className="font-medium text-[#16529A]">{unitName}</span>
            </p>
            {partner.notes ? (
              <p className="mt-3 text-sm text-[#3D5673]">{partner.notes}</p>
            ) : null}
          </div>
          <div className="min-w-[230px] rounded-xl border border-[#E5EEF8] bg-[#F7FAFE] p-4 text-xs">
            <p className="font-semibold text-[#0E243E]">Người liên hệ</p>
            <p className="mt-2 flex items-center gap-1.5 text-[#3D5673]">
              <UserIcon className="h-3.5 w-3.5 text-[#16529A]" aria-hidden="true" />
              {partner.contactName}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-[#3D5673]">
              <Mail className="h-3.5 w-3.5 text-[#16529A]" aria-hidden="true" />
              {partner.contactEmail}
            </p>
          </div>
        </div>
      </section>

      {/* Điểm qua các kỳ */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0E243E]">Điểm đánh giá qua các kỳ</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {periodScoreRows.map(({ period, score }) => (
            <div
              key={period.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#E5EEF8] bg-[#FAFDFE] p-4"
            >
              <div>
                <p className="text-sm font-semibold text-[#0E243E]">{period.name}</p>
                <p className="tabular-nums text-xs text-[#5B7492]">
                  {formatDateVN(period.startDate)} – {formatDateVN(period.endDate)} ·{" "}
                  {period.isLocked ? "Đã chốt" : "Tạm tính"}
                </p>
              </div>
              {score ? (
                <ScoreBadge classification={score.classification} score={score.totalScore} />
              ) : (
                <span className="text-xs text-[#647C99]">Chưa có dữ liệu</span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Thỏa thuận & Hoạt động */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="text-base font-semibold text-[#0E243E]">
            Thỏa thuận ({ptAgreements.length})
          </h3>
          <div className="mt-3 space-y-2.5">
            {ptAgreements.length === 0 ? (
              <p className="text-xs text-[#647C99]">Chưa có thỏa thuận.</p>
            ) : (
              ptAgreements.map((ag) => (
                <div
                  key={ag.id}
                  className="rounded-xl border border-[#E5EEF8] bg-[#FAFDFE] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="tabular-nums font-semibold text-[#16529A]">{ag.code}</span>
                    <StatusBadge status={ag.status} />
                  </div>
                  <p className="mt-1 font-medium text-[#0E243E]">{ag.title}</p>
                  <p className="tabular-nums mt-1 text-[#5B7492]">
                    Ký: {formatDateVN(ag.signedDate)} · Hết hạn: {formatDateVN(ag.expiryDate)}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="text-base font-semibold text-[#0E243E]">
            Hoạt động triển khai ({ptActivities.length})
          </h3>
          <div className="mt-3 space-y-2.5">
            {ptActivities.length === 0 ? (
              <p className="text-xs text-[#647C99]">Chưa có hoạt động trong phạm vi xem.</p>
            ) : (
              ptActivities.map((act) => (
                <div
                  key={act.id}
                  className="rounded-xl border border-[#E5EEF8] bg-[#FAFDFE] p-3.5 text-xs"
                >
                  <p className="font-medium text-[#0E243E]">{act.title}</p>
                  <p className="tabular-nums mt-1 flex items-center gap-1 text-[#5B7492]">
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    Q{act.quarter} — {formatDateVN(act.activityDate)}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

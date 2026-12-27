"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Agreement,
  Commitment,
  EvaluationPeriod,
  Evidence,
  Partner,
  PartnerScoreResult,
  PeriodSnapshot,
  Unit,
  User,
} from "@/lib/types";
import { PendingReminder } from "@/lib/reminders";
import { formatDateVN } from "@/lib/format";
import { comparePeriodScores, detectStaleAgreements } from "@/lib/analytics";
import { buildMyTasks } from "@/lib/my-tasks";
import { AccessBadge, ScoreBadge } from "./StatusBadges";
import { EmptyState } from "./StateFeedback";

interface DashboardViewProps {
  partners: Partner[];
  agreements: Agreement[];
  commitments: Commitment[];
  activities: Activity[];
  evidences: Evidence[];
  partnerScores: PartnerScoreResult[];
  periodSnapshots?: PeriodSnapshot[];
  pendingReminders: PendingReminder[];
  currentPeriod?: EvaluationPeriod;
  currentUser?: User;
  units: Unit[];
  onNavigate: (tab: string, targetId?: string) => void;
}

export function DashboardView({
  partners,
  agreements,
  commitments,
  activities,
  evidences,
  partnerScores,
  periodSnapshots = [],
  pendingReminders,
  currentPeriod,
  currentUser,
  units,
  onNavigate,
}: DashboardViewProps) {
  const [expandedScoreId, setExpandedScoreId] = useState<string | null>(null);

  const myTasks = useMemo(
    () =>
      currentUser
        ? buildMyTasks(currentUser, agreements, evidences, pendingReminders)
        : [],
    [agreements, currentUser, evidences, pendingReminders]
  );

  const staleAlerts = useMemo(
    () => detectStaleAgreements(agreements, activities, 120),
    [agreements, activities]
  );

  const previousSnapshot = useMemo(() => {
    const prev = periodSnapshots
      .filter((s) => s.periodId !== currentPeriod?.id)
      .sort((a, b) => b.lockedAt.localeCompare(a.lockedAt));
    return prev[0];
  }, [currentPeriod?.id, periodSnapshots]);

  const periodComparisons = useMemo(
    () => comparePeriodScores(previousSnapshot, partnerScores),
    [partnerScores, previousSnapshot]
  );

  const metrics = useMemo(() => {
    const awaitingApproval = agreements.filter((a) => a.status === "THAM_DINH").length;
    const awaitingReview = agreements.filter((a) => a.status === "DE_XUAT").length;
    const activeAgreements = agreements.filter((a) => a.status === "HIEU_LUC").length;
    const validScores = partnerScores.filter(
      (s): s is PartnerScoreResult & { totalScore: number } =>
        typeof s.totalScore === "number"
    );
    const avgScore =
      validScores.length > 0
        ? validScores.reduce((acc, s) => acc + s.totalScore, 0) / validScores.length
        : null;

    const countByClass = {
      HIEU_QUA: partnerScores.filter((s) => s.classification === "HIEU_QUA").length,
      CAN_THUC_DAY: partnerScores.filter((s) => s.classification === "CAN_THUC_DAY").length,
      KEM_HIEU_QUA: partnerScores.filter((s) => s.classification === "KEM_HIEU_QUA").length,
      CHUA_DU_CO_SO: partnerScores.filter((s) => s.classification === "CHUA_DU_CO_SO").length,
    };

    return {
      awaitingApproval,
      awaitingReview,
      activeAgreements,
      avgScore,
      countByClass,
      verifiedEvidences: evidences.filter((e) => e.verified).length,
      intlPartners: partners.filter((p) => p.scope === "QUOC_TE").length,
      domPartners: partners.filter((p) => p.scope === "TRONG_NUOC").length,
    };
  }, [agreements, evidences, partnerScores, partners]);

  const chartData = useMemo(
    () => [
      { name: "Hiệu quả", count: metrics.countByClass.HIEU_QUA, color: "#147257" },
      { name: "Cần thúc đẩy", count: metrics.countByClass.CAN_THUC_DAY, color: "#C97D1A" },
      { name: "Kém hiệu quả", count: metrics.countByClass.KEM_HIEU_QUA, color: "#B84237" },
      { name: "Chưa đủ cơ sở", count: metrics.countByClass.CHUA_DU_CO_SO, color: "#68829E" },
    ],
    [metrics.countByClass]
  );

  const chainStages = useMemo(
    () => [
      { key: "cm", label: "Cam kết", count: commitments.length },
      { key: "act", label: "Hoạt động", count: activities.length },
      {
        key: "ev",
        label: "Minh chứng xác nhận",
        count: `${metrics.verifiedEvidences}/${evidences.length}`,
      },
      {
        key: "sc",
        label: "Đối tác đủ điểm",
        count: partnerScores.filter((s) => s.totalScore !== null).length,
      },
    ],
    [activities.length, commitments.length, evidences.length, metrics.verifiedEvidences, partnerScores]
  );

  const sortedScores = useMemo(
    () =>
      [...partnerScores].sort((a, b) => {
        if (a.totalScore === null && b.totalScore === null) return 0;
        if (a.totalScore === null) return 1;
        if (b.totalScore === null) return -1;
        return a.totalScore - b.totalScore;
      }),
    [partnerScores]
  );

  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.shortName])), [units]);

  return (
    <div className="animate-soft-reveal space-y-6">
      {/* Dải tổng quan 10 giây */}
      <section className="tbu-hero-grid overflow-hidden rounded-3xl p-5 text-white shadow-[0_18px_40px_-24px_rgba(12,51,98,0.45)] sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
                {currentPeriod?.name || "Kỳ 2026"}
              </span>
              {currentPeriod?.isLocked ? (
                <span className="rounded-full bg-[#E7F6F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#147257]">
                  Đã chốt kỳ
                </span>
              ) : (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-50">
                  Tạm tính
                </span>
              )}
            </div>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
              Việc cần xử lý
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:min-w-[490px]">
            <button
              type="button"
              onClick={() => onNavigate("agreements")}
              className="rounded-2xl border border-white/20 bg-white/95 p-4 text-left text-[#0E243E] transition hover:bg-white"
            >
              <div className="flex items-center justify-between">
                <Clock className="h-4 w-4 text-[#9C5708]" aria-hidden="true" />
                <span className="rounded-full bg-[#FEF5E5] px-2 py-0.5 text-[11px] font-medium text-[#9C5708]">
                  90/60/30
                </span>
              </div>
              <p className="tabular-nums mt-2.5 text-2xl font-bold">{pendingReminders.length}</p>
              <p className="text-xs text-[#46607C]">Sắp hết hạn</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("agreements")}
              className="rounded-2xl border border-white/20 bg-white/95 p-4 text-left text-[#0E243E] transition hover:bg-white"
            >
              <div className="flex items-center justify-between">
                <FileCheck2 className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
                <span className="rounded-full bg-[#EBF3FC] px-2 py-0.5 text-[11px] font-medium text-[#16529A]">
                  Quy trình
                </span>
              </div>
              <p className="tabular-nums mt-2.5 text-2xl font-bold">
                {metrics.awaitingApproval + metrics.awaitingReview}
              </p>
              <p className="text-xs text-[#46607C]">Chờ thẩm định / duyệt</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("scoring")}
              className="rounded-2xl border border-white/20 bg-white/95 p-4 text-left text-[#0E243E] transition hover:bg-white"
            >
              <div className="flex items-center justify-between">
                <AlertTriangle className="h-4 w-4 text-[#A93328]" aria-hidden="true" />
                <span className="rounded-full bg-[#FDECEB] px-2 py-0.5 text-[11px] font-medium text-[#A93328]">
                  Cần chú ý
                </span>
              </div>
              <p className="tabular-nums mt-2.5 text-2xl font-bold">
                {metrics.countByClass.KEM_HIEU_QUA + metrics.countByClass.CAN_THUC_DAY}
              </p>
              <p className="text-xs text-[#46607C]">Đối tác cần thúc đẩy</p>
            </button>
          </div>
        </div>
      </section>

      {/* 4 chỉ số cốt lõi */}
      <section className="grid grid-cols-2 gap-3.5 xl:grid-cols-4 xl:gap-4">
        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Đối tác</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#0E243E] sm:text-3xl">
            {partners.length}
          </p>
          <p className="mt-1 text-xs text-[#5B7492]">
            {metrics.intlPartners} quốc tế · {metrics.domPartners} trong nước
          </p>
        </div>

        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Thỏa thuận hiệu lực</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#0E243E] sm:text-3xl">
            {metrics.activeAgreements}
          </p>
          <p className="mt-1 text-xs text-[#5B7492]">Tổng {agreements.length} hồ sơ</p>
        </div>

        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Điểm TB kỳ</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <p className="tabular-nums text-2xl font-bold text-[#16529A] sm:text-3xl">
              {metrics.avgScore !== null ? metrics.avgScore.toFixed(1) : "—"}
            </p>
            <span className="text-xs text-[#5B7492]">/ 100</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E6EFF9]">
            <div
              className="h-full rounded-full bg-[#16529A]"
              style={{ width: `${metrics.avgScore !== null ? Math.min(100, metrics.avgScore) : 0}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Minh chứng xác nhận</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#147257] sm:text-3xl">
            {metrics.verifiedEvidences}/{evidences.length}
          </p>
          <p className="mt-1 text-xs text-[#5B7492]">{activities.length} hoạt động</p>
        </div>
      </section>

      {/* Chuỗi liên kết thật */}
      <section className="rounded-2xl border border-[#CFE0F4] bg-[#EBF3FC] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#0E243E]">
            Chuỗi Cam kết → Hoạt động → Minh chứng → Kết quả & Tác động
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("scoring")}
            className="text-xs font-semibold text-[#16529A] hover:underline"
          >
            Mở đánh giá
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {chainStages.map((stage, idx) => (
            <div key={stage.key} className="flex items-center">
              <div className="w-full rounded-2xl border border-[#D4E3F5] bg-white px-4 py-3">
                <p className="text-xs font-medium text-[#5B7492]">{stage.label}</p>
                <p className="tabular-nums mt-1 text-xl font-bold text-[#16529A]">
                  {stage.count}
                </p>
              </div>
              {idx < chainStages.length - 1 ? (
                <ArrowRight
                  className="mx-1.5 hidden h-4 w-4 shrink-0 text-[#6F9CCF] lg:block"
                  aria-hidden="true"
                />
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Biểu đồ & Nhắc hạn */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-[#DAE5F2] bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0E243E]">
                Phân bổ xếp loại đối tác
              </h2>
              <p className="mt-0.5 text-xs text-[#5B7492]">
                Trọng số: {currentPeriod?.weights.execution ?? 40}/{currentPeriod?.weights.output ?? 25}/
                {currentPeriod?.weights.impact ?? 25}/{currentPeriod?.weights.continuity ?? 10} (đề xuất, chờ chuyên gia xác nhận)
              </p>
            </div>
            <TrendingUp className="h-5 w-5 shrink-0 text-[#3680C9]" aria-hidden="true" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -18, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAF1F8" />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#3D5673", fontSize: 12 }}
                  axisLine={{ stroke: "#DAE5F2" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#5B7492", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "#F1F7FD" }}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #DAE5F2",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" name="Số đối tác" radius={[10, 10, 0, 0]} maxBarSize={62}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="flex flex-col rounded-2xl border border-[#DAE5F2] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0E243E]">Nhắc hạn 90/60/30</h2>
            <ShieldCheck className="h-4 w-4 text-[#3680C9]" aria-hidden="true" />
          </div>
          <div className="flex-1">
            {pendingReminders.length === 0 ? (
              <div className="rounded-2xl bg-[#F4F8FC] p-4 text-xs text-[#46607C]">
                Không có nhắc hạn mới.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingReminders.slice(0, 4).map((r) => (
                  <div
                    key={`${r.agreementId}-${r.thresholdDays}`}
                    className="rounded-xl border border-[#E4EDF7] bg-[#F8FBFF] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular-nums text-xs font-semibold text-[#16529A]">
                        {r.agreementCode}
                      </span>
                      <span
                        className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          r.thresholdDays <= 30
                            ? "bg-[#FDECEB] text-[#A93328]"
                            : r.thresholdDays <= 60
                            ? "bg-[#FEF5E5] text-[#9C5708]"
                            : "bg-[#EBF3FC] text-[#16529A]"
                        }`}
                      >
                        Còn {r.daysLeft} ngày
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[#3D5673]">{r.title}</p>
                    <p className="tabular-nums mt-1 text-[11px] text-[#5B7492]">
                      Hạn: {formatDateVN(r.expiryDate)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate("agreements")}
            className="mt-4 w-full rounded-xl border border-[#C6DAF2] bg-[#F1F7FD] py-2.5 text-xs font-semibold text-[#16529A] transition hover:bg-[#E4EFFC]"
          >
            Xem thỏa thuận
          </button>
        </section>
      </div>

      {/* Việc của tôi, Cảnh báo không hoạt động & So sánh kỳ */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="flex flex-col rounded-2xl border border-[#DAE5F2] bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0E243E]">Việc của tôi</h2>
            <span className="tabular-nums rounded-full bg-[#EBF3FC] px-2.5 py-0.5 text-[11px] font-semibold text-[#16529A]">
              {myTasks.length}
            </span>
          </div>
          {myTasks.length === 0 ? (
            <div className="rounded-xl bg-[#F4F8FC] p-4 text-xs text-[#46607C]">
              Không có đầu việc chờ xử lý theo vai trò hiện tại.
            </div>
          ) : (
            <div className="space-y-2">
              {myTasks.slice(0, 6).map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => onNavigate(task.targetTab, task.targetId)}
                  className="flex w-full items-start justify-between gap-2 rounded-xl border border-[#E4EDF7] bg-[#F8FBFF] p-3 text-left transition hover:border-[#C2D8F2] hover:bg-[#EFF6FE]"
                >
                  <span className="text-xs font-medium text-[#0E243E]">{task.title}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      task.priority === "HIGH"
                        ? "bg-[#FDECEB] text-[#A93328]"
                        : "bg-[#EBF3FC] text-[#16529A]"
                    }`}
                  >
                    {task.priority === "HIGH" ? "Ưu tiên" : "Xử lý"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col rounded-2xl border border-[#DAE5F2] bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0E243E]">
              Cảnh báo ít hoạt động
            </h2>
            <span className="tabular-nums rounded-full bg-[#FEF5E5] px-2.5 py-0.5 text-[11px] font-semibold text-[#9C5708]">
              {staleAlerts.length}
            </span>
          </div>
          {staleAlerts.length === 0 ? (
            <div className="rounded-xl bg-[#F4F8FC] p-4 text-xs text-[#46607C]">
              Tất cả thỏa thuận hiệu lực đều có hoạt động trong 120 ngày gần nhất.
            </div>
          ) : (
            <div className="space-y-2">
              {staleAlerts.slice(0, 5).map((alert) => (
                <button
                  key={alert.agreementId}
                  type="button"
                  onClick={() => onNavigate("agreements", alert.agreementId)}
                  className="w-full rounded-xl border border-[#F3DFBC] bg-[#FFFBF2] p-3 text-left transition hover:border-[#E7C284]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="tabular-nums text-xs font-semibold text-[#9C5708]">
                      {alert.agreementCode}
                    </span>
                    <span className="tabular-nums text-[11px] font-medium text-[#9C5708]">
                      {alert.daysInactive} ngày
                    </span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs font-medium text-[#0E243E]">
                    {alert.title}
                  </p>
                  <p className="mt-1 text-[11px] text-[#6B5430]">{alert.reason}</p>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col rounded-2xl border border-[#DAE5F2] bg-white p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0E243E]">So sánh kỳ trước</h2>
            <span className="rounded-full bg-[#F1F5FA] px-2.5 py-0.5 text-[10px] font-medium text-[#5B7492]">
              {previousSnapshot ? "Có bản chụp" : "Chưa có kỳ chốt"}
            </span>
          </div>
          {!previousSnapshot ? (
            <div className="rounded-xl bg-[#F4F8FC] p-4 text-xs text-[#46607C]">
              Chưa có kỳ đánh giá đã chốt trước đó để so sánh tăng/giảm điểm.
            </div>
          ) : (
            <div className="space-y-2">
              {periodComparisons.slice(0, 5).map((row) => {
                const partner = partnerMap.get(row.partnerId);
                if (!partner) return null;
                return (
                  <button
                    key={row.partnerId}
                    type="button"
                    onClick={() => onNavigate("scoring", row.partnerId)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#E4EDF7] bg-[#F8FBFF] px-3 py-2.5 text-left transition hover:bg-[#EFF6FE]"
                  >
                    <span className="truncate text-xs font-medium text-[#0E243E]">
                      {partner.name}
                    </span>
                    <span
                      className={`tabular-nums shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        row.trend === "UP"
                          ? "bg-[#E7F6F1] text-[#147257]"
                          : row.trend === "DOWN"
                          ? "bg-[#FDECEB] text-[#A93328]"
                          : "bg-[#EDF2F7] text-[#4A627D]"
                      }`}
                    >
                      {row.delta === null
                        ? "—"
                        : `${row.delta > 0 ? "+" : ""}${row.delta.toFixed(1)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Bảng theo dõi đối tác — bấm vào xem cách tính & minh chứng nguồn */}
      <section className="overflow-hidden rounded-2xl border border-[#DAE5F2] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF7] px-5 py-4">
          <h2 className="text-base font-semibold text-[#0E243E]">Hiệu quả theo đối tác</h2>
          <span className="tabular-nums rounded-full bg-[#EBF3FC] px-3 py-1 text-xs font-medium text-[#16529A]">
            {sortedScores.length} đối tác
          </span>
        </div>

        {sortedScores.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Chưa có dữ liệu điểm"
              description="Không có đối tác trong phạm vi quyền xem."
            />
          </div>
        ) : (
          <div className="divide-y divide-[#EEF3F9]">
            {sortedScores.map((sc) => {
              const partner = partnerMap.get(sc.partnerId);
              if (!partner) return null;
              const isOpen = expandedScoreId === sc.id;
              return (
                <div key={sc.id} className="px-5 py-4 transition hover:bg-[#F8FBFF]">
                  <div className="flex flex-col gap-3 md:grid md:grid-cols-[2.1fr_1.1fr_1.3fr_0.7fr] md:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#0E243E]">{partner.name}</span>
                        <AccessBadge level={partner.accessLevel} />
                        {sc.isProvisional && sc.totalScore !== null ? (
                          <span className="rounded-full bg-[#EBF3FC] px-2 py-0.5 text-[10px] font-medium text-[#16529A]">
                            Tạm tính
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs text-[#5B7492]">
                        {partner.country} · {partner.scope === "QUOC_TE" ? "Quốc tế" : "Trong nước"}
                      </p>
                    </div>

                    <span className="text-xs text-[#3D5673]">
                      {unitMap.get(partner.unitId) || partner.unitId}
                    </span>

                    <div>
                      <ScoreBadge classification={sc.classification} score={sc.totalScore} />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setExpandedScoreId(isOpen ? null : sc.id)}
                        aria-expanded={isOpen}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F1F7FD] px-2.5 py-1.5 text-xs font-medium text-[#16529A] transition hover:bg-[#E4EFFC]"
                      >
                        {isOpen ? "Ẩn" : "Chi tiết"}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isOpen ? (
                    <div className="mt-3 space-y-3 rounded-xl border border-[#D8E5F4] bg-[#F4F8FD] p-4 text-xs text-[#2D4766]">
                      <div>
                        <p className="mb-1 font-semibold text-[#0E243E]">
                          Cách tính ({sc.formulaNote}):
                        </p>
                        <ul className="space-y-1">
                          {sc.rationale.map((line, i) => (
                            <li key={i} className="tabular-nums">
                              • {line}
                            </li>
                          ))}
                        </ul>
                      </div>

                      {sc.sourceEvidences.length > 0 ? (
                        <div className="border-t border-[#DCE6F2] pt-2.5">
                          <p className="mb-1.5 font-semibold text-[#0E243E]">
                            Minh chứng nguồn ({sc.sourceEvidences.length}):
                          </p>
                          <ul className="space-y-1">
                            {sc.sourceEvidences.map((ev) => (
                              <li key={ev.evidenceId} className="tabular-nums">
                                • <span className="font-medium text-[#0E243E]">{ev.title}</span>{" "}
                                ({ev.contributedValue} {ev.unitLabel}) — {ev.activityTitle},{" "}
                                Q{ev.quarter} ({formatDateVN(ev.activityDate)})
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="border-t border-[#DCE6F2] pt-2 text-[#5B7492]">
                          Chưa có minh chứng đã xác nhận trong kỳ.
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

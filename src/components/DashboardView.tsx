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
  Agreement,
  Commitment,
  EvaluationPeriod,
  Partner,
  PartnerScoreResult,
  Unit,
} from "@/lib/types";
import { PendingReminder } from "@/lib/reminders";
import { AccessBadge, ScoreBadge } from "./StatusBadges";
import { EmptyState } from "./StateFeedback";

interface DashboardViewProps {
  partners: Partner[];
  agreements: Agreement[];
  commitments: Commitment[];
  partnerScores: PartnerScoreResult[];
  pendingReminders: PendingReminder[];
  currentPeriod?: EvaluationPeriod;
  units: Unit[];
  onNavigate: (tab: string) => void;
}

export function DashboardView({
  partners,
  agreements,
  commitments,
  partnerScores,
  pendingReminders,
  currentPeriod,
  units,
  onNavigate,
}: DashboardViewProps) {
  const [expandedScoreId, setExpandedScoreId] = useState<string | null>(null);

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
      validScoresCount: validScores.length,
      avgScore,
      countByClass,
      verifiedCount: commitments.filter((c) => c.verified).length,
      intlPartners: partners.filter((p) => p.scope === "QUOC_TE").length,
      domPartners: partners.filter((p) => p.scope === "TRONG_NUOC").length,
    };
  }, [agreements, commitments, partnerScores, partners]);

  const chartData = useMemo(
    () => [
      { name: "Hiệu quả", sub: "≥ 70", count: metrics.countByClass.HIEU_QUA, color: "#147257" },
      { name: "Cần thúc đẩy", sub: "40–69", count: metrics.countByClass.CAN_THUC_DAY, color: "#C97D1A" },
      { name: "Kém hiệu quả", sub: "< 40", count: metrics.countByClass.KEM_HIEU_QUA, color: "#B84237" },
      { name: "Chưa đủ cơ sở", sub: "Thiếu dữ liệu", count: metrics.countByClass.CHUA_DU_CO_SO, color: "#68829E" },
    ],
    [metrics.countByClass]
  );

  const chainStages = useMemo(
    () => [
      {
        key: "CAM_KET",
        label: "Cam kết",
        count: commitments.filter((c) => c.stage === "CAM_KET").length,
        desc: "Mục tiêu ký kết",
      },
      {
        key: "HOAT_DONG",
        label: "Hoạt động",
        count: commitments.filter((c) => c.stage === "HOAT_DONG").length,
        desc: "Triển khai thực tế",
      },
      {
        key: "KET_QUA",
        label: "Kết quả",
        count: commitments.filter((c) => c.stage === "KET_QUA").length,
        desc: "Đầu ra kiểm chứng",
      },
      {
        key: "TAC_DONG",
        label: "Tác động",
        count: commitments.filter((c) => c.stage === "TAC_DONG").length,
        desc: "Giá trị dài hạn",
      },
    ],
    [commitments]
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

  const partnerMap = useMemo(
    () => new Map(partners.map((p) => [p.id, p])),
    [partners]
  );
  const unitMap = useMemo(
    () => new Map(units.map((u) => [u.id, u.shortName])),
    [units]
  );

  return (
    <div className="animate-soft-reveal space-y-6">
      {/* Dải tổng quan 10 giây dành cho lãnh đạo */}
      <section className="tbu-hero-grid overflow-hidden rounded-3xl p-5 text-white shadow-[0_18px_40px_-24px_rgba(12,51,98,0.45)] sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-blue-100">
              {currentPeriod?.name || "Kỳ đánh giá hiện tại"}
            </span>
            <h2 className="mt-3 text-xl font-bold leading-snug tracking-tight text-white sm:text-2xl">
              Việc cần xử lý ngay hôm nay
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-blue-100/85">
              Quan sát nhanh trong 10 giây: hồ sơ sắp hết hạn, thỏa thuận đang chờ quyết định và các đối tác cần đôn đốc thực hiện cam kết.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:min-w-[490px]">
            <button
              type="button"
              onClick={() => onNavigate("agreements")}
              className="group rounded-2xl border border-white/20 bg-white/95 p-4 text-left text-[#0E243E] transition hover:bg-white"
            >
              <div className="flex items-center justify-between">
                <Clock className="h-4 w-4 text-[#9C5708]" aria-hidden="true" />
                <span className="rounded-full bg-[#FEF5E5] px-2 py-0.5 text-[11px] font-medium text-[#9C5708]">
                  90/60/30
                </span>
              </div>
              <p className="tabular-nums mt-2.5 text-2xl font-bold text-[#0E243E]">
                {pendingReminders.length}
              </p>
              <p className="text-xs text-[#46607C]">Sắp hết hạn</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("agreements")}
              className="group rounded-2xl border border-white/20 bg-white/95 p-4 text-left text-[#0E243E] transition hover:bg-white"
            >
              <div className="flex items-center justify-between">
                <FileCheck2 className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
                <span className="rounded-full bg-[#EBF3FC] px-2 py-0.5 text-[11px] font-medium text-[#16529A]">
                  Quy trình
                </span>
              </div>
              <p className="tabular-nums mt-2.5 text-2xl font-bold text-[#0E243E]">
                {metrics.awaitingApproval + metrics.awaitingReview}
              </p>
              <p className="text-xs text-[#46607C]">Chờ thẩm định / duyệt</p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("scoring")}
              className="group rounded-2xl border border-white/20 bg-white/95 p-4 text-left text-[#0E243E] transition hover:bg-white"
            >
              <div className="flex items-center justify-between">
                <AlertTriangle className="h-4 w-4 text-[#A93328]" aria-hidden="true" />
                <span className="rounded-full bg-[#FDECEB] px-2 py-0.5 text-[11px] font-medium text-[#A93328]">
                  Cần chú ý
                </span>
              </div>
              <p className="tabular-nums mt-2.5 text-2xl font-bold text-[#0E243E]">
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
          <p className="text-xs font-medium text-[#5B7492]">Đối tác hiển thị</p>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-[#0E243E] sm:text-3xl">
            {partners.length}
          </p>
          <p className="mt-1 text-xs text-[#5B7492]">
            {metrics.intlPartners} quốc tế, {metrics.domPartners} trong nước
          </p>
        </div>

        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Thỏa thuận hiệu lực</p>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-[#0E243E] sm:text-3xl">
            {metrics.activeAgreements}
          </p>
          <p className="mt-1 text-xs text-[#5B7492]">
            Trên tổng {agreements.length} hồ sơ có quyền xem
          </p>
        </div>

        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Điểm TB kỳ hiện tại</p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <p className="tabular-nums text-2xl font-bold tracking-tight text-[#16529A] sm:text-3xl">
              {metrics.avgScore !== null ? metrics.avgScore.toFixed(1) : "—"}
            </p>
            <span className="text-xs text-[#5B7492]">/ 100</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E6EFF9]">
            <div
              className="h-full rounded-full bg-[#16529A] transition-all duration-500"
              style={{ width: `${metrics.avgScore !== null ? Math.min(100, metrics.avgScore) : 0}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#DAE5F2] bg-white p-4 sm:p-5">
          <p className="text-xs font-medium text-[#5B7492]">Cam kết đã xác nhận</p>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-[#147257] sm:text-3xl">
            {metrics.verifiedCount}/{commitments.length}
          </p>
          <p className="mt-1 text-xs text-[#5B7492]">Minh chứng đã kiểm duyệt</p>
        </div>
      </section>

      {/* Chuỗi đo lường hiệu quả cốt lõi */}
      <section className="rounded-2xl border border-[#CFE0F4] bg-[#EBF3FC] p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0E243E]">
              Chuỗi đo lường hiệu quả hợp tác
            </h2>
            <p className="text-xs text-[#3D5673]">
              Từ mục tiêu ký kết đến kết quả kiểm chứng và tác động dài hạn
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("scoring")}
            className="text-xs font-semibold text-[#16529A] hover:underline"
          >
            Xem cam kết chi tiết
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {chainStages.map((stage, idx) => (
            <div key={stage.key} className="flex items-center">
              <div className="w-full rounded-2xl border border-[#D4E3F5] bg-white px-4 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#16529A]">
                    {stage.label}
                  </span>
                  <span className="tabular-nums rounded-lg bg-[#EBF3FC] px-2 py-0.5 text-xs font-semibold text-[#0E243E]">
                    {stage.count} mục
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#5B7492]">{stage.desc}</p>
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
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0E243E]">
                Phân bổ xếp loại hiệu quả đối tác
              </h2>
              <p className="mt-0.5 text-xs text-[#5B7492]">
                Trọng số kỳ hiện hành: Thực hiện {currentPeriod?.weights.execution ?? 40}%, Đầu ra{" "}
                {currentPeriod?.weights.output ?? 25}%, Tác động{" "}
                {currentPeriod?.weights.impact ?? 25}%, Liên tục{" "}
                {currentPeriod?.weights.continuity ?? 10}%
              </p>
            </div>
            <TrendingUp className="h-5 w-5 shrink-0 text-[#3680C9]" aria-hidden="true" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 10, left: -18, bottom: 4 }}
              >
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
                    boxShadow: "0 12px 28px -12px rgba(12,51,98,0.2)",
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
            <h2 className="text-base font-semibold text-[#0E243E]">
              Nhắc hạn 90 / 60 / 30
            </h2>
            <ShieldCheck className="h-4 w-4 text-[#3680C9]" aria-hidden="true" />
          </div>

          <div className="flex-1">
            {pendingReminders.length === 0 ? (
              <div className="rounded-2xl bg-[#F4F8FC] p-4 text-xs leading-relaxed text-[#46607C]">
                Không có thỏa thuận nào sắp hết hạn cần nhắc thêm. Hệ thống tự chống gửi trùng.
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
                      Hạn: {r.expiryDate}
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
            Mở quy trình thỏa thuận
          </button>
        </section>
      </div>

      {/* Bảng theo dõi hiệu quả đối tác (card trên mobile, table trên desktop) */}
      <section className="overflow-hidden rounded-2xl border border-[#DAE5F2] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EEF7] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#0E243E]">
              Bảng theo dõi hiệu quả đối tác
            </h2>
            <p className="text-xs text-[#5B7492]">
              Xếp ưu tiên đối tác cần thúc đẩy lên trước — nhấn xem chi tiết công thức ra điểm
            </p>
          </div>
          <span className="tabular-nums rounded-full bg-[#EBF3FC] px-3 py-1 text-xs font-medium text-[#16529A]">
            {sortedScores.length} đối tác
          </span>
        </div>

        {sortedScores.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Chưa có dữ liệu điểm đánh giá"
              description="Không có đối tác nào nằm trong phạm vi quyền xem của tài khoản này."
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
                  <div className="flex flex-col gap-3 md:grid md:grid-cols-[2.1fr_1.1fr_0.9fr_1.2fr_0.7fr] md:items-center">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#0E243E]">{partner.name}</span>
                        <AccessBadge level={partner.accessLevel} />
                      </div>
                      <p className="mt-0.5 text-xs text-[#5B7492]">{partner.country}</p>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#3D5673] md:block">
                      <span className="text-[#5B7492] md:hidden">Đơn vị</span>
                      <span>{unitMap.get(partner.unitId) || partner.unitId}</span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#3D5673] md:block">
                      <span className="text-[#5B7492] md:hidden">Phạm vi</span>
                      <span>{partner.scope === "QUOC_TE" ? "Quốc tế" : "Trong nước"}</span>
                    </div>

                    <div className="flex items-center justify-between md:block">
                      <span className="text-xs text-[#5B7492] md:hidden">Xếp loại</span>
                      <ScoreBadge classification={sc.classification} score={sc.totalScore} />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setExpandedScoreId(isOpen ? null : sc.id)}
                        aria-expanded={isOpen}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#F1F7FD] px-2.5 py-1.5 text-xs font-medium text-[#16529A] transition hover:bg-[#E4EFFC]"
                      >
                        {isOpen ? "Ẩn lý do" : "Xem lý do"}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isOpen ? (
                    <div className="mt-3 rounded-xl border border-[#D8E5F4] bg-[#F4F8FD] p-3.5 text-xs text-[#2D4766]">
                      <p className="mb-1.5 font-semibold text-[#0E243E]">
                        Chi tiết công thức (trọng số đã lưu:{" "}
                        {sc.weightsSnapshot.execution}/{sc.weightsSnapshot.output}/
                        {sc.weightsSnapshot.impact}/{sc.weightsSnapshot.continuity}):
                      </p>
                      <ul className="space-y-1">
                        {sc.rationale.map((line, i) => (
                          <li key={i} className="tabular-nums">
                            {line}
                          </li>
                        ))}
                      </ul>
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

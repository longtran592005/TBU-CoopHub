"use client";

import { useState } from "react";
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
    CAN_THUC_DAY: partnerScores.filter((s) => s.classification === "CAN_THUC_DAY")
      .length,
    KEM_HIEU_QUA: partnerScores.filter((s) => s.classification === "KEM_HIEU_QUA")
      .length,
    CHUA_DU_CO_SO: partnerScores.filter((s) => s.classification === "CHUA_DU_CO_SO")
      .length,
  };

  const chartData = [
    { name: "Hiệu quả (≥70)", count: countByClass.HIEU_QUA, color: "#1B8A6B" },
    { name: "Cần thúc đẩy (40–69)", count: countByClass.CAN_THUC_DAY, color: "#D48824" },
    { name: "Kém hiệu quả (<40)", count: countByClass.KEM_HIEU_QUA, color: "#C84B3E" },
    { name: "Chưa đủ cơ sở", count: countByClass.CHUA_DU_CO_SO, color: "#6E85A0" },
  ];

  const chainStages = [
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
  ];

  const sortedScores = [...partnerScores].sort((a, b) => {
    if (a.totalScore === null && b.totalScore === null) return 0;
    if (a.totalScore === null) return 1;
    if (b.totalScore === null) return -1;
    return a.totalScore - b.totalScore;
  });

  const getPartner = (id: string) => partners.find((p) => p.id === id);
  const getUnitName = (unitId: string) =>
    units.find((u) => u.id === unitId)?.shortName || unitId;

  return (
    <div className="space-y-6">
      {/* Thanh cảnh báo 10 giây cho lãnh đạo */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5 shadow-[0_1px_2px_rgba(15,39,68,0.03)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#0F2744]">
              Việc cần xử lý ngay hôm nay
            </h2>
            <p className="mt-0.5 text-sm text-[#4D6684]">
              Tổng hợp nhanh các hồ sơ đang chờ quyết định và đối tác cần thúc đẩy trong kỳ{" "}
              <span className="font-medium text-[#1B5AA6]">
                {currentPeriod?.name || "hiện tại"}
              </span>
              .
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onNavigate("agreements")}
              className="flex items-center gap-3 rounded-xl border border-[#F5DFB6] bg-[#FFF8EB] px-3.5 py-2.5 text-left transition hover:bg-[#FEF1D6]"
            >
              <Clock className="h-4 w-4 shrink-0 text-[#B4690E]" aria-hidden="true" />
              <div>
                <p className="tabular-nums text-lg font-semibold leading-tight text-[#8A4F07]">
                  {pendingReminders.length}
                </p>
                <p className="text-xs text-[#9C6520]">Thỏa thuận sắp hết hạn</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("agreements")}
              className="flex items-center gap-3 rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-3.5 py-2.5 text-left transition hover:bg-[#E7F0FC]"
            >
              <FileCheck2 className="h-4 w-4 shrink-0 text-[#1B5AA6]" aria-hidden="true" />
              <div>
                <p className="tabular-nums text-lg font-semibold leading-tight text-[#154A8A]">
                  {awaitingApproval + awaitingReview}
                </p>
                <p className="text-xs text-[#346196]">Chờ thẩm định / duyệt</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigate("scoring")}
              className="flex items-center gap-3 rounded-xl border border-[#F3CCC8] bg-[#FDF1F0] px-3.5 py-2.5 text-left transition hover:bg-[#FCE5E3]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#B2382C]" aria-hidden="true" />
              <div>
                <p className="tabular-nums text-lg font-semibold leading-tight text-[#9B2F24]">
                  {countByClass.KEM_HIEU_QUA + countByClass.CAN_THUC_DAY}
                </p>
                <p className="text-xs text-[#A34237]">Đối tác cần thúc đẩy</p>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* 4 chỉ số cốt lõi */}
      <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5A7290]">Đối tác đang quản lý</p>
          <p className="tabular-nums mt-2 text-3xl font-semibold tracking-tight text-[#0F2744]">
            {partners.length}
          </p>
          <p className="mt-1 text-xs text-[#647C99]">
            {partners.filter((p) => p.scope === "QUOC_TE").length} quốc tế,{" "}
            {partners.filter((p) => p.scope === "TRONG_NUOC").length} trong nước
          </p>
        </div>

        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5A7290]">Thỏa thuận hiệu lực</p>
          <p className="tabular-nums mt-2 text-3xl font-semibold tracking-tight text-[#0F2744]">
            {activeAgreements}
          </p>
          <p className="mt-1 text-xs text-[#647C99]">
            Trong tổng số {agreements.length} thỏa thuận
          </p>
        </div>

        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5A7290]">Điểm hiệu quả trung bình</p>
          <p className="tabular-nums mt-2 text-3xl font-semibold tracking-tight text-[#1B5AA6]">
            {avgScore !== null ? avgScore.toFixed(1) : "—"}
          </p>
          <p className="mt-1 text-xs text-[#647C99]">
            Tính trên {validScores.length} đối tác đủ cơ sở
          </p>
        </div>

        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5A7290]">Cam kết đã xác nhận</p>
          <p className="tabular-nums mt-2 text-3xl font-semibold tracking-tight text-[#157A5E]">
            {commitments.filter((c) => c.verified).length}/{commitments.length}
          </p>
          <p className="mt-1 text-xs text-[#647C99]">Có minh chứng được kiểm duyệt</p>
        </div>
      </section>

      {/* Chuỗi giá trị cốt lõi */}
      <section className="rounded-2xl border border-[#D4E3F4] bg-[#ECF3FB] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#0F2744]">
              Chuỗi đo lường hiệu quả hợp tác
            </h2>
            <p className="text-xs text-[#435B78]">
              Theo dõi từ cam kết ký trên giấy đến tác động thực tế cho nhà trường
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("scoring")}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B5AA6] hover:underline"
          >
            Xem cam kết chi tiết
          </button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {chainStages.map((stage, idx) => (
            <div key={stage.key} className="relative flex items-center">
              <div className="w-full rounded-xl border border-[#D5E4F5] bg-white px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1B5AA6]">
                    {stage.label}
                  </span>
                  <span className="tabular-nums rounded-md bg-[#ECF3FB] px-2 py-0.5 text-xs font-semibold text-[#0F2744]">
                    {stage.count} mục
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#5A7290]">{stage.desc}</p>
              </div>
              {idx < chainStages.length - 1 ? (
                <ArrowRight
                  className="mx-1 hidden h-4 w-4 shrink-0 text-[#7BA4D0] lg:block"
                  aria-hidden="true"
                />
              ) : null}
            </div>
          ))}
        </div>
      </section>

      {/* Biểu đồ phân bổ điểm & Nhắc hạn */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#0F2744]">
                Phân bổ xếp loại hiệu quả đối tác
              </h2>
              <p className="text-xs text-[#5A7290]">
                Trọng số hiện hành: Thực hiện {currentPeriod?.weights.execution ?? 40}% · Đầu ra{" "}
                {currentPeriod?.weights.output ?? 25}% · Tác động{" "}
                {currentPeriod?.weights.impact ?? 25}% · Liên tục{" "}
                {currentPeriod?.weights.continuity ?? 10}%
              </p>
            </div>
            <TrendingUp className="h-5 w-5 text-[#3B82C4]" aria-hidden="true" />
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
              >
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#435B78", fontSize: 12 }}
                  axisLine={{ stroke: "#DCE6F2" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#647C99", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "#F2F7FD" }}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #DCE6F2",
                    boxShadow: "0 10px 24px -10px rgba(15,39,68,0.18)",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" name="Số đối tác" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F2744]">
              Nhắc hạn 90 / 60 / 30 ngày
            </h2>
            <ShieldCheck className="h-4 w-4 text-[#3B82C4]" aria-hidden="true" />
          </div>
          {pendingReminders.length === 0 ? (
            <div className="rounded-xl bg-[#F5F9FE] p-4 text-sm text-[#4D6684]">
              Không có thỏa thuận nào sắp hết hạn cần nhắc thêm. Hệ thống đảm bảo không gửi trùng.
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingReminders.slice(0, 4).map((r) => (
                <div
                  key={`${r.agreementId}-${r.thresholdDays}`}
                  className="rounded-xl border border-[#E5EEF8] bg-[#F9FCFF] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1B5AA6]">
                      {r.agreementCode}
                    </span>
                    <span
                      className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        r.thresholdDays <= 30
                          ? "bg-[#FDECEB] text-[#B2382C]"
                          : r.thresholdDays <= 60
                          ? "bg-[#FEF5E6] text-[#A55E0A]"
                          : "bg-[#ECF3FB] text-[#1B5AA6]"
                      }`}
                    >
                      Còn {r.daysLeft} ngày
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[#334F70]">{r.title}</p>
                  <p className="mt-1 text-[11px] text-[#647C99]">
                    Hạn: {r.expiryDate}
                  </p>
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onNavigate("agreements")}
            className="mt-3 w-full rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] py-2 text-xs font-semibold text-[#1B5AA6] transition hover:bg-[#E4EFFC]"
          >
            Mở quy trình thỏa thuận
          </button>
        </section>
      </div>

      {/* Bảng đối tác xếp theo mức cần chú ý, nhấn xem lý do ra điểm */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7EEF7] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F2744]">
              Bảng theo dõi hiệu quả đối tác
            </h2>
            <p className="text-xs text-[#5A7290]">
              Nhấn vào từng dòng để xem chi tiết vì sao ra điểm số đó
            </p>
          </div>
          <span className="rounded-full bg-[#ECF3FB] px-3 py-1 text-xs font-medium text-[#1B5AA6]">
            {sortedScores.length} đối tác hiển thị theo quyền của bạn
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7EEF7] bg-[#F7FAFE] text-xs font-medium text-[#546E8C]">
                <th className="px-5 py-3">Đối tác</th>
                <th className="px-4 py-3">Đơn vị phụ trách</th>
                <th className="px-4 py-3">Phạm vi</th>
                <th className="px-4 py-3">Điểm & Xếp loại</th>
                <th className="px-5 py-3 text-right">Giải thích điểm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F9]">
              {sortedScores.map((sc) => {
                const partner = getPartner(sc.partnerId);
                if (!partner) return null;
                const isOpen = expandedScoreId === sc.id;
                return (
                  <tr
                    key={sc.id}
                    className="group transition hover:bg-[#F7FAFE]"
                  >
                    <td className="px-5 py-3.5" colSpan={5}>
                      <div className="grid grid-cols-[2fr_1.1fr_0.9fr_1.3fr_0.8fr] items-center gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-[#0F2744]">
                              {partner.name}
                            </span>
                            <AccessBadge level={partner.accessLevel} />
                          </div>
                          <p className="text-xs text-[#647C99]">{partner.country}</p>
                        </div>
                        <span className="text-xs text-[#435B78]">
                          {getUnitName(partner.unitId)}
                        </span>
                        <span className="text-xs text-[#435B78]">
                          {partner.scope === "QUOC_TE" ? "Quốc tế" : "Trong nước"}
                        </span>
                        <div>
                          <ScoreBadge
                            classification={sc.classification}
                            score={sc.totalScore}
                          />
                        </div>
                        <div className="text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedScoreId(isOpen ? null : sc.id)
                            }
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#1B5AA6] transition hover:bg-[#E7F0FC]"
                          >
                            {isOpen ? "Ẩn" : "Chi tiết"}
                            {isOpen ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isOpen ? (
                        <div className="mt-3 rounded-xl border border-[#DCE6F2] bg-[#F5F9FE] p-3.5 text-xs text-[#2D4766]">
                          <p className="mb-1.5 font-semibold text-[#0F2744]">
                            Giải thích công thức tính điểm (trọng số đã lưu:{" "}
                            {sc.weightsSnapshot.execution}/{sc.weightsSnapshot.output}/
                            {sc.weightsSnapshot.impact}/{sc.weightsSnapshot.continuity}):
                          </p>
                          <ul className="space-y-1">
                            {sc.rationale.map((line, i) => (
                              <li key={i} className="tabular-nums">
                                • {line}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

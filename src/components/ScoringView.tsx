"use client";

import { useState } from "react";
import { CheckCircle2, SlidersHorizontal } from "lucide-react";
import {
  COMMITMENT_STAGE_LABELS,
  Commitment,
  EvaluationPeriod,
  Partner,
  PartnerScoreResult,
  ScoreWeights,
  User,
} from "@/lib/types";
import { ScoreBadge } from "./StatusBadges";

interface ScoringViewProps {
  commitments: Commitment[];
  partners: Partner[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  currentUser: User;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function ScoringView({
  commitments,
  partners,
  periods,
  partnerScores,
  currentUser,
  onRefresh,
  onToast,
}: ScoringViewProps) {
  const currentPeriod = periods.find((p) => p.isCurrent) || periods[0];
  const [weights, setWeights] = useState<ScoreWeights>(
    currentPeriod?.weights || {
      execution: 40,
      output: 25,
      impact: 25,
      continuity: 10,
    }
  );
  const [savingWeights, setSavingWeights] = useState(false);

  const weightSum =
    Number(weights.execution) +
    Number(weights.output) +
    Number(weights.impact) +
    Number(weights.continuity);

  const canEditWeights = currentUser.role !== "DON_VI";

  async function saveWeights() {
    if (!currentPeriod) return;
    if (weightSum !== 100) {
      onToast(`Tổng trọng số hiện là ${weightSum}, bắt buộc phải bằng 100.`, "error");
      return;
    }
    setSavingWeights(true);
    try {
      const res = await fetch("/api/scoring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId: currentPeriod.id,
          weights,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể lưu trọng số.", "error");
        return;
      }
      onToast("Đã cập nhật trọng số và tính lại điểm kỳ hiện tại.");
      await onRefresh();
    } finally {
      setSavingWeights(false);
    }
  }

  async function toggleVerify(cm: Commitment) {
    const res = await fetch("/api/commitments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: cm.id,
        expectedRowVersion: cm.rowVersion,
        verified: !cm.verified,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Bạn không có quyền xác nhận minh chứng.", "error");
      if (res.status === 409) await onRefresh();
      return;
    }
    onToast(cm.verified ? "Đã bỏ xác nhận minh chứng." : "Đã xác nhận minh chứng.");
    await onRefresh();
  }

  const getPartnerName = (id: string) =>
    partners.find((p) => p.id === id)?.name || id;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#0F2744]">
          Cam kết & Chấm điểm hiệu quả hợp tác
        </h2>
        <p className="text-sm text-[#5A7290]">
          Ngưỡng phân loại: từ <span className="font-medium text-[#157A5E]">70</span> Hiệu quả ·{" "}
          <span className="font-medium text-[#A55E0A]">40 đến dưới 70</span> Cần thúc đẩy ·{" "}
          <span className="font-medium text-[#B2382C]">dưới 40</span> Kém hiệu quả · thiếu dữ liệu ghi{" "}
          <span className="font-medium text-[#49627E]">Chưa đủ cơ sở</span>.
        </p>
      </div>

      {/* Cấu hình trọng số */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#1B5AA6]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#0F2744]">
              Trọng số kỳ đánh giá: {currentPeriod?.name}
            </h3>
          </div>
          <span
            className={`tabular-nums rounded-full px-3 py-1 text-xs font-semibold ${
              weightSum === 100
                ? "bg-[#E8F6F1] text-[#157A5E]"
                : "bg-[#FDECEB] text-[#B2382C]"
            }`}
          >
            Tổng: {weightSum} / 100
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { key: "execution" as const, label: "Thực hiện (%)" },
            { key: "output" as const, label: "Đầu ra (%)" },
            { key: "impact" as const, label: "Tác động (%)" },
            { key: "continuity" as const, label: "Liên tục (%)" },
          ].map((item) => (
            <label key={item.key} className="block rounded-xl bg-[#F7FAFE] p-3">
              <span className="text-xs font-medium text-[#435B78]">{item.label}</span>
              <input
                type="number"
                min={0}
                max={100}
                disabled={!canEditWeights}
                value={weights[item.key]}
                onChange={(e) =>
                  setWeights((prev) => ({
                    ...prev,
                    [item.key]: Number(e.target.value),
                  }))
                }
                className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5 text-sm font-semibold text-[#0F2744] disabled:bg-[#EDF2F7]"
              />
            </label>
          ))}
        </div>

        {canEditWeights ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#647C99]">
              Trọng số được lưu snapshot cho từng kỳ để thay đổi kỳ sau không làm sai lệch lịch sử.
            </p>
            <button
              type="button"
              onClick={saveWeights}
              disabled={savingWeights || weightSum !== 100}
              className="rounded-xl bg-[#1B5AA6] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#154988] disabled:opacity-50"
            >
              {savingWeights ? "Đang lưu..." : "Lưu trọng số & tính lại điểm"}
            </button>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#647C99]">
            Vai trò Cán bộ đơn vị chỉ được xem trọng số. Liên hệ Phòng KHCN & HTPT, Ban Giám hiệu hoặc Admin để cấu hình.
          </p>
        )}
      </section>

      {/* Bảng minh bạch điểm đối tác */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="border-b border-[#E7EEF7] px-5 py-4">
          <h3 className="text-base font-semibold text-[#0F2744]">
            Chi tiết điểm số & lý do xếp loại
          </h3>
        </div>
        {/* Dạng thẻ trên điện thoại */}
        <div className="divide-y divide-[#EEF3F9] md:hidden">
          {partnerScores.map((sc) => (
            <div key={sc.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-[#0F2744]">
                  {getPartnerName(sc.partnerId)}
                </p>
                <ScoreBadge classification={sc.classification} score={sc.totalScore} />
              </div>
              <div className="grid grid-cols-4 gap-2 rounded-xl bg-[#F7FAFE] p-2.5 text-center text-xs">
                <div>
                  <p className="text-[11px] text-[#647C99]">Thực hiện</p>
                  <p className="tabular-nums font-semibold text-[#0F2744]">
                    {sc.inputs.execution ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#647C99]">Đầu ra</p>
                  <p className="tabular-nums font-semibold text-[#0F2744]">
                    {sc.inputs.output ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#647C99]">Tác động</p>
                  <p className="tabular-nums font-semibold text-[#0F2744]">
                    {sc.inputs.impact ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#647C99]">Liên tục</p>
                  <p className="tabular-nums font-semibold text-[#0F2744]">
                    {sc.inputs.continuity ?? "—"}
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#647C99]">
                {sc.rationale[sc.rationale.length - 1]}
              </p>
            </div>
          ))}
        </div>

        {/* Dạng bảng trên máy tính */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7EEF7] bg-[#F7FAFE] text-xs font-medium text-[#546E8C]">
                <th className="px-5 py-3">Đối tác</th>
                <th className="px-3 py-3 text-center">Thực hiện</th>
                <th className="px-3 py-3 text-center">Đầu ra</th>
                <th className="px-3 py-3 text-center">Tác động</th>
                <th className="px-3 py-3 text-center">Liên tục</th>
                <th className="px-5 py-3">Kết quả & Xếp loại</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F9]">
              {partnerScores.map((sc) => (
                <tr key={sc.id} className="hover:bg-[#F7FAFE]">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-[#0F2744]">
                      {getPartnerName(sc.partnerId)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#647C99]">
                      {sc.rationale[sc.rationale.length - 1]}
                    </p>
                  </td>
                  <td className="tabular-nums px-3 py-3.5 text-center text-[#334F70]">
                    {sc.inputs.execution ?? "—"}
                  </td>
                  <td className="tabular-nums px-3 py-3.5 text-center text-[#334F70]">
                    {sc.inputs.output ?? "—"}
                  </td>
                  <td className="tabular-nums px-3 py-3.5 text-center text-[#334F70]">
                    {sc.inputs.impact ?? "—"}
                  </td>
                  <td className="tabular-nums px-3 py-3.5 text-center text-[#334F70]">
                    {sc.inputs.continuity ?? "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <ScoreBadge
                      classification={sc.classification}
                      score={sc.totalScore}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Danh sách cam kết & xác nhận minh chứng */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0F2744]">
          Cam kết & xác nhận minh chứng theo chuỗi 4 bước
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {commitments.map((cm) => {
            const pct =
              cm.achievedValue !== null && cm.targetValue > 0
                ? Math.min(100, Math.round((cm.achievedValue / cm.targetValue) * 100))
                : null;
            return (
              <div
                key={cm.id}
                className="rounded-xl border border-[#E5EEF8] bg-[#F9FCFF] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-md bg-[#ECF3FB] px-2 py-0.5 text-[11px] font-semibold text-[#1B5AA6]">
                      {COMMITMENT_STAGE_LABELS[cm.stage]}
                    </span>
                    <p className="mt-1.5 text-sm font-semibold text-[#0F2744]">
                      {cm.title}
                    </p>
                    <p className="text-xs text-[#647C99]">
                      {getPartnerName(cm.partnerId)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleVerify(cm)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      cm.verified
                        ? "border-[#C5E8DA] bg-[#E8F6F1] text-[#157A5E]"
                        : "border-[#DCE6F2] bg-white text-[#546E8C] hover:border-[#3B82C4]"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {cm.verified ? "Đã xác nhận" : "Xác nhận"}
                  </button>
                </div>

                <div className="mt-3">
                  <div className="flex justify-between text-xs text-[#435B78]">
                    <span className="tabular-nums">
                      Thực tế:{" "}
                      {cm.achievedValue === null
                        ? "Chưa có dữ liệu"
                        : `${cm.achievedValue} / ${cm.targetValue} ${cm.unitLabel}`}
                    </span>
                    <span className="tabular-nums font-semibold">
                      {pct === null ? "Chưa đủ cơ sở" : `${pct}%`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#DCE6F2]">
                    <div
                      className="h-full rounded-full bg-[#1B5AA6]"
                      style={{ width: `${pct ?? 0}%` }}
                    />
                  </div>
                </div>
                <p className="mt-2.5 text-xs text-[#5A7290]">{cm.evidenceNote}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

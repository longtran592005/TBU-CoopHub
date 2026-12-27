"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import {
  Activity,
  Agreement,
  Commitment,
  EvaluationPeriod,
  Evidence,
  IMPACT_RUBRIC,
  OUTCOME_RUBRIC,
  Partner,
  PartnerScoreResult,
  RubricLevel,
  ScoreWeights,
  User,
} from "@/lib/types";
import { formatDateVN } from "@/lib/format";
import { ScoreBadge } from "./StatusBadges";

interface ScoringViewProps {
  agreements: Agreement[];
  commitments: Commitment[];
  activities: Activity[];
  evidences: Evidence[];
  partners: Partner[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  currentUser: User;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function ScoringView({
  agreements,
  commitments,
  activities,
  evidences,
  partners,
  periods,
  partnerScores,
  currentUser,
  onRefresh,
  onToast,
}: ScoringViewProps) {
  const currentPeriod = periods.find((p) => p.isCurrent) || periods[0];
  const [weights, setWeights] = useState<ScoreWeights>(
    currentPeriod?.weights || { execution: 40, output: 25, impact: 25, continuity: 10 }
  );
  const [savingWeights, setSavingWeights] = useState(false);
  const [locking, setLocking] = useState(false);
  const [expandedPartnerId, setExpandedPartnerId] = useState<string | null>(null);

  // Form chấm Đầu ra / Tác động
  const [gradePartnerId, setGradePartnerId] = useState<string>(partners[0]?.id || "");
  const [gradeDimension, setGradeDimension] = useState<"OUTCOME" | "IMPACT">("OUTCOME");
  const [gradeLevel, setGradeLevel] = useState<RubricLevel>(70);
  const [gradeReason, setGradeReason] = useState("");
  const [selectedEvIds, setSelectedEvIds] = useState<string[]>([]);
  const [grading, setGrading] = useState(false);

  // Form tải minh chứng mới
  const [evActivityId, setEvActivityId] = useState<string>(activities[0]?.id || "");
  const [evTitle, setEvTitle] = useState("");
  const [evFile, setEvFile] = useState<File | null>(null);
  const [evValue, setEvValue] = useState("1");

  const weightSum =
    Number(weights.execution) +
    Number(weights.output) +
    Number(weights.impact) +
    Number(weights.continuity);

  const isLocked = Boolean(currentPeriod?.isLocked);
  const canEditWeights = currentUser.role !== "DON_VI" && !isLocked;
  const canLockPeriod = (currentUser.role === "BGH" || currentUser.role === "ADMIN") && !isLocked;

  const getPartnerName = (id: string) => partners.find((p) => p.id === id)?.name || id;
  const getAgreementCode = (id: string) => agreements.find((a) => a.id === id)?.code || id;

  async function saveWeights() {
    if (!currentPeriod || weightSum !== 100) return;
    setSavingWeights(true);
    try {
      const res = await fetch("/api/scoring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodId: currentPeriod.id, weights }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể lưu trọng số.", "error");
        return;
      }
      onToast("Đã cập nhật trọng số và tính lại điểm.");
      await onRefresh();
    } finally {
      setSavingWeights(false);
    }
  }

  async function handleLockPeriod() {
    if (!currentPeriod) return;
    setLocking(true);
    try {
      const res = await fetch("/api/scoring/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodId: currentPeriod.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể chốt kỳ.", "error");
        return;
      }
      onToast(`Đã chốt kỳ "${currentPeriod.name}" và lưu bản chụp.`);
      await onRefresh();
    } finally {
      setLocking(false);
    }
  }

  async function toggleVerifyEvidence(ev: Evidence) {
    const res = await fetch("/api/evidences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        evidenceId: ev.id,
        expectedRowVersion: ev.rowVersion,
        verified: !ev.verified,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể xác nhận minh chứng.", "error");
      return;
    }
    onToast(ev.verified ? "Đã bỏ xác nhận minh chứng." : "Đã xác nhận và tính lại điểm.");
    await onRefresh();
  }

  async function handleUploadEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!evFile) {
      onToast("Vui lòng chọn tệp PDF hoặc ảnh (tối đa 4 MB).", "error");
      return;
    }
    const formData = new FormData();
    formData.append("activityId", evActivityId || activities[0]?.id || "");
    formData.append("title", evTitle);
    formData.append("contributedValue", evValue);
    formData.append("file", evFile);

    const res = await fetch("/api/evidences", {
      method: "POST",
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể tải minh chứng.", "error");
      return;
    }
    setEvTitle("");
    setEvFile(null);
    onToast("Đã tải minh chứng (chờ người khác xác nhận).");
    await onRefresh();
  }

  async function handleGradeRubric(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPeriod) return;
    setGrading(true);
    try {
      const res = await fetch("/api/scoring/rubric", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId: currentPeriod.id,
          partnerId: gradePartnerId,
          dimension: gradeDimension,
          level: gradeLevel,
          reason: gradeReason,
          evidenceIds: selectedEvIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể lưu điểm đánh giá.", "error");
        return;
      }
      setGradeReason("");
      setSelectedEvIds([]);
      onToast("Đã lưu đánh giá và tự động tính lại điểm.");
      await onRefresh();
    } finally {
      setGrading(false);
    }
  }

  const verifiedEvidencesForGradePartner = evidences.filter(
    (e) => e.partnerId === gradePartnerId && e.verified
  );

  const rubricOptions = gradeDimension === "OUTCOME" ? OUTCOME_RUBRIC : IMPACT_RUBRIC;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-semibold text-[#0F2744]">
            {currentPeriod?.name || "Kỳ đánh giá"}
          </h2>
          <span className="rounded-full bg-[#FEF5E5] px-2.5 py-0.5 text-xs font-medium text-[#9C5708]">
            {currentPeriod?.weightsNote || "Đề xuất, chờ chuyên gia xác nhận"}
          </span>
          {isLocked ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F6F1] px-2.5 py-0.5 text-xs font-semibold text-[#147257]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Đã chốt ({formatDateVN(currentPeriod?.lockedAt)})
            </span>
          ) : (
            <span className="rounded-full bg-[#EBF3FC] px-2.5 py-0.5 text-xs font-medium text-[#16529A]">
              Tạm tính
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/reports/export?format=xlsx&scope=summary"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9DDF4] bg-white px-3 py-2 text-xs font-semibold text-[#16529A] transition hover:bg-[#F2F7FD]"
          >
            Xuất Excel (.xlsx)
          </a>
          <a
            href="/api/reports/export?format=pdf&scope=summary"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9DDF4] bg-white px-3 py-2 text-xs font-semibold text-[#16529A] transition hover:bg-[#F2F7FD]"
          >
            Xuất PDF
          </a>
          {canLockPeriod ? (
            <button
              type="button"
              onClick={handleLockPeriod}
              disabled={locking}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C3362] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#16529A] disabled:opacity-50"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {locking ? "Đang chốt..." : "Chốt kỳ đánh giá"}
            </button>
          ) : null}
        </div>
      </div>

      {/* Trọng số cấu hình */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#0F2744]">Trọng số kỳ (4 quý)</h3>
          </div>
          <span
            className={`tabular-nums rounded-full px-3 py-0.5 text-xs font-semibold ${
              weightSum === 100 ? "bg-[#E8F6F1] text-[#157A5E]" : "bg-[#FDECEB] text-[#B2382C]"
            }`}
          >
            Tổng: {weightSum}/100
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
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
                  setWeights((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                }
                className="tabular-nums mt-1.5 w-full rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5 text-sm font-semibold text-[#0F2744] disabled:bg-[#EDF2F7]"
              />
            </label>
          ))}
        </div>

        {canEditWeights ? (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={saveWeights}
              disabled={savingWeights || weightSum !== 100}
              className="rounded-xl bg-[#16529A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#124380] disabled:opacity-50"
            >
              {savingWeights ? "Đang lưu..." : "Lưu trọng số"}
            </button>
          </div>
        ) : null}
      </section>

      {/* Bảng điểm đối tác (bấm vào xem công thức + minh chứng nguồn) */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="border-b border-[#E7EEF7] px-5 py-4">
          <h3 className="text-base font-semibold text-[#0F2744]">Điểm đánh giá theo đối tác</h3>
        </div>
        <div className="divide-y divide-[#EEF3F9]">
          {partnerScores.map((sc) => {
            const isOpen = expandedPartnerId === sc.partnerId;
            return (
              <div key={sc.id} className="p-4 sm:px-5">
                <div className="flex flex-col gap-3 md:grid md:grid-cols-[2fr_repeat(4,0.6fr)_1.2fr_0.6fr] md:items-center">
                  <div>
                    <p className="font-semibold text-[#0F2744]">
                      {getPartnerName(sc.partnerId)}
                    </p>
                    <p className="tabular-nums text-[11px] text-[#5B7492]">
                      {sc.isProvisional ? "Tạm tính" : "Đã chốt"} · {sc.activeQuarters}/
                      {sc.quartersEvaluated} quý hoạt động
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-center text-xs md:contents">
                    <div>
                      <span className="block text-[10px] text-[#647C99] md:hidden">TH</span>
                      <span className="tabular-nums font-medium">{sc.inputs.execution ?? "—"}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#647C99] md:hidden">ĐR</span>
                      <span className="tabular-nums font-medium">{sc.inputs.output ?? "—"}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#647C99] md:hidden">TĐ</span>
                      <span className="tabular-nums font-medium">{sc.inputs.impact ?? "—"}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-[#647C99] md:hidden">LT</span>
                      <span className="tabular-nums font-medium">{sc.inputs.continuity ?? "—"}</span>
                    </div>
                  </div>

                  <div>
                    <ScoreBadge classification={sc.classification} score={sc.totalScore} />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPartnerId(isOpen ? null : sc.partnerId)
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F1F7FD] px-2.5 py-1.5 text-xs font-medium text-[#16529A]"
                    >
                      {isOpen ? "Ẩn" : "Truy vết"}
                      {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {isOpen ? (
                  <div className="mt-3 space-y-3 rounded-xl border border-[#DCE6F2] bg-[#F5F9FE] p-4 text-xs text-[#2D4766]">
                    <div>
                      <p className="font-semibold text-[#0E243E]">Công thức & chi tiết:</p>
                      <ul className="mt-1 space-y-1">
                        {sc.rationale.map((line, i) => (
                          <li key={i} className="tabular-nums">• {line}</li>
                        ))}
                      </ul>
                    </div>

                    {sc.commitmentBreakdowns.length > 0 ? (
                      <div className="border-t border-[#DCE6F2] pt-2.5">
                        <p className="mb-1 font-semibold text-[#0E243E]">
                          Tỷ lệ từng cam kết (trung bình không cộng khác đơn vị):
                        </p>
                        <ul className="space-y-1">
                          {sc.commitmentBreakdowns.map((b) => (
                            <li key={b.commitmentId} className="tabular-nums">
                              • [{b.agreementCode}] {b.title}: {b.verifiedAchieved}/{b.targetValue}{" "}
                              {b.unitLabel} = <strong>{b.ratio}%</strong>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {sc.sourceEvidences.length > 0 ? (
                      <div className="border-t border-[#DCE6F2] pt-2.5">
                        <p className="mb-1 font-semibold text-[#0E243E]">
                          Minh chứng nguồn ({sc.sourceEvidences.length}):
                        </p>
                        <ul className="space-y-1">
                          {sc.sourceEvidences.map((ev) => (
                            <li key={ev.evidenceId} className="tabular-nums">
                              • <strong>{ev.title}</strong> ({ev.fileName}) — {ev.contributedValue}{" "}
                              {ev.unitLabel} · {formatDateVN(ev.activityDate)} (Q{ev.quarter})
                              {ev.verifiedByName ? ` · Xác nhận: ${ev.verifiedByName}` : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Chấm Đầu ra & Tác động (bắt buộc minh chứng + lý do) */}
      {currentUser.role !== "DON_VI" && !isLocked ? (
        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="text-base font-semibold text-[#0F2744]">
            Chấm Đầu ra & Tác động (thang 0 / 40 / 70 / 100)
          </h3>
          <form onSubmit={handleGradeRubric} className="mt-4 space-y-4 text-sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <select
                value={gradePartnerId}
                onChange={(e) => {
                  setGradePartnerId(e.target.value);
                  setSelectedEvIds([]);
                }}
                className="rounded-xl border border-[#DCE6F2] px-3 py-2"
                aria-label="Chọn đối tác"
              >
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              <select
                value={gradeDimension}
                onChange={(e) => setGradeDimension(e.target.value as "OUTCOME" | "IMPACT")}
                className="rounded-xl border border-[#DCE6F2] px-3 py-2"
                aria-label="Chọn tiêu chí"
              >
                <option value="OUTCOME">Đầu ra (mức hoàn thiện sản phẩm)</option>
                <option value="IMPACT">Tác động (người học / GV / Trường)</option>
              </select>

              <select
                value={gradeLevel}
                onChange={(e) => setGradeLevel(Number(e.target.value) as RubricLevel)}
                className="rounded-xl border border-[#DCE6F2] px-3 py-2"
                aria-label="Chọn mức điểm"
              >
                {rubricOptions.map((opt) => (
                  <option key={opt.level} value={opt.level}>
                    {opt.level} — {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-[#435B78]">
                Chọn minh chứng đã xác nhận (bắt buộc):
              </p>
              {verifiedEvidencesForGradePartner.length === 0 ? (
                <p className="text-xs text-[#9C5708]">
                  Đối tác này chưa có minh chứng xác nhận trong kỳ.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {verifiedEvidencesForGradePartner.map((ev) => {
                    const checked = selectedEvIds.includes(ev.id);
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() =>
                          setSelectedEvIds((prev) =>
                            checked ? prev.filter((id) => id !== ev.id) : [...prev, ev.id]
                          )
                        }
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          checked
                            ? "border-[#16529A] bg-[#16529A] text-white"
                            : "border-[#DCE6F2] bg-[#F8FBFF] text-[#3D5673]"
                        }`}
                      >
                        {ev.title}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <textarea
              rows={2}
              required
              value={gradeReason}
              onChange={(e) => setGradeReason(e.target.value)}
              placeholder="Lý do chấm (bắt buộc)..."
              className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2 text-sm"
            />

            <button
              type="submit"
              disabled={grading || selectedEvIds.length === 0}
              className="rounded-xl bg-[#16529A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#124380] disabled:opacity-50"
            >
              {grading ? "Đang lưu..." : "Lưu đánh giá"}
            </button>
          </form>
        </section>
      ) : null}

      {/* Chuỗi Cam kết -> Hoạt động -> Minh chứng */}
      <section className="space-y-4 rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0F2744]">
          Minh chứng gắn theo Hoạt động & Cam kết
        </h3>

        {!isLocked && activities.length > 0 ? (
          <form onSubmit={handleUploadEvidence} className="grid grid-cols-1 gap-2.5 rounded-xl bg-[#F7FAFE] p-3.5 text-xs md:grid-cols-[1.4fr_1.4fr_1fr_0.6fr_auto]">
            <select
              value={evActivityId}
              onChange={(e) => setEvActivityId(e.target.value)}
              className="rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-2"
              aria-label="Chọn hoạt động"
            >
              {activities.map((a) => (
                <option key={a.id} value={a.id}>
                  [{getAgreementCode(a.agreementId)}] Q{a.quarter}: {a.title}
                </option>
              ))}
            </select>
            <input
              required
              value={evTitle}
              onChange={(e) => setEvTitle(e.target.value)}
              placeholder="Tên minh chứng"
              className="rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-2"
            />
            <input
              type="file"
              required
              accept="application/pdf,image/png,image/jpeg,image/webp"
              onChange={(e) => setEvFile(e.target.files?.[0] || null)}
              className="rounded-lg border border-[#DCE6F2] bg-white px-2 py-1.5 text-[11px]"
            />
            <input
              type="number"
              min={0}
              value={evValue}
              onChange={(e) => setEvValue(e.target.value)}
              placeholder="Giá trị đạt"
              className="tabular-nums rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-2"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#16529A] px-3 py-2 font-semibold text-white hover:bg-[#124380]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm
            </button>
          </form>
        ) : null}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {evidences.map((ev) => {
            const act = activities.find((a) => a.id === ev.activityId);
            const cm = commitments.find((c) => c.id === ev.commitmentId);
            const isUploader = ev.uploadedByUserId === currentUser.id;
            const canToggle = !isLocked && currentUser.role !== "DON_VI" && !isUploader;

            return (
              <div
                key={ev.id}
                className="rounded-xl border border-[#E5EEF8] bg-[#F9FCFF] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#0F2744]">{ev.title}</p>
                    <p className="mt-0.5 text-xs text-[#5B7492]">
                      {cm?.title || ev.commitmentId} ·{" "}
                      {act ? `Q${act.quarter} (${formatDateVN(act.activityDate)})` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canToggle}
                    onClick={() => toggleVerifyEvidence(ev)}
                    title={
                      isUploader
                        ? "Người tải không được tự xác nhận"
                        : isLocked
                        ? "Kỳ đã chốt"
                        : undefined
                    }
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      ev.verified
                        ? "border-[#C5E8DA] bg-[#E8F6F1] text-[#157A5E]"
                        : "border-[#DCE6F2] bg-white text-[#546E8C] hover:border-[#3B82C4]"
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {ev.verified ? "Đã xác nhận" : "Xác nhận"}
                  </button>
                </div>
                <p className="tabular-nums mt-2 text-xs text-[#435B78]">
                  Đóng góp: <strong>{ev.contributedValue}</strong> {cm?.unitLabel || ""} · Tệp:{" "}
                  {ev.fileName}
                </p>
                <p className="mt-1 text-[11px] text-[#647C99]">
                  Tải lên: {ev.uploadedByName} ({formatDateVN(ev.uploadedAt)})
                  {ev.verifiedByName ? ` · Xác nhận: ${ev.verifiedByName}` : ""}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

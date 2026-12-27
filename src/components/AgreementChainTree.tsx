"use client";

import { useState } from "react";
import { CheckCircle2, Download, Plus, Upload } from "lucide-react";
import {
  Activity,
  Agreement,
  Commitment,
  Evidence,
  PartnerScoreResult,
  User,
} from "@/lib/types";
import { formatDateVN } from "@/lib/format";
import { canEditUnitRecord } from "@/lib/rbac";
import { ScoreBadge } from "./StatusBadges";

interface AgreementChainTreeProps {
  agreement: Agreement;
  commitments: Commitment[];
  activities: Activity[];
  evidences: Evidence[];
  partnerScore?: PartnerScoreResult;
  currentUser: User;
  isPeriodLocked: boolean;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function AgreementChainTree({
  agreement,
  commitments,
  activities,
  evidences,
  partnerScore,
  currentUser,
  isPeriodLocked,
  onRefresh,
  onToast,
}: AgreementChainTreeProps) {
  const canEdit = canEditUnitRecord(currentUser, agreement) && !isPeriodLocked;

  // Thêm cam kết
  const [showAddCm, setShowAddCm] = useState(false);
  const [cmTitle, setCmTitle] = useState("");
  const [cmTarget, setCmTarget] = useState("10");
  const [cmUnit, setCmUnit] = useState("sinh viên");

  // Thêm hoạt động
  const [activeCmId, setActiveCmId] = useState<string | null>(null);
  const [actTitle, setActTitle] = useState("");
  const [actDate, setActDate] = useState("2026-06-15");

  // Tải minh chứng thật (PDF / ảnh <= 5MB)
  const [activeActId, setActiveActId] = useState<string | null>(null);
  const [evTitle, setEvTitle] = useState("");
  const [evValue, setEvValue] = useState("1");
  const [evFile, setEvFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const agCommitments = commitments.filter((c) => c.agreementId === agreement.id);

  async function handleCreateCommitment(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/commitments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agreementId: agreement.id,
        title: cmTitle,
        targetValue: Number(cmTarget),
        unitLabel: cmUnit,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể thêm cam kết.", "error");
      return;
    }
    setCmTitle("");
    setShowAddCm(false);
    onToast("Đã thêm cam kết.");
    await onRefresh();
  }

  async function handleCreateActivity(e: React.FormEvent, commitmentId: string) {
    e.preventDefault();
    const res = await fetch("/api/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commitmentId,
        title: actTitle,
        activityDate: actDate,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể thêm hoạt động.", "error");
      return;
    }
    setActTitle("");
    setActiveCmId(null);
    onToast("Đã thêm hoạt động.");
    await onRefresh();
  }

  async function handleUploadEvidence(e: React.FormEvent, activityId: string) {
    e.preventDefault();
    if (!evFile) {
      onToast("Vui lòng chọn tệp PDF hoặc ảnh (tối đa 5 MB).", "error");
      return;
    }
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("activityId", activityId);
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
      setActiveActId(null);
      onToast("Đã tải tệp minh chứng riêng tư (chờ xác nhận).");
      await onRefresh();
    } finally {
      setUploading(false);
    }
  }

  async function handleToggleVerify(ev: Evidence) {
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
    onToast(ev.verified ? "Đã bỏ xác nhận minh chứng." : "Đã xác nhận minh chứng.");
    await onRefresh();
  }

  return (
    <div className="space-y-4 border-t border-[#E8EFF7] pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#0F2744]">
          Cây đánh giá: Cam kết → Hoạt động → Minh chứng → Điểm
        </h4>
        {canEdit ? (
          <button
            type="button"
            onClick={() => setShowAddCm((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-3 py-1.5 text-xs font-semibold text-[#16529A] hover:bg-[#E4EFFC]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Thêm cam kết
          </button>
        ) : null}
      </div>

      {showAddCm ? (
        <form
          onSubmit={handleCreateCommitment}
          className="grid grid-cols-1 gap-2 rounded-xl border border-[#D4E3F4] bg-[#F6FAFF] p-3 text-xs sm:grid-cols-[1.8fr_0.7fr_0.9fr_auto]"
        >
          <input
            required
            value={cmTitle}
            onChange={(e) => setCmTitle(e.target.value)}
            placeholder="Nội dung cam kết"
            className="rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5"
          />
          <input
            required
            type="number"
            min={1}
            value={cmTarget}
            onChange={(e) => setCmTarget(e.target.value)}
            placeholder="Chỉ tiêu"
            className="tabular-nums rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5"
          />
          <input
            required
            value={cmUnit}
            onChange={(e) => setCmUnit(e.target.value)}
            placeholder="Đơn vị tính"
            className="rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#16529A] px-3 py-1.5 font-semibold text-white hover:bg-[#124380]"
          >
            Lưu
          </button>
        </form>
      ) : null}

      {agCommitments.length === 0 ? (
        <p className="rounded-xl bg-[#F7FAFE] p-3 text-xs text-[#647C99]">
          Chưa có cam kết nào cho thỏa thuận này.
        </p>
      ) : (
        <div className="space-y-3">
          {agCommitments.map((cm) => {
            const cmActivities = activities.filter((a) => a.commitmentId === cm.id);
            return (
              <div
                key={cm.id}
                className="rounded-xl border border-[#DCE6F2] bg-[#FAFDFE] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="rounded bg-[#EBF3FC] px-1.5 py-0.5 text-[10px] font-semibold text-[#16529A]">
                      Cam kết
                    </span>
                    <p className="mt-1 text-sm font-semibold text-[#0F2744]">
                      {cm.title}{" "}
                      <span className="tabular-nums font-normal text-[#5B7492]">
                        ({cm.targetValue} {cm.unitLabel})
                      </span>
                    </p>
                  </div>
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => setActiveCmId(activeCmId === cm.id ? null : cm.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#16529A] border border-[#DCE6F2] hover:bg-[#F2F7FD]"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Hoạt động
                    </button>
                  ) : null}
                </div>

                {activeCmId === cm.id ? (
                  <form
                    onSubmit={(e) => handleCreateActivity(e, cm.id)}
                    className="mt-2.5 grid grid-cols-1 gap-2 rounded-lg border border-[#D4E3F4] bg-white p-2.5 text-xs sm:grid-cols-[1.8fr_1fr_auto]"
                  >
                    <input
                      required
                      value={actTitle}
                      onChange={(e) => setActTitle(e.target.value)}
                      placeholder="Tên hoạt động triển khai"
                      className="rounded-lg border border-[#DCE6F2] px-2.5 py-1.5"
                    />
                    <input
                      required
                      type="date"
                      value={actDate}
                      onChange={(e) => setActDate(e.target.value)}
                      className="rounded-lg border border-[#DCE6F2] px-2.5 py-1.5"
                    />
                    <button
                      type="submit"
                      className="rounded-lg bg-[#16529A] px-3 py-1.5 font-semibold text-white"
                    >
                      Lưu HĐ
                    </button>
                  </form>
                ) : null}

                {/* Nhánh Hoạt động */}
                <div className="mt-3 space-y-2.5 border-l-2 border-[#CFE0F4] pl-3.5">
                  {cmActivities.length === 0 ? (
                    <p className="text-xs text-[#748BA6]">Chưa có hoạt động.</p>
                  ) : (
                    cmActivities.map((act) => {
                      const actEvidences = evidences.filter((e) => e.activityId === act.id);
                      return (
                        <div key={act.id} className="rounded-lg bg-white p-2.5 border border-[#E6EEF7]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#0E243E]">
                              Hoạt động: {act.title}{" "}
                              <span className="tabular-nums font-normal text-[#647C99]">
                                • Q{act.quarter} ({formatDateVN(act.activityDate)})
                              </span>
                            </p>
                            {canEdit ? (
                              <button
                                type="button"
                                onClick={() => setActiveActId(activeActId === act.id ? null : act.id)}
                                className="inline-flex items-center gap-1 rounded bg-[#F2F7FD] px-2 py-0.5 text-[11px] font-medium text-[#16529A]"
                              >
                                <Upload className="h-3 w-3" aria-hidden="true" />
                                Minh chứng
                              </button>
                            ) : null}
                          </div>

                          {activeActId === act.id ? (
                            <form
                              onSubmit={(e) => handleUploadEvidence(e, act.id)}
                              className="mt-2 grid grid-cols-1 gap-2 rounded-lg bg-[#F4F8FD] p-2.5 text-xs"
                            >
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.6fr_0.8fr]">
                                <input
                                  required
                                  value={evTitle}
                                  onChange={(e) => setEvTitle(e.target.value)}
                                  placeholder="Tiêu đề minh chứng"
                                  className="rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5"
                                />
                                <input
                                  required
                                  type="number"
                                  min={0}
                                  value={evValue}
                                  onChange={(e) => setEvValue(e.target.value)}
                                  placeholder={`Đóng góp (${cm.unitLabel})`}
                                  className="tabular-nums rounded-lg border border-[#DCE6F2] bg-white px-2.5 py-1.5"
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <input
                                  type="file"
                                  required
                                  accept="application/pdf,image/png,image/jpeg,image/webp"
                                  onChange={(e) => setEvFile(e.target.files?.[0] || null)}
                                  className="text-[11px] text-[#435B78]"
                                />
                                <button
                                  type="submit"
                                  disabled={uploading}
                                  className="rounded-lg bg-[#16529A] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                                >
                                  {uploading ? "Đang tải..." : "Tải lên"}
                                </button>
                              </div>
                            </form>
                          ) : null}

                          {/* Nhánh Minh chứng */}
                          <div className="mt-2 space-y-1.5 border-l-2 border-[#E3EDF9] pl-3">
                            {actEvidences.length === 0 ? (
                              <p className="text-[11px] text-[#7A92AE]">Chưa có minh chứng.</p>
                            ) : (
                              actEvidences.map((ev) => {
                                const isUploader = ev.uploadedByUserId === currentUser.id;
                                const canVerify =
                                  !isPeriodLocked && currentUser.role !== "DON_VI" && !isUploader;
                                return (
                                  <div
                                    key={ev.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#F8FBFF] px-2.5 py-1.5 text-[11px]"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-medium text-[#0E243E]">{ev.title}</span>{" "}
                                      <span className="tabular-nums text-[#5B7492]">
                                        ({ev.contributedValue} {cm.unitLabel})
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <a
                                        href={`/api/evidences/${ev.id}/download`}
                                        className="inline-flex items-center gap-1 rounded border border-[#DCE6F2] bg-white px-2 py-0.5 text-[#16529A] hover:bg-[#EBF3FC]"
                                      >
                                        <Download className="h-3 w-3" aria-hidden="true" />
                                        Tải tệp
                                      </a>
                                      <button
                                        type="button"
                                        disabled={!canVerify}
                                        onClick={() => handleToggleVerify(ev)}
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium disabled:opacity-60 ${
                                          ev.verified
                                            ? "border-[#C5E8DA] bg-[#E8F6F1] text-[#157A5E]"
                                            : "border-[#DCE6F2] bg-white text-[#546E8C]"
                                        }`}
                                      >
                                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                        {ev.verified ? "Đã xác nhận" : "Xác nhận"}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Nút cuối cây: Điểm tổng hợp đối tác */}
      {partnerScore ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CFE0F4] bg-[#EBF3FC] px-4 py-3 text-xs">
          <span className="font-semibold text-[#0E243E]">
            Điểm đối tác hiện tại ({partnerScore.isProvisional ? "Tạm tính" : "Đã chốt"}):
          </span>
          <ScoreBadge
            classification={partnerScore.classification}
            score={partnerScore.totalScore}
          />
        </div>
      ) : null}
    </div>
  );
}

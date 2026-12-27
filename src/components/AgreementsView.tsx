"use client";

import { useEffect, useState } from "react";
import { filterSortPaginate } from "@/lib/list-utils";
import { PaginationBar } from "./ListControls";
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Circle,
  FileText,
  History,
  Lock,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  Activity,
  Agreement,
  AgreementStatus,
  Commitment,
  EvaluationPeriod,
  Evidence,
  Partner,
  PartnerScoreResult,
  ReminderLog,
  Unit,
  User,
} from "@/lib/types";
import { PendingReminder } from "@/lib/reminders";
import { getAvailableTransitions } from "@/lib/workflow";
import { AccessBadge, StatusBadge } from "./StatusBadges";
import { EmptyState } from "./StateFeedback";
import { AgreementChainTree } from "./AgreementChainTree";
import { formatDateVN } from "@/lib/format";

const WORKFLOW_STEPS: Array<{ key: AgreementStatus; label: string }> = [
  { key: "NHAP", label: "Nháp" },
  { key: "DE_XUAT", label: "Đề xuất" },
  { key: "THAM_DINH", label: "Thẩm định" },
  { key: "HIEU_LUC", label: "Hiệu lực" },
];

interface AgreementsViewProps {
  agreements: Agreement[];
  partners: Partner[];
  commitments: Commitment[];
  activities: Activity[];
  evidences: Evidence[];
  partnerScores: PartnerScoreResult[];
  currentPeriod?: EvaluationPeriod;
  units: Unit[];
  currentUser: User;
  pendingReminders: PendingReminder[];
  reminderLogs: ReminderLog[];
  initialSelectedId?: string | null;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function AgreementsView({
  agreements,
  partners,
  commitments,
  activities,
  evidences,
  partnerScores,
  currentPeriod,
  units,
  currentUser,
  pendingReminders,
  reminderLogs,
  initialSelectedId,
  onRefresh,
  onToast,
}: AgreementsViewProps) {
  const [statusFilter, setStatusFilter] = useState<"ALL" | AgreementStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState<string>("ALL");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialSelectedId || agreements[0]?.id || null
  );

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId]);
  const [showCreate, setShowCreate] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [dispatching, setDispatching] = useState(false);

  // Form tạo thỏa thuận mới
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [partnerId, setPartnerId] = useState(partners[0]?.id || "");
  const [expiryDate, setExpiryDate] = useState("2027-06-30");
  const [accessLevel, setAccessLevel] = useState<"CONG_KHAI" | "HAN_CHE">("CONG_KHAI");
  const [summary, setSummary] = useState("");

  const filtered = agreements.filter((a) => {
    if (statusFilter !== "ALL" && a.status !== statusFilter) return false;
    if (unitFilter !== "ALL" && a.unitId !== unitFilter) return false;
    return true;
  });
  const pagedAgreements = filterSortPaginate({
    items: filtered,
    query: searchQuery,
    getSearchText: (a) => `${a.code} ${a.title} ${partners.find((p) => p.id === a.partnerId)?.name || ""}`,
    page,
    pageSize: 6,
  });
  const selected =
    filtered.find((a) => a.id === selectedId) || pagedAgreements.items[0] || filtered[0] || null;

  const getPartnerName = (id: string) =>
    partners.find((p) => p.id === id)?.name || id;
  const getUnitName = (id: string) =>
    units.find((u) => u.id === id)?.shortName || id;

  async function handleTransition(ag: Agreement, targetStatus: AgreementStatus, label: string) {
    const res = await fetch(`/api/agreements/${ag.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetStatus,
        expectedRowVersion: ag.rowVersion,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể chuyển trạng thái.", "error");
      if (res.status === 409) await onRefresh();
      return;
    }
    onToast(`Đã thực hiện: ${label}.`);
    await onRefresh();
  }

  async function handleUploadVersion(ag: Agreement) {
    if (!newFileName.trim()) return;
    const res = await fetch(`/api/agreements/${ag.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedRowVersion: ag.rowVersion,
        newFileName: newFileName.trim(),
        note: "Bổ sung phiên bản tài liệu mới",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể thêm phiên bản.", "error");
      if (res.status === 409) await onRefresh();
      return;
    }
    setNewFileName("");
    onToast("Đã lưu phiên bản tệp mới.");
    await onRefresh();
  }

  async function handleDelete(ag: Agreement) {
    const res = await fetch(`/api/agreements/${ag.id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể xóa thỏa thuận.", "error");
      return;
    }
    onToast(`Đã xóa bản nháp ${ag.code}.`);
    setSelectedId(null);
    await onRefresh();
  }

  async function handleDispatchReminders() {
    setDispatching(true);
    try {
      const res = await fetch("/api/reminders", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể gửi nhắc hạn.", "error");
        return;
      }
      if (data.createdCount === 0) {
        onToast("Tất cả nhắc hạn 90/60/30 đã được gửi trước đó (không gửi trùng).");
      } else {
        onToast(`Đã phát ${data.createdCount} thông báo nhắc hạn mới.`);
      }
      await onRefresh();
    } finally {
      setDispatching(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/agreements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        title,
        partnerId: partnerId || partners[0]?.id,
        expiryDate,
        accessLevel,
        summary,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast(data.error || "Không thể tạo thỏa thuận.", "error");
      return;
    }
    onToast(`Đã tạo bản nháp ${data.agreement.code}.`);
    setShowCreate(false);
    setCode("");
    setTitle("");
    setSummary("");
    setSelectedId(data.agreement.id);
    await onRefresh();
  }

  const transitions = selected
    ? getAvailableTransitions(currentUser, selected)
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">
            Thỏa thuận & Quy trình phê duyệt
          </h2>
          <p className="text-sm text-[#5A7290]">
            Đi qua 3 vai trò: Cán bộ đơn vị đề xuất → Phòng KHCN & HTPT thẩm định → Ban Giám hiệu phê duyệt.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
          {currentUser.role !== "DON_VI" ? (
            <button
              type="button"
              onClick={handleDispatchReminders}
              disabled={dispatching}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-3.5 py-2 text-sm font-medium text-[#1B5AA6] transition hover:bg-[#E4EFFC] disabled:opacity-50"
            >
              <BellRing className="h-4 w-4" aria-hidden="true" />
              Gửi nhắc hạn ({pendingReminders.length})
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#1B5AA6] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#154988]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tạo đề xuất
          </button>
        </div>
      </div>

      {/* Bộ lọc trạng thái, tìm kiếm & đơn vị */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm mã, tiêu đề thỏa thuận hoặc tên đối tác..."
          className="flex-1 rounded-xl border border-[#DCE6F2] bg-white px-3.5 py-2 text-xs text-[#0E243E]"
        />
        <select
          value={unitFilter}
          onChange={(e) => {
            setUnitFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Lọc theo đơn vị"
          className="rounded-xl border border-[#DCE6F2] bg-white px-3 py-2 text-xs text-[#0E243E]"
        >
          <option value="ALL">Tất cả đơn vị</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>{u.shortName}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-2">
        {[
          { key: "ALL", label: "Tất cả" },
          { key: "NHAP", label: "Nháp" },
          { key: "DE_XUAT", label: "Đang đề xuất" },
          { key: "THAM_DINH", label: "Đang thẩm định" },
          { key: "HIEU_LUC", label: "Hiệu lực" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => {
              setStatusFilter(item.key as "ALL" | AgreementStatus);
              setPage(1);
            }}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              statusFilter === item.key
                ? "border-[#1B5AA6] bg-[#1B5AA6] text-white"
                : "border-[#DCE6F2] bg-white text-[#435B78] hover:bg-[#F2F7FD]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Bố cục 2 cột: Danh sách & Chi tiết */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-2.5 lg:col-span-5">
          {pagedAgreements.items.map((ag) => {
            const active = selected?.id === ag.id;
            return (
              <button
                key={ag.id}
                type="button"
                onClick={() => setSelectedId(ag.id)}
                className={`w-full rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-[#1B5AA6] bg-[#F2F7FD]"
                    : "border-[#DCE6F2] bg-white hover:border-[#BFD4EC]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular-nums text-xs font-semibold text-[#1B5AA6]">
                    {ag.code}
                  </span>
                  <StatusBadge status={ag.status} />
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm font-semibold text-[#0F2744]">
                  {ag.title}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A7290]">
                  <span>{getPartnerName(ag.partnerId)}</span>
                  <AccessBadge level={ag.accessLevel} />
                </div>
              </button>
            );
          })}
          {pagedAgreements.total > 0 ? (
            <div className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
              <PaginationBar
                page={pagedAgreements.page}
                totalPages={pagedAgreements.totalPages}
                total={pagedAgreements.total}
                onPageChange={setPage}
              />
            </div>
          ) : (
            <EmptyState
              title="Chưa có thỏa thuận"
              description="Không tìm thấy thỏa thuận nào theo điều kiện lọc."
              actionLabel="Tạo đề xuất mới"
              onAction={() => setShowCreate(true)}
            />
          )}
        </div>

        <div className="lg:col-span-7">
          {selected ? (
            <div className="space-y-5 rounded-2xl border border-[#DCE6F2] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums rounded-lg bg-[#ECF3FB] px-2.5 py-0.5 text-xs font-semibold text-[#1B5AA6]">
                      {selected.code}
                    </span>
                    <StatusBadge status={selected.status} />
                    <AccessBadge level={selected.accessLevel} />
                  </div>
                  <h3 className="mt-2 text-lg font-semibold leading-snug text-[#0F2744]">
                    {selected.title}
                  </h3>
                  <p className="mt-1 text-sm text-[#5A7290]">
                    {getPartnerName(selected.partnerId)} — Phụ trách:{" "}
                    <span className="font-medium text-[#1B5AA6]">
                      {getUnitName(selected.unitId)}
                    </span>
                  </p>
                </div>
                {selected.isSigned ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF2F7] px-3 py-1 text-xs font-medium text-[#49627E]">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Đã ký • Không được xóa
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDelete(selected)}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#F3CCC8] bg-[#FDF1F0] px-3 py-1.5 text-xs font-medium text-[#B2382C] hover:bg-[#FCE5E3]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Xóa bản nháp
                  </button>
                )}
              </div>

              {/* Dòng thời gian thỏa thuận (Timeline) */}
              <div className="rounded-2xl border border-[#DCE6F2] bg-[#F8FBFF] p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[#0E243E]">
                    <CalendarClock className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
                    Dòng thời gian vòng đời thỏa thuận
                  </p>
                  <span className="tabular-nums text-[11px] text-[#5B7492]">
                    Phiên bản dữ liệu: r{selected.rowVersion}
                  </span>
                </div>

                <ol className="relative space-y-3 border-l-2 border-[#CFE0F4] pl-5">
                  {WORKFLOW_STEPS.map((step, i) => {
                    const currentIdx = WORKFLOW_STEPS.findIndex(
                      (s) => s.key === selected.status
                    );
                    const reached =
                      selected.status === "GIA_HAN"
                        ? true
                        : currentIdx >= i && currentIdx !== -1;
                    const isCurrent = selected.status === step.key;
                    const subText =
                      step.key === "NHAP"
                        ? `Khởi tạo hồ sơ (${getUnitName(selected.unitId)})`
                        : step.key === "DE_XUAT"
                        ? "Đơn vị gửi đề xuất lên Phòng KHCN & HTPT"
                        : step.key === "THAM_DINH"
                        ? "Phòng KHCN & HTPT rà soát nội dung và tính pháp lý"
                        : selected.signedDate
                        ? `Đã ký ngày ${formatDateVN(selected.signedDate)}${selected.expiryDate ? ` — hiệu lực đến ${formatDateVN(selected.expiryDate)}` : ""}`
                        : "Ban Giám hiệu phê duyệt đưa vào hiệu lực";

                    return (
                      <li key={step.key} className="relative">
                        <span
                          className={`absolute top-0.5 -left-[27px] flex h-4 w-4 items-center justify-center rounded-full bg-white ${
                            reached ? "text-[#16529A]" : "text-[#A7BDD6]"
                          }`}
                        >
                          {reached ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              reached ? "text-[#0E243E]" : "text-[#6D85A0]"
                            }`}
                          >
                            {step.label}
                          </span>
                          {isCurrent ? (
                            <span className="rounded-full bg-[#16529A] px-2 py-0.5 text-[10px] font-medium text-white">
                              Bước hiện tại
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-[#5B7492]">{subText}</p>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-xl border border-[#E8EFF7] p-3">
                  <p className="text-xs text-[#647C99]">Ngày ký</p>
                  <p className="tabular-nums mt-0.5 font-medium text-[#0F2744]">
                    {selected.signedDate ? formatDateVN(selected.signedDate) : "Chưa ký"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E8EFF7] p-3">
                  <p className="text-xs text-[#647C99]">Ngày hết hạn</p>
                  <p className="tabular-nums mt-0.5 font-medium text-[#0F2744]">
                    {selected.expiryDate ? formatDateVN(selected.expiryDate) : "Chưa xác định"}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E8EFF7] p-3">
                  <p className="text-xs text-[#647C99]">Phiên bản tệp</p>
                  <p className="tabular-nums mt-0.5 font-medium text-[#0F2744]">
                    v{selected.version}
                  </p>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[#334F70]">
                {selected.summary || "Chưa có tóm tắt nội dung."}
              </p>

              {/* Hành động theo đúng vai trò */}
              <div className="rounded-xl border border-[#DCE6F2] bg-[#F9FCFF] p-4">
                <p className="mb-2 text-xs font-semibold text-[#0F2744]">
                  Thao tác cho vai trò hiện tại ({currentUser.roleLabel})
                </p>
                {transitions.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {transitions.map((rule) => (
                      <button
                        key={rule.to}
                        type="button"
                        onClick={() =>
                          handleTransition(selected, rule.to, rule.label)
                        }
                        className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                          rule.to === "TU_CHOI"
                            ? "border border-[#F3CCC8] bg-[#FDF1F0] text-[#B2382C] hover:bg-[#FCE5E3]"
                            : "bg-[#1B5AA6] text-white hover:bg-[#154988]"
                        }`}
                      >
                        {rule.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#647C99]">
                    Vai trò hiện tại không có thao tác chuyển bước tiếp theo. Để kiểm thử vai trò khác, hãy đăng xuất và đăng nhập bằng tài khoản tương ứng.
                  </p>
                )}
              </div>

              {/* Phiên bản tệp đính kèm */}
              <div className="space-y-2.5 border-t border-[#E8EFF7] pt-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#0F2744]">
                  <History className="h-4 w-4 text-[#1B5AA6]" aria-hidden="true" />
                  Lịch sử phiên bản tệp đính kèm
                </div>
                {selected.versions.length > 0 ? (
                  <div className="space-y-2">
                    {selected.versions.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#F7FAFE] px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-[#3B82C4]" aria-hidden="true" />
                          <div>
                            <p className="font-medium text-[#0F2744]">
                              v{v.version} — {v.fileName}
                            </p>
                            <p className="text-[#647C99]">
                              {v.note} ({v.uploadedBy})
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#647C99]">Chưa có tệp đính kèm nào.</p>
                )}
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    placeholder="Tên tệp phiên bản mới (vd: PhuLuc_v3_DEMO.pdf)"
                    className="flex-1 rounded-xl border border-[#DCE6F2] bg-white px-3 py-2 text-xs text-[#0F2744]"
                  />
                  <button
                    type="button"
                    onClick={() => handleUploadVersion(selected)}
                    className="rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-3 py-2 text-xs font-semibold text-[#1B5AA6] hover:bg-[#E4EFFC]"
                  >
                    Thêm phiên bản
                  </button>
                </div>
              </div>

              {/* Cây liên kết Cam kết -> Hoạt động -> Minh chứng -> Điểm */}
              <AgreementChainTree
                agreement={selected}
                commitments={commitments}
                activities={activities}
                evidences={evidences}
                partnerScore={partnerScores.find((s) => s.partnerId === selected.partnerId)}
                currentUser={currentUser}
                isPeriodLocked={Boolean(currentPeriod?.isLocked)}
                onRefresh={onRefresh}
                onToast={onToast}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Lịch sử nhắc hạn đã gửi */}
      {reminderLogs.length > 0 ? (
        <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2744]">
            Nhật ký nhắc hạn đã phát (chống gửi trùng)
          </h3>
          <div className="mt-3 space-y-2">
            {reminderLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F7FAFE] px-3.5 py-2 text-xs text-[#334F70]"
              >
                <span>{log.message}</span>
                <span className="tabular-nums text-[#647C99]">
                  Mốc {log.thresholdDays} ngày
                </span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Modal tạo thỏa thuận */}
      {showCreate ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2744]/35 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Tạo đề xuất thỏa thuận mới"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE6F2] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#0F2744]">
                Tạo đề xuất thỏa thuận mới
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-[#647C99] hover:bg-[#F2F7FD]"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Số hiệu thỏa thuận
                  </label>
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="MOU-2026-12"
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Ngày hết hạn dự kiến
                  </label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#435B78]">
                  Tên thỏa thuận
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ví dụ: Hợp tác thực tập và tuyển dụng sinh viên năm cuối"
                  className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Đối tác
                  </label>
                  <select
                    value={partnerId}
                    onChange={(e) => setPartnerId(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  >
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Mức độ truy cập
                  </label>
                  <select
                    value={accessLevel}
                    onChange={(e) =>
                      setAccessLevel(e.target.value as "CONG_KHAI" | "HAN_CHE")
                    }
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  >
                    <option value="CONG_KHAI">Công khai</option>
                    <option value="HAN_CHE">Hạn chế</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#435B78]">
                  Tóm tắt cam kết chính
                </label>
                <textarea
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-[#DCE6F2] px-4 py-2 text-sm text-[#435B78]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#1B5AA6] px-4 py-2 text-sm font-medium text-white hover:bg-[#154988]"
                >
                  Lưu bản nháp
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

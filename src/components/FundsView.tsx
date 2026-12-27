"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, ShieldCheck, Wallet } from "lucide-react";
import { formatVnd, ScholarshipFund, summarizeFunds } from "@/lib/funds";
import { Agreement, Partner, User } from "@/lib/types";
import { canEditUnitRecord } from "@/lib/rbac";
import { filterSortPaginate } from "@/lib/list-utils";
import { PaginationBar } from "./ListControls";

interface FundsViewProps {
  partners: Partner[];
  agreements: Agreement[];
  currentUser: User;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function FundsView({ partners, agreements, currentUser, onToast }: FundsViewProps) {
  const [funds, setFunds] = useState<ScholarshipFund[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [agreementId, setAgreementId] = useState(agreements[0]?.id || "");
  const [purpose, setPurpose] = useState("");
  const [year, setYear] = useState(2026);
  const [committed, setCommitted] = useState("50000000");
  const [disbursed, setDisbursed] = useState("0");
  const [recipients, setRecipients] = useState("0");
  const [saving, setSaving] = useState(false);

  const partnerMap = useMemo(() => new Map(partners.map((p) => [p.id, p])), [partners]);
  const agreementMap = useMemo(() => new Map(agreements.map((a) => [a.id, a])), [agreements]);

  const loadFunds = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/funds", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setFunds(data.funds || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFunds();
  }, [loadFunds]);

  const editableAgreements = useMemo(
    () => agreements.filter((a) => canEditUnitRecord(currentUser, a)),
    [agreements, currentUser]
  );

  const pagedFunds = useMemo(
    () =>
      filterSortPaginate({
        items: funds,
        query,
        getSearchText: (f) => `${f.purpose} ${f.sourceName} ${partnerMap.get(f.partnerId)?.name || ""}`,
        page,
        pageSize: 6,
      }),
    [funds, page, partnerMap, query]
  );

  const summary = useMemo(() => summarizeFunds(funds), [funds]);

  function startEdit(f: ScholarshipFund) {
    setEditingId(f.id);
    setAgreementId(f.agreementId);
    setPurpose(f.purpose);
    setYear(f.year);
    setCommitted(String(f.committedAmountVnd));
    setDisbursed(String(f.disbursedAmountVnd));
    setRecipients(String(f.recipientCount));
  }

  function resetForm() {
    setEditingId(null);
    setPurpose("");
    setYear(2026);
    setCommitted("50000000");
    setDisbursed("0");
    setRecipients("0");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const ag = agreementMap.get(agreementId) || editableAgreements[0];
    if (!ag) {
      onToast("Vui lòng chọn thỏa thuận hợp lệ.", "error");
      return;
    }
    const partnerName = partnerMap.get(ag.partnerId)?.name || ag.code;
    setSaving(true);
    try {
      const res = await fetch("/api/funds", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          partnerId: ag.partnerId,
          agreementId: ag.id,
          sourceName: partnerName,
          year: Number(year),
          committedAmountVnd: Number(committed),
          disbursedAmountVnd: Number(disbursed),
          recipientCount: Number(recipients),
          purpose: purpose.trim(),
          isDemo: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể lưu quỹ/học bổng.", "error");
        return;
      }
      onToast(editingId ? "Đã cập nhật quỹ/học bổng." : "Đã thêm quỹ/học bổng mới.");
      resetForm();
      await loadFunds();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-soft-reveal space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Tổng nguồn cam kết</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#0E243E]">
            {formatVnd(summary.totalCommittedVnd)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Đã giải ngân</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#147257]">
            {formatVnd(summary.totalDisbursedVnd)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-[#5B7492]">
            Tỷ lệ giải ngân: {summary.disbursementRatePct}%
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Số lượt người nhận</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#16529A]">
            {summary.totalRecipients}
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-[#D4E3F4] bg-[#F2F7FD] p-3.5 text-xs text-[#3D5673]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16529A]" aria-hidden="true" />
        <span>
          Dữ liệu quỹ và học bổng được lưu trên cơ sở dữ liệu theo nguồn, số tiền giải ngân và tổng số người nhận — <strong>không lưu</strong> thông tin cá nhân không cần thiết của sinh viên.
        </span>
      </div>

      {editableAgreements.length > 0 ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-[#DCE6F2] bg-white p-5 text-xs"
        >
          <h3 className="text-sm font-semibold text-[#0E243E]">
            {editingId ? "Cập nhật quỹ / học bổng" : "Thêm quỹ / học bổng mới"}
          </h3>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            <select
              value={agreementId}
              onChange={(e) => setAgreementId(e.target.value)}
              aria-label="Thỏa thuận liên kết"
              className="rounded-lg border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2"
            >
              {editableAgreements.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {partnerMap.get(a.partnerId)?.name || a.title}
                </option>
              ))}
            </select>
            <input
              required
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="Tên / mục đích học bổng"
              className="rounded-lg border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2"
            />
            <input
              required
              type="number"
              min={2020}
              max={2100}
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              placeholder="Năm"
              className="rounded-lg border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2"
            />
            <input
              required
              type="number"
              min={0}
              value={committed}
              onChange={(e) => setCommitted(e.target.value)}
              placeholder="Cam kết (VNĐ)"
              className="rounded-lg border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2"
            />
            <input
              required
              type="number"
              min={0}
              value={disbursed}
              onChange={(e) => setDisbursed(e.target.value)}
              placeholder="Đã giải ngân (VNĐ)"
              className="rounded-lg border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2"
            />
            <input
              required
              type="number"
              min={0}
              value={recipients}
              onChange={(e) => setRecipients(e.target.value)}
              placeholder="Số người nhận"
              className="rounded-lg border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16529A] px-4 py-2 font-semibold text-white hover:bg-[#124380] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {editingId ? "Lưu cập nhật" : "Thêm quỹ"}
            </button>
            {editingId ? (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-[#DCE6F2] px-3.5 py-2 font-medium text-[#435B78]"
              >
                Hủy
              </button>
            ) : null}
          </div>
        </form>
      ) : null}

      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="flex flex-col gap-2.5 border-b border-[#E7EEF7] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0E243E]">
              Danh sách quỹ & học bổng
            </h2>
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm nguồn tài trợ, mục đích..."
            className="rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-1.5 text-xs sm:w-64"
          />
        </div>

        {loading ? (
          <div className="p-5">
            <div className="skeleton-bar h-24 rounded-xl" />
          </div>
        ) : (
          <div className="divide-y divide-[#EEF3F9]">
            {pagedFunds.items.map((f) => {
              const pct =
                f.committedAmountVnd > 0
                  ? Math.min(100, Math.round((f.disbursedAmountVnd / f.committedAmountVnd) * 100))
                  : 0;
              const partnerName = partnerMap.get(f.partnerId)?.name || f.sourceName;
              const ag = agreementMap.get(f.agreementId);
              const canEdit = ag ? canEditUnitRecord(currentUser, ag) : false;
              return (
                <div key={f.id} className="space-y-2.5 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#0E243E]">{f.purpose}</p>
                      <p className="text-xs text-[#5B7492]">
                        Nguồn: {partnerName} · Năm {f.year}
                        {f.isDemo ? " · DEMO" : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums rounded-full bg-[#EBF3FC] px-3 py-1 text-xs font-semibold text-[#16529A]">
                        {f.recipientCount} người nhận
                      </span>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => startEdit(f)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE6F2] px-2.5 py-1 text-xs font-medium text-[#16529A] hover:bg-[#F2F7FD]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Sửa
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#3D5673]">
                    <span className="tabular-nums">
                      Giải ngân: <strong>{formatVnd(f.disbursedAmountVnd)}</strong> /{" "}
                      {formatVnd(f.committedAmountVnd)}
                    </span>
                    <span className="tabular-nums font-semibold">{pct}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#E6EFF9]">
                    <div className="h-full rounded-full bg-[#147257]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <PaginationBar
          page={pagedFunds.page}
          totalPages={pagedFunds.totalPages}
          total={pagedFunds.total}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}

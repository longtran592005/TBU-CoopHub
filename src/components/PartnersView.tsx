"use client";

import { useState } from "react";
import { Building2, Globe2, Plus, Search, X } from "lucide-react";
import {
  Activity,
  Agreement,
  EvaluationPeriod,
  PARTNER_TYPE_LABELS,
  Partner,
  PartnerScope,
  PartnerScoreResult,
  PartnerType,
  PeriodSnapshot,
  Unit,
  User,
} from "@/lib/types";
import { AccessBadge } from "./StatusBadges";
import { EmptyState } from "./StateFeedback";
import { PartnerDetailView } from "./PartnerDetailView";
import { PaginationBar } from "./ListControls";
import { filterSortPaginate } from "@/lib/list-utils";

interface PartnersViewProps {
  partners: Partner[];
  agreements: Agreement[];
  activities: Activity[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  periodSnapshots: PeriodSnapshot[];
  units: Unit[];
  currentUser: User;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function PartnersView({
  partners,
  agreements,
  activities,
  periods,
  partnerScores,
  periodSnapshots,
  units,
  currentUser,
  onRefresh,
  onToast,
}: PartnersViewProps) {
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | PartnerScope>("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | PartnerType>("ALL");
  const [sortBy, setSortBy] = useState<"name-asc" | "name-desc" | "newest">("newest");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [country, setCountry] = useState("Việt Nam");
  const [type, setType] = useState<PartnerType>("DOANH_NGHIEP");
  const [scope, setScope] = useState<PartnerScope>("TRONG_NUOC");
  const [accessLevel, setAccessLevel] = useState<"CONG_KHAI" | "HAN_CHE">("CONG_KHAI");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [notes, setNotes] = useState("");

  const paginated = filterSortPaginate({
    items: partners,
    query,
    getSearchText: (p) => `${p.name} ${p.country} ${p.notes || ""}`,
    predicate: (p) =>
      (scopeFilter === "ALL" || p.scope === scopeFilter) &&
      (typeFilter === "ALL" || p.type === typeFilter),
    compareFn: (a, b) => {
      if (sortBy === "name-asc") return a.name.localeCompare(b.name, "vi");
      if (sortBy === "name-desc") return b.name.localeCompare(a.name, "vi");
      return b.createdAt.localeCompare(a.createdAt);
    },
    page,
    pageSize: 6,
  });
  const filtered = paginated.items;

  const getUnitName = (unitId: string) =>
    units.find((u) => u.id === unitId)?.shortName || unitId;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/partners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          country,
          type,
          scope,
          accessLevel,
          contactName,
          contactEmail,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể thêm đối tác.", "error");
        return;
      }
      onToast(`Đã thêm đối tác "${data.partner.name}".`);
      setShowCreate(false);
      setName("");
      setContactName("");
      setContactEmail("");
      setNotes("");
      await onRefresh();
    } catch {
      onToast("Lỗi kết nối khi lưu đối tác.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  const selectedPartner = selectedPartnerId
    ? partners.find((p) => p.id === selectedPartnerId) || null
    : null;

  if (selectedPartner) {
    return (
      <PartnerDetailView
        partner={selectedPartner}
        units={units}
        agreements={agreements}
        activities={activities}
        periods={periods}
        currentScores={partnerScores}
        periodSnapshots={periodSnapshots}
        onBack={() => setSelectedPartnerId(null)}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">Danh bạ đối tác</h2>
          <p className="text-sm text-[#5A7290]">
            Chỉ hiển thị đối tác công khai và hồ sơ hạn chế thuộc quyền truy cập của{" "}
            <span className="font-medium text-[#1B5AA6]">{currentUser.roleLabel}</span>.
          </p>
        </div>
        {currentUser.role !== "BGH" ? (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1B5AA6] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#154988]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Thêm đối tác
          </button>
        ) : null}
      </div>

      {/* Bộ lọc */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#DCE6F2] bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7A92AE]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên đối tác, quốc gia..."
            className="w-full rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] py-2 pr-3 pl-9 text-sm text-[#0F2744] placeholder:text-[#7A92AE] focus:border-[#3B82C4] focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value as "ALL" | PartnerScope)}
          className="rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2 text-sm text-[#0F2744]"
          aria-label="Lọc theo phạm vi"
        >
          <option value="ALL">Tất cả phạm vi</option>
          <option value="TRONG_NUOC">Trong nước</option>
          <option value="QUOC_TE">Quốc tế</option>
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as "ALL" | PartnerType)}
          className="rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2 text-sm text-[#0F2744]"
          aria-label="Lọc theo loại hình"
        >
          <option value="ALL">Tất cả loại hình</option>
          {Object.entries(PARTNER_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as "name-asc" | "name-desc" | "newest");
            setPage(1);
          }}
          className="rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2 text-sm text-[#0F2744]"
          aria-label="Sắp xếp đối tác"
        >
          <option value="newest">Mới nhất</option>
          <option value="name-asc">Tên A → Z</option>
          <option value="name-desc">Tên Z → A</option>
        </select>
      </div>

      {/* Lưới thẻ đối tác */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((p) => (
          <article
            key={p.id}
            className="flex flex-col justify-between rounded-2xl border border-[#DCE6F2] bg-white p-5 transition hover:border-[#BFD4EC]"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECF3FB] text-[#1B5AA6]">
                  {p.scope === "QUOC_TE" ? (
                    <Globe2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <AccessBadge level={p.accessLevel} />
              </div>
              <h3 className="mt-3 text-base font-semibold leading-snug text-[#0F2744]">
                {p.name}
              </h3>
              <p className="mt-1 text-xs text-[#5A7290]">
                {PARTNER_TYPE_LABELS[p.type]} — {p.country}
              </p>
              {p.notes ? (
                <p className="mt-2.5 line-clamp-2 text-sm text-[#435B78]">{p.notes}</p>
              ) : null}
            </div>

            <div className="mt-4 border-t border-[#EEF3F9] pt-3 text-xs text-[#5A7290]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#1B5AA6]">
                  {getUnitName(p.unitId)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPartnerId(p.id)}
                  className="font-semibold text-[#16529A] hover:underline"
                >
                  Chi tiết
                </button>
              </div>
              <p className="mt-0.5 truncate text-[#748BA6]">
                {p.contactName} · {p.contactEmail}
              </p>
            </div>
          </article>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Không tìm thấy đối tác"
          description="Thử xóa bộ lọc hoặc tìm kiếm bằng từ khóa khác."
          actionLabel="Đặt lại bộ lọc"
          onAction={() => {
            setQuery("");
            setScopeFilter("ALL");
            setTypeFilter("ALL");
            setPage(1);
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
          <PaginationBar
            page={paginated.page}
            totalPages={paginated.totalPages}
            total={paginated.total}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Modal thêm đối tác */}
      {showCreate ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2744]/35 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Thêm đối tác mới"
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE6F2] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#0F2744]">Thêm đối tác mới</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-[#647C99] hover:bg-[#F2F7FD]"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#435B78]">
                  Tên đối tác
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ví dụ: Công ty Phần mềm Minh Anh (DEMO)"
                  className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2 focus:border-[#3B82C4] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Quốc gia
                  </label>
                  <input
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2 focus:border-[#3B82C4] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Phạm vi
                  </label>
                  <select
                    value={scope}
                    onChange={(e) => setScope(e.target.value as PartnerScope)}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  >
                    <option value="TRONG_NUOC">Trong nước</option>
                    <option value="QUOC_TE">Quốc tế</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Loại hình
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as PartnerType)}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  >
                    {Object.entries(PARTNER_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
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
                    <option value="CONG_KHAI">Công khai toàn trường</option>
                    <option value="HAN_CHE">Hạn chế (chỉ đơn vị & HTPT/BGH)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Đầu mối liên hệ
                  </label>
                  <input
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#435B78]">
                    Email liên hệ
                  </label>
                  <input
                    required
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="demo@example.com"
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#435B78]">
                  Ghi chú lĩnh vực hợp tác
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-[#DCE6F2] px-4 py-2 text-sm font-medium text-[#435B78] hover:bg-[#F5F9FE]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#1B5AA6] px-4 py-2 text-sm font-medium text-white hover:bg-[#154988] disabled:opacity-50"
                >
                  {submitting ? "Đang lưu..." : "Lưu đối tác"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}

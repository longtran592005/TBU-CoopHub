"use client";

import { ChangeEvent, useState } from "react";
import { Download, RotateCcw, ScrollText, ClipboardList, Upload } from "lucide-react";
import { AuditLog, Unit, User } from "@/lib/types";
import { filterSortPaginate } from "@/lib/list-utils";
import { PaginationBar } from "./ListControls";
import { ConfirmDialog } from "./ConfirmDialog";

interface BackupPreview {
  rawPayload: Record<string, unknown>;
  exportedAt?: string;
  exportedBy?: string;
  counts: Array<{ label: string; count: number }>;
}

interface AuditAndGuideViewProps {
  auditLogs: AuditLog[];
  units: Unit[];
  currentUser: User;
  lastResetAt: string;
  storageMode?: "neon-postgres" | "memory-relational";
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function AuditAndGuideView({
  auditLogs,
  units,
  currentUser,
  lastResetAt,
  storageMode,
  onRefresh,
  onToast,
}: AuditAndGuideViewProps) {
  const [resetting, setResetting] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [backupPreview, setBackupPreview] = useState<BackupPreview | null>(null);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [logQuery, setLogQuery] = useState("");
  const [logPage, setLogPage] = useState(1);

  async function handleSelectBackupFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const data = (parsed.data || {}) as Record<string, unknown>;
      const len = (val: unknown) => (Array.isArray(val) ? val.length : 0);
      if (!Array.isArray(data.partners) && !Array.isArray(parsed.funds) && !Array.isArray(parsed.evidenceFiles)) {
        onToast("Tệp JSON không phải bản sao lưu TBU CoopHub hợp lệ.", "error");
        return;
      }
      setBackupPreview({
        rawPayload: parsed,
        exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : undefined,
        exportedBy: typeof parsed.exportedBy === "string" ? parsed.exportedBy : undefined,
        counts: [
          { label: "Đơn vị", count: len(data.units) },
          { label: "Người dùng", count: len(data.users) },
          { label: "Đối tác", count: len(data.partners) },
          { label: "Thỏa thuận", count: len(data.agreements) },
          { label: "Cam kết", count: len(data.commitments) },
          { label: "Hoạt động", count: len(data.activities) },
          { label: "Minh chứng", count: len(data.evidences) },
          { label: "Quỹ & học bổng", count: len(parsed.funds) },
          { label: "Tệp minh chứng", count: len(parsed.evidenceFiles) },
        ],
      });
    } catch {
      onToast("Không thể đọc tệp sao lưu JSON.", "error");
    }
  }

  async function handleConfirmRestore() {
    if (!backupPreview) return;
    setRestoring(true);
    try {
      const res = await fetch("/api/admin/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(backupPreview.rawPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể khôi phục từ bản sao lưu.", "error");
        return;
      }
      setBackupPreview(null);
      onToast("Đã khôi phục toàn bộ dữ liệu nghiệp vụ (giữ nguyên mật khẩu hiện có).");
      await onRefresh();
    } finally {
      setRestoring(false);
    }
  }

  const pagedLogs = filterSortPaginate({
    items: auditLogs,
    query: logQuery,
    getSearchText: (l) => `${l.summary} ${l.actorName} ${l.action}`,
    page: logPage,
    pageSize: 10,
  });

  async function handleResetDemo() {
    setResetting(true);
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể khôi phục dữ liệu DEMO.", "error");
        return;
      }
      onToast("Đã khôi phục toàn bộ dữ liệu DEMO về trạng thái ban đầu.");
      await onRefresh();
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Khôi phục DEMO & Kịch bản thi */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#0F2744]">
              <ClipboardList className="h-4 w-4 text-[#1B5AA6]" aria-hidden="true" />
              Kịch bản demo 5 phút & Khôi phục dữ liệu DEMO
            </h2>
            <p className="mt-0.5 text-xs text-[#5A7290]">
              Lần khôi phục gần nhất: <span className="tabular-nums">{new Date(lastResetAt).toLocaleString("vi-VN")}</span> • Lưu trữ:{" "}
              <span className="font-medium text-[#1B5AA6]">
                {storageMode === "neon-postgres" ? "Neon Postgres (sin1)" : "Bộ nhớ DEMO"}
              </span>
            </p>
          </div>
          {currentUser.role === "ADMIN" ? (
            <div className="flex flex-wrap gap-2">
              <a
                href="/api/admin/backup"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-3.5 py-2 text-xs font-semibold text-[#16529A] hover:bg-[#F2F7FD]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Sao lưu JSON
              </a>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-3.5 py-2 text-xs font-semibold text-[#16529A] hover:bg-[#F2F7FD]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Khôi phục từ JSON
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleSelectBackupFile}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                disabled={resetting}
                className="inline-flex items-center gap-2 rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-4 py-2 text-xs font-semibold text-[#1B5AA6] transition hover:bg-[#E4EFFC] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {resetting ? "Đang khôi phục..." : "Khôi phục dữ liệu DEMO"}
              </button>
            </div>
          ) : (
            <span className="text-xs text-[#647C99]">
              Đăng nhập bằng tài khoản ADMIN để hiện nút khôi phục dữ liệu DEMO.
            </span>
          )}
        </div>

        {backupPreview ? (
          <div className="mt-4 rounded-xl border border-[#F3DFBC] bg-[#FFFBF2] p-4 text-xs text-[#3D4E63]">
            <p className="font-semibold text-[#0E243E]">
              Xem trước bản sao lưu trước khi khôi phục
            </p>
            <p className="mt-0.5 text-[#6B5430]">
              Xuất lúc: {backupPreview.exportedAt ? new Date(backupPreview.exportedAt).toLocaleString("vi-VN") : "—"} · Người xuất: {backupPreview.exportedBy || "—"} · <strong>Giữ nguyên mật khẩu hiện có</strong>.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
              {backupPreview.counts.map((c) => (
                <div key={c.label} className="rounded-lg border border-[#EEDBB9] bg-white px-2.5 py-1.5">
                  <span className="block text-[10px] text-[#6B5430]">{c.label}</span>
                  <span className="tabular-nums text-sm font-bold text-[#0E243E]">{c.count}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setConfirmRestoreOpen(true)}
                className="rounded-lg bg-[#A93328] px-3.5 py-1.5 font-semibold text-white hover:bg-[#8E2A21] disabled:opacity-50"
              >
                {restoring ? "Đang khôi phục..." : "Xác nhận khôi phục"}
              </button>
              <button
                type="button"
                onClick={() => setBackupPreview(null)}
                className="rounded-lg border border-[#DCE6F2] bg-white px-3 py-1.5 font-medium text-[#435B78]"
              >
                Hủy xem trước
              </button>
            </div>
          </div>
        ) : null}

        <ol className="mt-4 grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
          {[
            "Phút 1 — Bảng điều hành 10 giây: chỉ ra 2 hồ sơ chờ duyệt, thỏa thuận sắp hết hạn và chuỗi Cam kết → Hoạt động → Kết quả → Tác động.",
            "Phút 2 — Phân quyền theo đơn vị: đổi giữa Khoa CNTT và Khoa Kinh tế để chứng minh dữ liệu hạn chế (HAN_CHE) được bảo vệ ở máy chủ.",
            "Phút 3 — Quy trình 3 vai trò: đi trọn luồng Nháp → Đề xuất → Thẩm định → Hiệu lực và thử xóa thỏa thuận đã ký (bị chặn).",
            "Phút 4 — Chấm điểm minh bạch: mở chi tiết đối tác Osaka (80, 60, 50, 100 → 69,5) và thử sửa tổng trọng số khác 100 (bị chặn).",
            "Phút 5 — Trợ lý AI có kiểm soát: trích xuất văn bản mẫu, kiểm tra cảnh báo prompt injection, đối chiếu trước khi lưu và hỏi đáp có trích nguồn.",
          ].map((step, i) => (
            <li
              key={i}
              className="rounded-xl border border-[#E5EEF8] bg-[#F8FBFF] p-3 text-xs leading-relaxed text-[#334F70]"
            >
              {step}
            </li>
          ))}
        </ol>
      </section>

      {/* Cơ cấu đào tạo chính thức của Trường Đại học Thái Bình */}
      <section className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0F2744]">
          Cơ cấu 3 Khoa & 10 Ngành đào tạo (Khóa K12–K15)
        </h3>
        <p className="mt-0.5 text-xs text-[#5A7290]">
          Định danh lớp chuẩn dạng <code className="rounded bg-[#F2F7FD] px-1.5 py-0.5 text-[#1B5AA6]">DH12-CNTT</code>,{" "}
          <code className="rounded bg-[#F2F7FD] px-1.5 py-0.5 text-[#1B5AA6]">DH13-CK</code>,{" "}
          <code className="rounded bg-[#F2F7FD] px-1.5 py-0.5 text-[#1B5AA6]">DH15-LUAT</code> (MSSV khóa K12 đầu 23 → K15 đầu 26). Tên cán bộ trong dữ liệu mẫu được ẩn danh với nhãn <code className="rounded bg-[#F2F7FD] px-1.5 py-0.5">DEMO</code> theo quy tắc bảo mật repo.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {units
            .filter((u) => u.id !== "unit-htpt")
            .map((u) => (
              <div
                key={u.id}
                className="rounded-xl border border-[#E5EEF8] bg-[#F8FBFF] p-4"
              >
                <p className="text-xs font-semibold text-[#1B5AA6]">{u.code}</p>
                <p className="mt-0.5 text-sm font-semibold text-[#0F2744]">{u.name}</p>
                {u.majors && u.majors.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {u.majors.map((m) => (
                      <span
                        key={m.code}
                        title={m.name}
                        className="rounded-full border border-[#D4E3F4] bg-white px-2 py-0.5 text-[11px] font-medium text-[#334F70]"
                      >
                        {m.code} — {m.name}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#647C99]">{u.description}</p>
                )}
              </div>
            ))}
        </div>
      </section>

      {/* Bảng so sánh trước/sau (để trống số liệu chưa đo) */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="border-b border-[#E7EEF7] px-5 py-4">
          <h3 className="text-base font-semibold text-[#0F2744]">
            Bảng so sánh trước / sau (mẫu báo cáo nghiên cứu)
          </h3>
          <p className="text-xs text-[#5A7290]">
            Các chỉ tiêu thực tế chưa đo được để trống theo nguyên tắc trung thực khoa học.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E7EEF7] bg-[#F7FAFE] text-xs font-medium text-[#546E8C]">
                <th className="px-5 py-3">Chỉ tiêu đánh giá</th>
                <th className="px-4 py-3">Trước khi dùng CoopHub</th>
                <th className="px-4 py-3">Sau khi dùng CoopHub</th>
                <th className="px-5 py-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF3F9] text-xs text-[#334F70]">
              <tr>
                <td className="px-5 py-3 font-medium">Thời gian tổng hợp báo cáo hợp tác</td>
                <td className="px-4 py-3 text-[#7A92AE]">Chưa đo</td>
                <td className="px-4 py-3 text-[#7A92AE]">Chưa đo</td>
                <td className="px-5 py-3">Khảo sát tại Phòng KHCN&HTPT</td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium">Điểm trải nghiệm người dùng (SUS)</td>
                <td className="px-4 py-3 text-[#7A92AE]">Chưa đo</td>
                <td className="px-4 py-3 text-[#7A92AE]">Chưa đo</td>
                <td className="px-5 py-3">10 câu hỏi Likert 1–5</td>
              </tr>
              <tr>
                <td className="px-5 py-3 font-medium">Thời gian phản hồi với 50 người dùng đồng thời</td>
                <td className="px-4 py-3 text-[#7A92AE]">Chưa đo</td>
                <td className="px-4 py-3 text-[#7A92AE]">Chưa đo</td>
                <td className="px-5 py-3">Đo tải trên môi trường Vercel / staging</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Nhật ký thay đổi */}
      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="flex flex-col gap-2.5 border-b border-[#E7EEF7] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 text-[#1B5AA6]" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#0F2744]">
              Nhật ký thay đổi (Audit Log)
            </h3>
          </div>
          <input
            type="search"
            value={logQuery}
            onChange={(e) => {
              setLogQuery(e.target.value);
              setLogPage(1);
            }}
            placeholder="Tìm nhật ký..."
            className="rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-1.5 text-xs text-[#0E243E] sm:w-64"
          />
        </div>
        <div className="divide-y divide-[#EEF3F9]">
          {pagedLogs.items.map((log) => (
            <div
              key={log.id}
              className="flex flex-col gap-1 px-5 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-sm text-[#0F2744]">{log.summary}</p>
                <p className="text-xs text-[#647C99]">
                  {log.actorName} • {log.action}
                </p>
              </div>
              <span className="tabular-nums shrink-0 text-xs text-[#748BA6]">
                {new Date(log.createdAt).toLocaleString("vi-VN")}
              </span>
            </div>
          ))}
        </div>
        <PaginationBar
          page={pagedLogs.page}
          totalPages={pagedLogs.totalPages}
          total={pagedLogs.total}
          onPageChange={setLogPage}
        />
      </section>
      <ConfirmDialog
        open={confirmResetOpen}
        tone="danger"
        title="Khôi phục dữ liệu DEMO?"
        description="Toàn bộ thay đổi hiện tại sẽ được đưa về dữ liệu mẫu DEMO ban đầu. Bạn nên tải bản sao lưu JSON trước nếu cần giữ lại."
        confirmLabel="Khôi phục ngay"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          void handleResetDemo();
        }}
      />
      <ConfirmDialog
        open={confirmRestoreOpen}
        tone="danger"
        title="Xác nhận khôi phục từ bản sao lưu?"
        description="Toàn bộ dữ liệu nghiệp vụ hiện tại sẽ được thay thế bằng bản sao lưu này trong một transaction (lỗi sẽ rollback). Mật khẩu hiện có của người dùng được giữ nguyên."
        confirmLabel="Đồng ý khôi phục"
        onCancel={() => setConfirmRestoreOpen(false)}
        onConfirm={() => {
          setConfirmRestoreOpen(false);
          void handleConfirmRestore();
        }}
      />
    </div>
  );
}

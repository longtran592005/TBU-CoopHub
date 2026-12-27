"use client";

import { useState } from "react";
import { RotateCcw, ScrollText, ClipboardList } from "lucide-react";
import { AuditLog, User } from "@/lib/types";

interface AuditAndGuideViewProps {
  auditLogs: AuditLog[];
  currentUser: User;
  lastResetAt: string;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function AuditAndGuideView({
  auditLogs,
  currentUser,
  lastResetAt,
  onRefresh,
  onToast,
}: AuditAndGuideViewProps) {
  const [resetting, setResetting] = useState(false);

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
              Lần khôi phục gần nhất: <span className="tabular-nums">{new Date(lastResetAt).toLocaleString("vi-VN")}</span>
            </p>
          </div>
          {currentUser.role === "ADMIN" ? (
            <button
              type="button"
              onClick={handleResetDemo}
              disabled={resetting}
              className="inline-flex items-center gap-2 rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-4 py-2 text-xs font-semibold text-[#1B5AA6] transition hover:bg-[#E4EFFC] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {resetting ? "Đang khôi phục..." : "Khôi phục dữ liệu DEMO"}
            </button>
          ) : (
            <span className="text-xs text-[#647C99]">
              Chuyển sang vai trò ADMIN để hiện nút khôi phục dữ liệu DEMO.
            </span>
          )}
        </div>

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
        <div className="flex items-center gap-2 border-b border-[#E7EEF7] px-5 py-4">
          <ScrollText className="h-4 w-4 text-[#1B5AA6]" aria-hidden="true" />
          <h3 className="text-base font-semibold text-[#0F2744]">
            Nhật ký thay đổi (Audit Log)
          </h3>
        </div>
        <div className="divide-y divide-[#EEF3F9]">
          {auditLogs.map((log) => (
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
      </section>
    </div>
  );
}

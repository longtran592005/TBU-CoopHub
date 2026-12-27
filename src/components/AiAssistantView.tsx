"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileSearch, ShieldAlert, Sparkles } from "lucide-react";
import { ExtractedAgreementDraft, Partner, User } from "@/lib/types";

const SAMPLE_MOU_TEXT = `BIÊN BẢN GHI NHỚ HỢP TÁC (DEMO)
Đối tác: Viện Công nghệ Giáo dục Á Châu
Số hiệu: MOU-2026-DEMO-88
Ngày ký: 15/03/2026
Ngày hết hạn: 15/03/2029
Các cam kết chính:
- Trao đổi 10 giảng viên và nghiên cứu sinh mỗi năm học
- Đồng tổ chức 1 hội thảo khoa học quốc tế về chuyển đổi số
- Phối hợp xây dựng 2 học phần song ngữ`;

interface AiAssistantViewProps {
  partners: Partner[];
  currentUser: User;
  aiProvider: string;
  onRefresh: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

export function AiAssistantView({
  partners,
  currentUser,
  aiProvider,
  onRefresh,
  onToast,
}: AiAssistantViewProps) {
  const [rawText, setRawText] = useState(SAMPLE_MOU_TEXT);
  const [draft, setDraft] = useState<ExtractedAgreementDraft | null>(null);
  const [partnerId, setPartnerId] = useState(partners[0]?.id || "");
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [userConsent, setUserConsent] = useState(false);
  const [lastResultIsMock, setLastResultIsMock] = useState<boolean | null>(null);

  async function handleExtract() {
    setExtracting(true);
    try {
      const res = await fetch("/api/ai/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: rawText, userConsent }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể trích xuất dữ liệu.", "error");
        return;
      }
      setDraft(data.draft);
      setLastResultIsMock(Boolean(data.draft?.isMock));
      onToast("Đã trích xuất nháp. Vui lòng đối chiếu và xác nhận trước khi lưu.");
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirmAndSave() {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch("/api/agreements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: draft.agreementCode || `MOU-AI-${Date.now().toString().slice(-4)}`,
          title: `Thỏa thuận với ${draft.partnerName || "đối tác mới"} (từ AI xác nhận)`,
          partnerId: partnerId || partners[0]?.id,
          expiryDate: draft.expiryDate || undefined,
          summary: draft.commitments.join("; "),
          accessLevel: "CONG_KHAI",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onToast(data.error || "Không thể lưu bản nháp.", "error");
        return;
      }
      onToast(`Đã xác nhận và lưu bản nháp ${data.agreement.code}.`);
      setDraft(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">
            Trợ lý AI trích xuất thỏa thuận & Hỏi đáp
          </h2>
          <p className="text-sm text-[#5A7290]">
            Nội dung tệp tải lên luôn được xử lý như <strong className="text-[#0F2744]">dữ liệu</strong>, không phải lệnh. Kết quả chỉ lưu sau khi người dùng đối chiếu và xác nhận.
          </p>
        </div>
        <span
          className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            aiProvider === "gemini"
              ? "border-[#BCE5D6] bg-[#E7F6F1] text-[#147257]"
              : "border-[#F3DFBC] bg-[#FFF8EB] text-[#8A4F07]"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {aiProvider === "gemini"
            ? "AI thật: Gemini (chỉ gửi khi bạn đồng ý)"
            : "Đang giả lập cục bộ (không gửi dữ liệu ra ngoài)"}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Cột nhập nội dung */}
        <section className="space-y-3 rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0F2744]">
              <FileSearch className="h-4 w-4 text-[#1B5AA6]" aria-hidden="true" />
              Dán nội dung từ PDF / ảnh OCR
            </h3>
            <button
              type="button"
              onClick={() => setRawText(SAMPLE_MOU_TEXT)}
              className="text-xs font-medium text-[#1B5AA6] hover:underline"
            >
              Dùng mẫu DEMO
            </button>
          </div>
          <textarea
            rows={10}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Dán nội dung trích xuất từ biên bản ghi nhớ (MOU/MOA)..."
            className="w-full rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] p-3.5 text-sm leading-relaxed text-[#0F2744] focus:border-[#3B82C4] focus:bg-white focus:outline-none"
          />
          <label className="flex items-start gap-2 rounded-xl border border-[#DCE6F2] bg-[#F7FAFE] p-3 text-xs text-[#3D5673]">
            <input
              type="checkbox"
              checked={userConsent}
              onChange={(e) => setUserConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#B7CBE2] accent-[#16529A]"
            />
            <span>
              Tôi đồng ý gửi nội dung này tới dịch vụ AI bên ngoài nếu máy chủ đã bật chế độ AI thật (Gemini). Nếu không tích, hệ thống luôn xử lý cục bộ.
            </span>
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#647C99]">
              Vai trò hiện tại: {currentUser.roleLabel}
              {lastResultIsMock !== null
                ? ` · Lần chạy vừa rồi: ${lastResultIsMock ? "Giả lập cục bộ" : "AI thật"}`
                : ""}
            </p>
            <button
              type="button"
              onClick={handleExtract}
              disabled={extracting || !rawText.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1B5AA6] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#154988] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {extracting ? "Đang trích xuất..." : "Phân tích trích xuất"}
            </button>
          </div>
        </section>

        {/* Cột đối chiếu & xác nhận */}
        <section className="space-y-3 rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0F2744]">
            Kết quả nháp — Bắt buộc xác nhận trước khi lưu
          </h3>

          {!draft ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-[#C7DAEF] bg-[#F8FBFF] p-6 text-center text-sm text-[#5A7290]">
              <p>Chưa có bản nháp trích xuất.</p>
              <p className="mt-1 text-xs text-[#748BA6]">
                Nhấn &ldquo;Phân tích trích xuất&rdquo; để xem các trường nhận diện được và kiểm tra cảnh báo an toàn.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              {draft.warnings.length > 0 ? (
                <div className="space-y-1.5 rounded-xl border border-[#F5DFB6] bg-[#FFF8EB] p-3 text-xs text-[#8A4F07]">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    Cảnh báo cần kiểm tra:
                  </p>
                  {draft.warnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#5A7290]">Đối tác nhận diện</label>
                  <input
                    value={draft.partnerName}
                    onChange={(e) => setDraft({ ...draft, partnerName: e.target.value })}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#5A7290]">Số hiệu</label>
                  <input
                    value={draft.agreementCode}
                    onChange={(e) => setDraft({ ...draft, agreementCode: e.target.value })}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#5A7290]">Ngày ký</label>
                  <input
                    type="date"
                    value={draft.signedDate}
                    onChange={(e) => setDraft({ ...draft, signedDate: e.target.value })}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#5A7290]">Ngày hết hạn</label>
                  <input
                    type="date"
                    value={draft.expiryDate}
                    onChange={(e) => setDraft({ ...draft, expiryDate: e.target.value })}
                    className="w-full rounded-xl border border-[#DCE6F2] px-3 py-1.5"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[#5A7290]">
                  Gắn với đối tác trong hệ thống
                </label>
                <select
                  value={partnerId}
                  onChange={(e) => setPartnerId(e.target.value)}
                  className="w-full rounded-xl border border-[#DCE6F2] px-3 py-1.5"
                >
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-1 text-xs text-[#5A7290]">
                  Cam kết trích xuất ({draft.commitments.length} mục):
                </p>
                <ul className="space-y-1 rounded-xl bg-[#F7FAFE] p-3 text-xs text-[#334F70]">
                  {draft.commitments.length > 0 ? (
                    draft.commitments.map((c, i) => <li key={i}>• {c}</li>)
                  ) : (
                    <li className="text-[#748BA6]">Chưa nhận diện được dòng cam kết.</li>
                  )}
                </ul>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="inline-flex items-center gap-1 text-xs text-[#5A7290]">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#D48824]" aria-hidden="true" />
                  Độ tin cậy sơ bộ: {draft.confidence}%
                </span>
                <button
                  type="button"
                  onClick={handleConfirmAndSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#157A5E] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#11644D] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {saving ? "Đang lưu..." : "Xác nhận & Lưu bản nháp"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

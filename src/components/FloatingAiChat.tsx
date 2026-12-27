"use client";

import { useState } from "react";
import { MessageSquareText, Send, Sparkles, X } from "lucide-react";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  citations?: Array<{ title: string; excerpt: string }>;
}

const QUICK_PROMPTS = [
  "Thỏa thuận nào sắp hết hạn?",
  "Đối tác nào cần thúc đẩy hoặc kém hiệu quả?",
  "FPT Software có cam kết gì?",
];

export function FloatingAiChat({ roleLabel }: { roleLabel: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: `Xin chào! Tôi là Trợ lý AI của TBU CoopHub. Câu trả lời chỉ truy xuất trong phạm vi dữ liệu vai trò "${roleLabel}" có quyền xem và luôn trích dẫn nguồn.`,
    },
  ]);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || loading) return;

    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer || data.error || "Không thể xử lý câu hỏi lúc này.",
          citations: data.citations || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Lỗi kết nối máy chủ khi tra cứu. Vui lòng thử lại.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed right-4 bottom-4 z-40">
      {open ? (
        <div
          className="flex h-[460px] w-[340px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white shadow-[0_20px_50px_-18px_rgba(15,39,68,0.28)]"
          role="dialog"
          aria-label="Trợ lý AI TBU CoopHub"
        >
          <div className="flex items-center justify-between bg-[#1B5AA6] px-4 py-3 text-white">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#C6E0FF]" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold leading-tight">Trợ lý AI CoopHub</p>
                <p className="text-[11px] text-blue-100">Hỏi đáp có trích nguồn • DEMO</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-blue-100 transition hover:bg-white/15 hover:text-white"
              aria-label="Đóng khung chat AI"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8FBFF] p-3.5 text-sm">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#1B5AA6] text-white"
                      : "border border-[#DCE6F2] bg-white text-[#0F2744]"
                  }`}
                >
                  <p>{m.text}</p>
                  {m.citations && m.citations.length > 0 ? (
                    <div className="mt-2 space-y-1 border-t border-[#E6EEF8] pt-2">
                      <p className="text-[11px] font-semibold text-[#1B5AA6]">Nguồn trích dẫn:</p>
                      {m.citations.map((c, ci) => (
                        <div
                          key={ci}
                          className="rounded-lg bg-[#F2F7FD] px-2.5 py-1.5 text-[11px] text-[#334F70]"
                        >
                          <p className="font-medium text-[#0F2744]">{c.title}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
            {loading ? (
              <div className="text-xs text-[#647C99]">Đang tìm nguồn phù hợp...</div>
            ) : null}
          </div>

          <div className="border-t border-[#E5EEF8] bg-white px-3 pt-2 pb-1.5">
            <div className="flex gap-1.5 overflow-x-auto pb-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => ask(q)}
                  className="shrink-0 rounded-full border border-[#D4E3F4] bg-[#F2F7FD] px-2.5 py-1 text-[11px] font-medium text-[#1B5AA6] transition hover:bg-[#E4EFFC]"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask(input);
              }}
              className="flex items-center gap-2 pb-1"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Hỏi về đối tác, thỏa thuận..."
                className="flex-1 rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3 py-2 text-sm text-[#0F2744] placeholder:text-[#7A92AE] focus:border-[#3B82C4] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1B5AA6] text-white transition hover:bg-[#154988] disabled:opacity-50"
                aria-label="Gửi câu hỏi"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex items-center gap-1.5 rounded-full bg-[#16529A] px-3.5 py-2.5 text-xs font-semibold text-white shadow-[0_10px_24px_-8px_rgba(22,82,154,0.55)] transition hover:bg-[#124380]"
        >
          <MessageSquareText className="h-4 w-4" aria-hidden="true" />
          <span>Hỏi AI</span>
        </button>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Lock, LogIn } from "lucide-react";

interface LoginViewProps {
  onSuccess: () => Promise<void>;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Đăng nhập thất bại. Vui lòng kiểm tra lại thông tin.");
        return;
      }
      await onSuccess();
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại sau.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F8FC] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#DCE6F2] bg-white p-8 shadow-[0_18px_45px_-25px_rgba(15,39,68,0.22)]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1B5AA6] text-base font-bold text-white shadow-[0_8px_18px_-8px_rgba(27,90,166,0.65)]">
            TB
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight text-[#0F2744]">
              TBU CoopHub
            </h1>
            <p className="text-xs text-[#5A7290]">
              Trường Đại học Thái Bình • Hệ thống Hợp tác
            </p>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-[#435B78]">
          Đăng nhập bằng email và mật khẩu được cấp để truy cập dữ liệu theo đúng vai trò và đơn vị.
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#F3CCC8] bg-[#FDF1F0] px-3.5 py-2.5 text-xs font-medium text-[#9B2F24]"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1.5 block text-xs font-medium text-[#435B78]"
            >
              Email công vụ
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten.demo@tbu.edu.vn"
              className="w-full rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3.5 py-2.5 text-sm text-[#0F2744] placeholder:text-[#849BB5] focus:border-[#1B5AA6] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-medium text-[#435B78]"
            >
              Mật khẩu
            </label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nhập mật khẩu"
              className="w-full rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] px-3.5 py-2.5 text-sm text-[#0F2744] placeholder:text-[#849BB5] focus:border-[#1B5AA6] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B5AA6] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#154988] disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Đang xác thực..." : "Đăng nhập"}
          </button>
        </form>

        <div className="mt-6 flex items-start gap-2 rounded-xl bg-[#F2F7FD] p-3 text-[11px] leading-relaxed text-[#4E6885]">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1B5AA6]" aria-hidden="true" />
          <span>
            Mọi mật khẩu được băm bằng scrypt và phiên đăng nhập ký bằng{" "}
            <code className="rounded bg-white px-1 py-0.5 text-[#1B5AA6]">SESSION_SECRET</code>.
            Tài khoản DEMO lấy mật khẩu từ biến môi trường máy chủ.
          </span>
        </div>
      </div>
    </div>
  );
}

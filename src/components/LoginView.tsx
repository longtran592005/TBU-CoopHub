"use client";

import { useState } from "react";
import { ArrowRight, Eye, EyeOff, Lock, LogIn, ShieldCheck } from "lucide-react";

interface LoginViewProps {
  onSuccess: () => Promise<void>;
}

const VALUE_CHAIN = ["Cam kết", "Hoạt động", "Kết quả", "Tác động"];

const VERIFIED_FACULTIES = [
  {
    name: "Khoa Công nghệ và Kỹ thuật",
    detail: "3 ngành: CNTT, CK, DDT",
  },
  {
    name: "Khoa Kinh tế, Luật và Quan hệ quốc tế",
    detail: "7 ngành: QLKT, QTKD, TCNH, KT, LUAT, CCT, QHQT",
  },
  {
    name: "Khoa Sư phạm và Giáo dục",
    detail: "Đào tạo & hợp tác nghiên cứu giáo dục",
  },
];

export function LoginView({ onSuccess }: LoginViewProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F4F8FC]">
      <div className="grid min-h-screen w-full lg:grid-cols-[1.08fr_0.92fr]">
        {/* Cột bản sắc Trường Đại học Thái Bình (desktop) */}
        <section className="tbu-hero-grid relative hidden flex-col justify-between p-12 text-white lg:flex xl:p-16">
          <div>
            <div className="inline-flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-sm">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-xs font-bold tracking-tight text-[#0C3362]">
                TBU
              </span>
              <span className="text-sm font-medium text-blue-50">
                Trường Đại học Thái Bình
              </span>
            </div>

            <h1 className="mt-10 max-w-xl text-4xl font-bold leading-[1.18] tracking-tight text-white xl:text-[42px]">
              Quản lý và đánh giá hiệu quả hợp tác đại học
            </h1>

            <p className="mt-4 max-w-lg text-base leading-relaxed text-blue-100/90">
              Hệ thống TBU CoopHub theo dõi trọn vòng đời đối tác, thỏa thuận và minh chứng thực hiện cho các khóa đào tạo K12–K15 theo chuỗi đo lường thống nhất.
            </p>

            {/* Chuỗi giá trị cốt lõi */}
            <div className="mt-9 flex flex-wrap items-center gap-2">
              {VALUE_CHAIN.map((step, idx) => (
                <div key={step} className="flex items-center gap-2">
                  <span className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-medium text-white">
                    {step}
                  </span>
                  {idx < VALUE_CHAIN.length - 1 ? (
                    <ArrowRight
                      className="h-4 w-4 text-blue-200/70"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* Cơ cấu 3 Khoa chính thức (dữ liệu đã xác minh từ tài liệu nguồn) */}
          <div className="mt-12 space-y-3">
            <p className="text-xs font-medium text-blue-200">
              Cơ cấu 3 Khoa đào tạo thuộc hệ thống
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {VERIFIED_FACULTIES.map((fac) => (
                <div
                  key={fac.name}
                  className="rounded-2xl border border-white/15 bg-white/[0.08] px-4 py-3 backdrop-blur-sm"
                >
                  <p className="text-sm font-semibold text-white">{fac.name}</p>
                  <p className="mt-0.5 text-xs text-blue-100/80">{fac.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Cột biểu mẫu đăng nhập (responsive 390px -> 1440px+) */}
        <section className="flex min-w-0 flex-col justify-center px-4 py-8 sm:px-8 lg:px-14 xl:px-20">
          <div className="animate-soft-reveal mx-auto w-full max-w-md min-w-0">
            {/* Đầu trang thương hiệu trên điện thoại */}
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0C3362] text-xs font-bold text-white shadow-sm">
                TBU
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold leading-tight text-[#0E243E]">
                  TBU CoopHub
                </p>
                <p className="text-xs text-[#5B7492]">
                  Trường Đại học Thái Bình
                </p>
              </div>
            </div>

            <div className="rounded-3xl border border-[#DAE5F2] bg-white p-6 shadow-[0_20px_50px_-28px_rgba(12,51,98,0.22)] sm:p-8">
              <div className="hidden lg:block">
                <p className="text-xs font-semibold text-[#16529A]">
                  TBU CoopHub
                </p>
              </div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#0E243E]">
                Đăng nhập hệ thống
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5B7492]">
                Sử dụng email công vụ và mật khẩu được cấp để truy cập dữ liệu theo đúng vai trò và đơn vị.
              </p>

              {error ? (
                <div
                  role="alert"
                  className="mt-5 rounded-xl border border-[#F3CCC8] bg-[#FDF1F0] px-3.5 py-2.5 text-xs font-medium leading-relaxed text-[#9B2F24]"
                >
                  {error}
                </div>
              ) : null}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-1.5 block text-xs font-semibold text-[#3D5673]"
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
                    className="w-full rounded-xl border border-[#DAE5F2] bg-[#F8FBFF] px-3.5 py-2.5 text-sm text-[#0E243E] placeholder:text-[#7E96B0] transition focus:border-[#16529A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3680C9]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="mb-1.5 block text-xs font-semibold text-[#3D5673]"
                  >
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Nhập mật khẩu"
                      className="w-full rounded-xl border border-[#DAE5F2] bg-[#F8FBFF] py-2.5 pr-11 pl-3.5 text-sm text-[#0E243E] placeholder:text-[#7E96B0] transition focus:border-[#16529A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3680C9]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#5B7492] transition hover:bg-[#EBF3FC] hover:text-[#16529A]"
                      aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#16529A] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_20px_-10px_rgba(22,82,154,0.55)] transition hover:bg-[#124380] disabled:opacity-60"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  {submitting ? "Đang xác thực..." : "Đăng nhập"}
                </button>
              </form>

              <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#E0ECFA] bg-[#F3F8FE] p-3.5 text-xs leading-relaxed text-[#46607C]">
                <ShieldCheck
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#16529A]"
                  aria-hidden="true"
                />
                <span>
                  Mật khẩu được băm bằng <strong className="font-semibold text-[#0E243E]">scrypt</strong> và kiểm tra quyền truy cập hoàn toàn ở máy chủ. Tài khoản DEMO sử dụng mật khẩu từ biến môi trường.
                </span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-[#5B7492]">
              <span className="inline-flex items-center gap-1">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Phiên ký HMAC-SHA256
              </span>
              <span>Cam kết → Hoạt động → Kết quả → Tác động</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

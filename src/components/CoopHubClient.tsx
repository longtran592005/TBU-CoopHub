"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  Bell,
  Building2,
  FileSignature,
  Globe2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Sparkles,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  Activity,
  Agreement,
  AuditLog,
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
import { DashboardView } from "./DashboardView";
import { PartnersView } from "./PartnersView";
import { AgreementsView } from "./AgreementsView";
import { ScoringView } from "./ScoringView";
import { AiAssistantView } from "./AiAssistantView";
import { AuditAndGuideView } from "./AuditAndGuideView";
import { FloatingAiChat } from "./FloatingAiChat";
import { LoginView } from "./LoginView";
import { DashboardSkeleton, ErrorBanner } from "./StateFeedback";
import { AdminUsersView } from "./AdminUsersView";
import { NetworkMapView } from "./NetworkMapView";
import { FundsView } from "./FundsView";

type TabKey =
  | "dashboard"
  | "partners"
  | "agreements"
  | "scoring"
  | "network"
  | "funds"
  | "ai"
  | "admin"
  | "audit";

interface ApiState {
  currentUser: User;
  units: Unit[];
  partners: Partner[];
  agreements: Agreement[];
  commitments: Commitment[];
  activities: Activity[];
  evidences: Evidence[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  periodSnapshots: import("@/lib/types").PeriodSnapshot[];
  pendingReminders: PendingReminder[];
  reminderLogs: ReminderLog[];
  auditLogs: AuditLog[];
  lastResetAt: string;
  aiProvider: string;
  storageMode?: "neon-postgres" | "memory-relational";
}

const NAV_ITEMS: Array<{
  key: TabKey;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "dashboard", label: "Bảng điều hành", group: "Tổng quan", icon: LayoutDashboard },
  { key: "partners", label: "Đối tác", group: "Hợp tác", icon: Building2 },
  { key: "agreements", label: "Thỏa thuận & Quy trình", group: "Hợp tác", icon: FileSignature },
  { key: "scoring", label: "Cam kết & Chấm điểm", group: "Đánh giá", icon: Award },
  { key: "network", label: "Bản đồ mạng lưới", group: "Đánh giá", icon: Globe2 },
  { key: "funds", label: "Quỹ & Học bổng", group: "Đánh giá", icon: Wallet },
  { key: "ai", label: "Trợ lý AI", group: "Hệ thống", icon: Sparkles },
  { key: "admin", label: "Quản trị tài khoản", group: "Hệ thống", icon: Users },
  { key: "audit", label: "Nhật ký & Hướng dẫn", group: "Hệ thống", icon: ScrollText },
];

export function CoopHubClient() {
  const [data, setData] = useState<ApiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>("dashboard");
  const [selectedAgreementId, setSelectedAgreementId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: "ok" | "error" } | null>(null);

  const showToast = useCallback((message: string, tone: "ok" | "error" = "ok") => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const fetchState = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (res.status === 401) {
      setData(null);
      setUnauthenticated(true);
      setServerError(null);
      return;
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json.error || "Không tải được dữ liệu từ máy chủ.";
      setServerError(msg);
      throw new Error(msg);
    }
    setUnauthenticated(false);
    setServerError(null);
    setData(json as ApiState);
  }, []);

  useEffect(() => {
    fetchState()
      .catch((err) => showToast(err instanceof Error ? err.message : "Không thể kết nối máy chủ.", "error"))
      .finally(() => setLoading(false));
  }, [fetchState, showToast]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setData(null);
    setUnauthenticated(true);
    showToast("Đã đăng xuất.");
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwdError(null);
    const res = await fetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: curPwd, newPassword: newPwd }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPwdError(json.error || "Không thể đổi mật khẩu.");
      return;
    }
    setCurPwd("");
    setNewPwd("");
    setShowChangePassword(false);
    await fetchState();
    showToast("Đã đổi mật khẩu thành công.");
  }

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (unauthenticated) {
    return <LoginView onSuccess={fetchState} />;
  }

  if (serverError || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F8FC] p-4 sm:p-6">
        <div className="w-full max-w-lg">
          <ErrorBanner
            message={serverError || "Không tải được dữ liệu từ máy chủ."}
            onRetry={() => {
              setLoading(true);
              fetchState().finally(() => setLoading(false));
            }}
          />
        </div>
      </div>
    );
  }

  const currentPeriod = data.periods.find((p) => p.isCurrent) || data.periods[0];
  const currentUnit = data.units.find((u) => u.id === data.currentUser.unitId);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[#E7EEF7] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1B5AA6] text-sm font-bold text-white shadow-[0_6px_14px_-6px_rgba(27,90,166,0.6)]">
            TB
          </div>
          <div>
            <p className="text-sm font-bold leading-tight text-[#0F2744]">
              TBU CoopHub
            </p>
            <p className="text-[11px] text-[#5A7290]">Đại học Thái Bình</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1 text-[#647C99] lg:hidden"
          aria-label="Đóng menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Điều hướng chính">
        {NAV_ITEMS.filter((item) => item.key !== "admin" || data.currentUser.role === "ADMIN").map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveTab(item.key);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-[#ECF3FB] text-[#1B5AA6]"
                  : "text-[#435B78] hover:bg-[#F5F9FE] hover:text-[#0F2744]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#E7EEF7] p-4">
        <div className="rounded-xl bg-[#F2F7FD] p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1B5AA6]">
            <span
              className={`h-2 w-2 rounded-full ${
                data?.storageMode === "neon-postgres"
                  ? "bg-[#157A5E]"
                  : "bg-[#D48824]"
              }`}
              aria-hidden="true"
            />
            {data?.storageMode === "neon-postgres"
              ? "Neon Postgres • sin1"
              : "Chế độ bộ nhớ DEMO"}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-[#4E6885]">
            {data?.storageMode === "neon-postgres"
              ? "Dữ liệu DEMO được lưu bền vững trên cơ sở dữ liệu Neon Postgres."
              : "Đang hiển thị dữ liệu giả lập phục vụ kiểm thử phân quyền & đánh giá hợp tác."}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-[#F4F8FC] text-[#0E243E]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[#16529A] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Chuyển tới nội dung chính
      </a>
      {/* Sidebar desktop — cố định luôn hiển thị khi cuộn trang */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden h-screen w-64 shrink-0 border-r border-[#DCE6F2] bg-white lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 max-w-[82vw] border-r border-[#DCE6F2] bg-white shadow-xl">
            {sidebarContent}
          </div>
          <button
            type="button"
            className="flex-1 bg-[#0F2744]/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Đóng nền menu"
          />
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-[#DCE6F2] bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="shrink-0 rounded-lg border border-[#DCE6F2] p-2 text-[#435B78] lg:hidden"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold leading-tight text-[#0F2744] sm:text-lg">
                {NAV_ITEMS.find((i) => i.key === activeTab)?.label}
              </h1>
              <p className="truncate text-xs text-[#647C99]">
                {data.currentUser.role === "BGH"
                  ? "Ban Giám hiệu"
                  : `${currentUnit?.shortName || data.currentUser.unitId} • ${data.currentUser.roleLabel}`}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("agreements")}
              className="relative rounded-xl border border-[#DCE6F2] bg-[#F8FBFF] p-2 text-[#435B78] transition hover:bg-[#ECF3FB] hover:text-[#1B5AA6]"
              aria-label={`Nhắc hạn: ${data.pendingReminders.length} thỏa thuận`}
            >
              <Bell className="h-4 w-4" />
              {data.pendingReminders.length > 0 ? (
                <span className="tabular-nums absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#B2382C] px-1 text-[10px] font-bold text-white">
                  {data.pendingReminders.length}
                </span>
              ) : null}
            </button>

            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-[#0F2744]">
                {data.currentUser.fullName}
              </p>
              <p className="text-[11px] text-[#5A7290]">{data.currentUser.email}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowChangePassword(true)}
              className="rounded-xl border border-[#DCE6F2] bg-white p-2 text-[#435B78] transition hover:bg-[#F2F7FD] hover:text-[#16529A]"
              aria-label="Đổi mật khẩu"
              title="Đổi mật khẩu"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6F2] bg-white px-2.5 py-2 text-xs font-medium text-[#435B78] transition hover:border-[#BFD4EC] hover:bg-[#F2F7FD] hover:text-[#0F2744] sm:px-3 sm:py-1.5"
              aria-label="Đăng xuất"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 pb-28 sm:px-6">
          {activeTab === "dashboard" ? (
            <DashboardView
              partners={data.partners}
              agreements={data.agreements}
              commitments={data.commitments}
              activities={data.activities}
              evidences={data.evidences}
              partnerScores={data.partnerScores}
              periodSnapshots={data.periodSnapshots || []}
              pendingReminders={data.pendingReminders}
              currentPeriod={currentPeriod}
              currentUser={data.currentUser}
              units={data.units}
              onNavigate={(tab, targetId) => {
                if (tab === "agreements" && targetId) {
                  setSelectedAgreementId(targetId);
                }
                setActiveTab(tab as TabKey);
              }}
            />
          ) : null}

          {activeTab === "partners" ? (
            <PartnersView
              partners={data.partners}
              agreements={data.agreements}
              activities={data.activities}
              periods={data.periods}
              partnerScores={data.partnerScores}
              periodSnapshots={data.periodSnapshots || []}
              units={data.units}
              currentUser={data.currentUser}
              onRefresh={fetchState}
              onToast={showToast}
            />
          ) : null}

          {activeTab === "agreements" ? (
            <AgreementsView
              agreements={data.agreements}
              partners={data.partners}
              commitments={data.commitments}
              activities={data.activities}
              evidences={data.evidences}
              partnerScores={data.partnerScores}
              currentPeriod={currentPeriod}
              units={data.units}
              currentUser={data.currentUser}
              pendingReminders={data.pendingReminders}
              reminderLogs={data.reminderLogs}
              initialSelectedId={selectedAgreementId}
              onRefresh={fetchState}
              onToast={showToast}
            />
          ) : null}

          {activeTab === "scoring" ? (
            <ScoringView
              agreements={data.agreements}
              commitments={data.commitments}
              activities={data.activities}
              evidences={data.evidences}
              partners={data.partners}
              periods={data.periods}
              partnerScores={data.partnerScores}
              currentUser={data.currentUser}
              onRefresh={fetchState}
              onToast={showToast}
            />
          ) : null}

          {activeTab === "network" ? (
            <NetworkMapView
              partners={data.partners}
              agreements={data.agreements}
              units={data.units}
            />
          ) : null}

          {activeTab === "funds" ? (
            <FundsView
              partners={data.partners}
              agreements={data.agreements}
              currentUser={data.currentUser}
              onToast={showToast}
            />
          ) : null}

          {activeTab === "ai" ? (
            <AiAssistantView
              partners={data.partners}
              currentUser={data.currentUser}
              aiProvider={data.aiProvider}
              onRefresh={fetchState}
              onToast={showToast}
            />
          ) : null}

          {activeTab === "admin" && data.currentUser.role === "ADMIN" ? (
            <AdminUsersView onToast={showToast} onRefreshParent={fetchState} />
          ) : null}

          {activeTab === "audit" ? (
            <AuditAndGuideView
              auditLogs={data.auditLogs}
              units={data.units}
              currentUser={data.currentUser}
              lastResetAt={data.lastResetAt}
              storageMode={data.storageMode}
              onRefresh={fetchState}
              onToast={showToast}
            />
          ) : null}
        </main>
      </div>

      {/* Bắt buộc đổi mật khẩu lần đầu hoặc khi người dùng mở */}
      {showChangePassword || data.currentUser.mustChangePassword ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2744]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Đổi mật khẩu"
        >
          <form onSubmit={handleChangePassword} className="w-full max-w-md space-y-3 rounded-2xl border border-[#DCE6F2] bg-white p-6 shadow-xl text-sm">
            <h3 className="text-base font-semibold text-[#0F2744]">
              {data.currentUser.mustChangePassword
                ? "Bắt buộc đổi mật khẩu lần đầu"
                : "Đổi mật khẩu tài khoản"}
            </h3>
            {pwdError ? (
              <p className="rounded-lg bg-[#FDF1F0] px-3 py-2 text-xs text-[#9B2F24]">{pwdError}</p>
            ) : null}
            <input
              required
              type="password"
              value={curPwd}
              onChange={(e) => setCurPwd(e.target.value)}
              placeholder="Mật khẩu hiện tại"
              className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
            />
            <input
              required
              type="password"
              minLength={10}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="Mật khẩu mới (tối thiểu 10 ký tự)"
              className="w-full rounded-xl border border-[#DCE6F2] px-3 py-2"
            />
            <div className="flex justify-end gap-2 pt-1">
              {!data.currentUser.mustChangePassword ? (
                <button
                  type="button"
                  onClick={() => setShowChangePassword(false)}
                  className="rounded-xl border border-[#DCE6F2] px-4 py-2 text-xs"
                >
                  Đóng
                </button>
              ) : null}
              <button
                type="submit"
                className="rounded-xl bg-[#16529A] px-4 py-2 text-xs font-semibold text-white"
              >
                Lưu mật khẩu mới
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Floating AI widget */}
      <FloatingAiChat roleLabel={data.currentUser.roleLabel} />

      {/* Toast thông báo */}
      {toast ? (
        <div
          role="status"
          className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border px-4 py-2.5 text-sm font-medium shadow-lg ${
            toast.tone === "error"
              ? "border-[#F3CCC8] bg-[#FDF1F0] text-[#9B2F24]"
              : "border-[#C5E8DA] bg-[#E8F6F1] text-[#157A5E]"
          }`}
        >
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}

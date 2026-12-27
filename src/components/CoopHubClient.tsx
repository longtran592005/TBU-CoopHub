"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award,
  Bell,
  Building2,
  FileSignature,
  LayoutDashboard,
  Menu,
  ScrollText,
  Sparkles,
  X,
} from "lucide-react";
import {
  Agreement,
  AuditLog,
  Commitment,
  EvaluationPeriod,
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

type TabKey =
  | "dashboard"
  | "partners"
  | "agreements"
  | "scoring"
  | "ai"
  | "audit";

interface ApiState {
  currentUser: User;
  demoUsers: User[];
  units: Unit[];
  partners: Partner[];
  agreements: Agreement[];
  commitments: Commitment[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  pendingReminders: PendingReminder[];
  reminderLogs: ReminderLog[];
  auditLogs: AuditLog[];
  lastResetAt: string;
  aiProvider: string;
  storageMode?: "neon-postgres" | "memory-demo";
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
  { key: "ai", label: "Trợ lý AI", group: "Hệ thống", icon: Sparkles },
  { key: "audit", label: "Nhật ký & Hướng dẫn", group: "Hệ thống", icon: ScrollText },
];

export function CoopHubClient() {
  const [data, setData] = useState<ApiState | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "ok" | "error" } | null>(null);

  const showToast = useCallback((message: string, tone: "ok" | "error" = "ok") => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  }, []);

  const fetchState = useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (!res.ok) throw new Error("Không tải được dữ liệu hệ thống.");
    const json = (await res.json()) as ApiState;
    setData(json);
  }, []);

  useEffect(() => {
    fetchState()
      .catch(() => showToast("Không thể kết nối máy chủ.", "error"))
      .finally(() => setLoading(false));
  }, [fetchState, showToast]);

  async function switchDemoUser(userId: string) {
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) {
      showToast("Không thể đổi vai trò DEMO.", "error");
      return;
    }
    const json = await res.json();
    await fetchState();
    showToast(`Đã chuyển sang tài khoản: ${json.currentUser.fullName}`);
  }

  if (loading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F8FC] p-6">
        <div className="rounded-2xl border border-[#DCE6F2] bg-white px-8 py-6 text-center">
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[#DCE6F2] border-t-[#1B5AA6]" />
          <p className="text-sm font-medium text-[#0F2744]">Đang tải TBU CoopHub...</p>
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
        {NAV_ITEMS.map((item) => {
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
    <div className="flex min-h-screen bg-[#F5F8FC] text-[#0F2744]">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-[#DCE6F2] lg:block">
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
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE6F2] bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#DCE6F2] p-2 text-[#435B78] lg:hidden"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-semibold leading-tight text-[#0F2744] sm:text-lg">
                {NAV_ITEMS.find((i) => i.key === activeTab)?.label}
              </h1>
              <p className="text-xs text-[#647C99]">
                {currentUnit?.shortName || data.currentUser.unitId} • {data.currentUser.roleLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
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

            <label className="sr-only" htmlFor="demo-role-select">
              Chuyển tài khoản DEMO
            </label>
            <select
              id="demo-role-select"
              value={data.currentUser.id}
              onChange={(e) => switchDemoUser(e.target.value)}
              className="max-w-[210px] rounded-xl border border-[#C9DDF4] bg-[#F2F7FD] px-3 py-1.5 text-xs font-medium text-[#154A8A] focus:border-[#1B5AA6] focus:outline-none sm:max-w-none sm:text-sm"
            >
              {data.demoUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.roleLabel} — {u.fullName.replace(" (DEMO)", "")}
                </option>
              ))}
            </select>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 pb-24 sm:px-6">
          {activeTab === "dashboard" ? (
            <DashboardView
              partners={data.partners}
              agreements={data.agreements}
              commitments={data.commitments}
              partnerScores={data.partnerScores}
              pendingReminders={data.pendingReminders}
              currentPeriod={currentPeriod}
              units={data.units}
              onNavigate={(tab) => setActiveTab(tab as TabKey)}
            />
          ) : null}

          {activeTab === "partners" ? (
            <PartnersView
              partners={data.partners}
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
              units={data.units}
              currentUser={data.currentUser}
              pendingReminders={data.pendingReminders}
              reminderLogs={data.reminderLogs}
              onRefresh={fetchState}
              onToast={showToast}
            />
          ) : null}

          {activeTab === "scoring" ? (
            <ScoringView
              commitments={data.commitments}
              partners={data.partners}
              periods={data.periods}
              partnerScores={data.partnerScores}
              currentUser={data.currentUser}
              onRefresh={fetchState}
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

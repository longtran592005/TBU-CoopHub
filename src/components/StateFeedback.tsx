"use client";

import { AlertCircle, Inbox, RefreshCw } from "lucide-react";

export function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-[#F4F8FC] p-4 sm:p-6" aria-busy="true" aria-label="Đang tải dữ liệu">
      <div className="mx-auto max-w-[1360px] space-y-6">
        <div className="flex items-center justify-between rounded-2xl border border-[#DAE5F2] bg-white px-5 py-4">
          <div className="space-y-2">
            <div className="skeleton-bar h-5 w-44 rounded-lg" />
            <div className="skeleton-bar h-3.5 w-64 rounded-lg" />
          </div>
          <div className="skeleton-bar h-9 w-24 rounded-xl" />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="skeleton-bar h-28 rounded-2xl lg:col-span-2" />
          <div className="skeleton-bar h-28 rounded-2xl" />
        </div>

        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-bar h-28 rounded-2xl" />
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="skeleton-bar h-72 rounded-2xl lg:col-span-2" />
          <div className="skeleton-bar h-72 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#BFD2E7] bg-white px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EBF3FC] text-[#16529A]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[#0E243E]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#5B7492]">
        {description}
      </p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-xl bg-[#16529A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#124380]"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-2xl border border-[#F3CCC8] bg-[#FDF1F0] p-4 text-sm text-[#9B2F24] sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="leading-relaxed">{message}</p>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#EAB7B2] bg-white px-3 py-1.5 text-xs font-semibold text-[#9B2F24] transition hover:bg-[#FFF8F7]"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Thử lại
        </button>
      ) : null}
    </div>
  );
}

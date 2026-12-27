"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  tone = "primary",
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2744]/40 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#DCE6F2] bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3">
          {tone === "danger" ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDF1F0] text-[#B2382C]">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            </div>
          ) : null}
          <div>
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#0E243E]">
              {title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#46607C]">{description}</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#DCE6F2] bg-white px-4 py-2 text-xs font-medium text-[#3D5673] hover:bg-[#F4F8FC]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition ${
              tone === "danger"
                ? "bg-[#B2382C] hover:bg-[#962D22]"
                : "bg-[#16529A] hover:bg-[#124380]"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

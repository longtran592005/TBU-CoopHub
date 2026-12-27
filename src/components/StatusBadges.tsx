"use client";

import {
  AGREEMENT_STATUS_LABELS,
  AccessLevel,
  AgreementStatus,
  SCORE_CLASSIFICATION_LABELS,
  ScoreClassification,
} from "@/lib/types";
import { Lock, Globe } from "lucide-react";

export function ScoreBadge({
  classification,
  score,
}: {
  classification: ScoreClassification;
  score?: number | null;
}) {
  const styles: Record<ScoreClassification, string> = {
    HIEU_QUA: "bg-[#E8F6F1] text-[#157A5E] border-[#C5E8DA]",
    CAN_THUC_DAY: "bg-[#FEF5E6] text-[#A55E0A] border-[#F6DFB5]",
    KEM_HIEU_QUA: "bg-[#FDECEB] text-[#B2382C] border-[#F5CECA]",
    CHUA_DU_CO_SO: "bg-[#EDF2F7] text-[#49627E] border-[#D6E0EB]",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${styles[classification]}`}
    >
      {typeof score === "number" ? (
        <span className="tabular-nums font-semibold">{score.toFixed(1)}</span>
      ) : null}
      <span>{SCORE_CLASSIFICATION_LABELS[classification]}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: AgreementStatus }) {
  const styles: Record<AgreementStatus, string> = {
    HIEU_LUC: "bg-[#E8F6F1] text-[#157A5E] border-[#C5E8DA]",
    THAM_DINH: "bg-[#ECF3FB] text-[#1B5AA6] border-[#C7DCF5]",
    DE_XUAT: "bg-[#FEF5E6] text-[#A55E0A] border-[#F6DFB5]",
    NHAP: "bg-[#EDF2F7] text-[#49627E] border-[#D6E0EB]",
    GIA_HAN: "bg-[#EBF4FF] text-[#1D5DA8] border-[#C3DAF7]",
    TU_CHOI: "bg-[#FDECEB] text-[#B2382C] border-[#F5CECA]",
    HET_HAN: "bg-[#F3F4F6] text-[#5B6777] border-[#DCE1E7]",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}
    >
      {AGREEMENT_STATUS_LABELS[status]}
    </span>
  );
}

export function AccessBadge({ level }: { level: AccessLevel }) {
  if (level === "HAN_CHE") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[#F5D2CE] bg-[#FEF2F1] px-2 py-0.5 text-[11px] font-medium text-[#A63A30] whitespace-nowrap">
        <Lock className="h-3 w-3" aria-hidden="true" />
        Hạn chế
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#D4E2F2] bg-[#F2F7FD] px-2 py-0.5 text-[11px] font-medium text-[#2F5B8E] whitespace-nowrap">
      <Globe className="h-3 w-3" aria-hidden="true" />
      Công khai
    </span>
  );
}

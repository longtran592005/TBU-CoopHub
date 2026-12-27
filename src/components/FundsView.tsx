"use client";

import { useMemo } from "react";
import { ShieldCheck, Wallet } from "lucide-react";
import { DEMO_SCHOLARSHIP_FUNDS, formatVnd, summarizeFunds } from "@/lib/funds";
import { Agreement, Partner } from "@/lib/types";

interface FundsViewProps {
  partners: Partner[];
  agreements: Agreement[];
}

export function FundsView({ partners, agreements }: FundsViewProps) {
  const visibleAgreementIds = useMemo(
    () => new Set(agreements.map((a) => a.id)),
    [agreements]
  );
  const partnerMap = useMemo(
    () => new Map(partners.map((p) => [p.id, p])),
    [partners]
  );

  const visibleFunds = useMemo(
    () => DEMO_SCHOLARSHIP_FUNDS.filter((f) => visibleAgreementIds.has(f.agreementId)),
    [visibleAgreementIds]
  );
  const summary = useMemo(() => summarizeFunds(visibleFunds), [visibleFunds]);

  return (
    <div className="animate-soft-reveal space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Tổng nguồn cam kết</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#0E243E]">
            {formatVnd(summary.totalCommittedVnd)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Đã giải ngân</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#147257]">
            {formatVnd(summary.totalDisbursedVnd)}
          </p>
          <p className="tabular-nums mt-1 text-xs text-[#5B7492]">
            Tỷ lệ giải ngân: {summary.disbursementRatePct}%
          </p>
        </div>
        <div className="rounded-2xl border border-[#DCE6F2] bg-white p-5">
          <p className="text-xs font-medium text-[#5B7492]">Số lượt người nhận</p>
          <p className="tabular-nums mt-2 text-2xl font-bold text-[#16529A]">
            {summary.totalRecipients}
          </p>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-[#D4E3F4] bg-[#F2F7FD] p-3.5 text-xs text-[#3D5673]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#16529A]" aria-hidden="true" />
        <span>
          Dữ liệu quỹ và học bổng chỉ thống kê theo nguồn, số tiền giải ngân và tổng số người nhận — <strong>không lưu</strong> thông tin cá nhân không cần thiết của sinh viên.
        </span>
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#DCE6F2] bg-white">
        <div className="flex items-center gap-2 border-b border-[#E7EEF7] px-5 py-4">
          <Wallet className="h-4 w-4 text-[#16529A]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[#0E243E]">
            Danh sách quỹ & học bổng (DEMO)
          </h2>
        </div>

        <div className="divide-y divide-[#EEF3F9]">
          {visibleFunds.map((f) => {
            const pct =
              f.committedAmountVnd > 0
                ? Math.min(100, Math.round((f.disbursedAmountVnd / f.committedAmountVnd) * 100))
                : 0;
            const partnerName = partnerMap.get(f.partnerId)?.name || f.sourceName;
            return (
              <div key={f.id} className="space-y-2.5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#0E243E]">{f.purpose}</p>
                    <p className="text-xs text-[#5B7492]">
                      Nguồn: {partnerName} · Năm {f.year}
                    </p>
                  </div>
                  <span className="tabular-nums rounded-full bg-[#EBF3FC] px-3 py-1 text-xs font-semibold text-[#16529A]">
                    {f.recipientCount} người nhận
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#3D5673]">
                  <span className="tabular-nums">
                    Giải ngân: <strong>{formatVnd(f.disbursedAmountVnd)}</strong> /{" "}
                    {formatVnd(f.committedAmountVnd)}
                  </span>
                  <span className="tabular-nums font-semibold">{pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#E6EFF9]">
                  <div className="h-full rounded-full bg-[#147257]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

import { z } from "zod";

/**
 * Mô hình Quỹ & Học bổng — KHÔNG lưu dữ liệu cá nhân không cần thiết
 * (chỉ lưu nguồn tài trợ, tổng cam kết, số tiền giải ngân, và số lượng người nhận).
 */
export const scholarshipFundSchema = z.object({
  id: z.string().min(1),
  partnerId: z.string().min(1),
  agreementId: z.string().min(1),
  sourceName: z.string().min(2).max(160),
  year: z.number().int().min(2020).max(2100),
  committedAmountVnd: z.number().min(0),
  disbursedAmountVnd: z.number().min(0),
  recipientCount: z.number().int().min(0),
  purpose: z.string().min(2).max(200),
  isDemo: z.boolean().default(true),
});

export type ScholarshipFund = z.infer<typeof scholarshipFundSchema>;

export const DEMO_SCHOLARSHIP_FUNDS: ScholarshipFund[] = [
  {
    id: "fund-fpt-2026",
    partnerId: "pt-fpt",
    agreementId: "ag-001",
    sourceName: "FPT Software Miền Bắc (DEMO)",
    year: 2026,
    committedAmountVnd: 100_000_000,
    disbursedAmountVnd: 100_000_000,
    recipientCount: 10,
    purpose: "Học bổng tài năng CNTT (2 đợt năm 2026)",
    isDemo: true,
  },
  {
    id: "fund-bidv-2026",
    partnerId: "pt-bidv",
    agreementId: "ag-004",
    sourceName: "Ngân hàng TMCP Phát triển Bắc Bộ (DEMO)",
    year: 2026,
    committedAmountVnd: 50_000_000,
    disbursedAmountVnd: 20_000_000,
    recipientCount: 4,
    purpose: "Quỹ học bổng khuyến học đợt 1 năm 2026",
    isDemo: true,
  },
];

export function summarizeFunds(funds: ScholarshipFund[]): {
  totalCommittedVnd: number;
  totalDisbursedVnd: number;
  disbursementRatePct: number;
  totalRecipients: number;
} {
  let totalCommittedVnd = 0;
  let totalDisbursedVnd = 0;
  let totalRecipients = 0;

  for (const f of funds) {
    totalCommittedVnd += f.committedAmountVnd;
    totalDisbursedVnd += f.disbursedAmountVnd;
    totalRecipients += f.recipientCount;
  }

  const disbursementRatePct =
    totalCommittedVnd > 0
      ? Math.round((totalDisbursedVnd / totalCommittedVnd) * 1000) / 10
      : 0;

  return {
    totalCommittedVnd,
    totalDisbursedVnd,
    disbursementRatePct,
    totalRecipients,
  };
}

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(amount)} đ`;
}

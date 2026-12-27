import { describe, expect, it } from "vitest";
import { DEMO_SCHOLARSHIP_FUNDS, scholarshipFundSchema, summarizeFunds } from "../src/lib/funds";

describe("Quỹ và học bổng (không lưu dữ liệu cá nhân)", () => {
  it("tính đúng tổng cam kết, giải ngân, tỷ lệ và số người nhận", () => {
    const s = summarizeFunds(DEMO_SCHOLARSHIP_FUNDS);
    expect(s.totalCommittedVnd).toBe(150_000_000);
    expect(s.totalDisbursedVnd).toBe(120_000_000);
    expect(s.disbursementRatePct).toBe(80);
    expect(s.totalRecipients).toBe(14);
  });

  it("schema không chứa trường dữ liệu cá nhân không cần thiết", () => {
    const keys = Object.keys(scholarshipFundSchema.shape);
    expect(keys).not.toContain("studentName");
    expect(keys).not.toContain("cccd");
    expect(keys).not.toContain("phone");
    expect(keys).not.toContain("address");
  });
});

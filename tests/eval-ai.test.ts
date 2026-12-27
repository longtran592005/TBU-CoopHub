import { describe, expect, it } from "vitest";
import { evaluateSamples } from "../scripts/eval-ai.mjs";

describe("Đánh giá Precision / Recall / F1 trên bộ văn bản tùy chỉnh", () => {
  it("tính đúng TP, FP, FN, Precision, Recall, F1 khi có cả mẫu đúng và mẫu thiếu trường", () => {
    const dataset = [
      {
        name: "Mẫu đầy đủ",
        text: "Đối tác: Công ty A\nSố hiệu: MOU-2026-01\nNgày ký: 01/02/2026\nNgày hết hạn: 01/02/2028",
        expected: {
          partnerName: "Công ty A",
          agreementCode: "MOU-2026-01",
          signedDate: "2026-02-01",
          expiryDate: "2028-02-01",
          scope: "TRONG_NUOC",
        },
      },
      {
        name: "Mẫu thiếu ngày hết hạn",
        text: "Đối tác: Viện B\nSố hiệu: MOA-2026-02\nNgày ký: 05/03/2026",
        expected: {
          partnerName: "Viện B",
          agreementCode: "MOA-2026-02",
          signedDate: "2026-03-05",
          expiryDate: "2027-03-05",
          scope: "TRONG_NUOC",
        },
      },
    ];

    const res = evaluateSamples(dataset);
    expect(res.tp).toBe(9);
    expect(res.fp).toBe(0);
    expect(res.fn).toBe(1);
    expect(res.precision).toBe(1);
    expect(res.recall).toBeCloseTo(0.9, 5);
    expect(res.f1).toBeGreaterThan(0.94);
    expect(res.details[1].ok).toBe(false);
    expect(res.details[1].mismatches[0].field).toBe("expiryDate");
  });
});

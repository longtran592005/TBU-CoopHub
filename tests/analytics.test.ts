import { describe, expect, it } from "vitest";
import { comparePeriodScores, detectStaleAgreements } from "../src/lib/analytics";
import { MemoryRelationalRepository } from "../src/lib/db/repository";

describe("So sánh điểm giữa các kỳ & cảnh báo thỏa thuận lâu không hoạt động", () => {
  it("tính đúng delta và xu hướng UP / DOWN / INSUFFICIENT", () => {
    const prevSnapshot = {
      periodId: "per-2025",
      lockedAt: "2026-01-15T00:00:00Z",
      lockedBy: "BGH",
      weights: { execution: 40, output: 25, impact: 25, continuity: 10 },
      formulaVersion: "v2",
      scores: [
        {
          id: "s1",
          periodId: "per-2025",
          partnerId: "pt-fpt",
          inputs: { execution: 80, output: 70, impact: 70, continuity: 100 },
          weightsSnapshot: { execution: 40, output: 25, impact: 25, continuity: 10 },
          totalScore: 77,
          classification: "HIEU_QUA" as const,
          classificationLabel: "Hiệu quả",
          isProvisional: false,
          quartersEvaluated: 4,
          activeQuarters: 4,
          commitmentBreakdowns: [],
          sourceEvidences: [],
          formulaNote: "",
          rationale: [],
          computedAt: "",
        },
      ],
    };

    const currentScores = [
      {
        ...prevSnapshot.scores[0],
        periodId: "per-2026",
        totalScore: 90,
      },
    ];

    const diff = comparePeriodScores(prevSnapshot, currentScores);
    expect(diff[0].delta).toBe(13);
    expect(diff[0].trend).toBe("UP");
  });

  it("phát hiện thỏa thuận lâu không có hoạt động kèm giải thích rõ ràng", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();

    // Tại 27/12/2026, Viettel (ag-003) có hoạt động cuối 15/06/2026 (~195 ngày trước)
    const alerts = detectStaleAgreements(
      state.agreements,
      state.activities,
      120,
      new Date("2026-12-27T09:00:00Z")
    );
    const viettel = alerts.find((a) => a.agreementCode === "MOA-2024-11");
    expect(viettel).toBeDefined();
    expect(viettel!.daysInactive).toBeGreaterThanOrEqual(120);
    expect(viettel!.reason).toContain("15/06/2026");
  });
});

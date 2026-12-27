import { describe, expect, it, vi } from "vitest";
import { createSessionToken } from "../src/lib/auth";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { MAX_EVIDENCE_FILE_BYTES, validateEvidenceFile } from "../src/lib/file-storage";
import { computePartnerScoreFromChain } from "../src/lib/scoring";

let activeCookieValue: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (activeCookieValue ? { value: activeCookieValue } : undefined),
  }),
}));

describe("Kiểm tra quyền GHI qua API trực tiếp (canEditUnitRecord -> 403)", () => {
  it("Khoa KT, Luật & QHQT KHÔNG được ghi cam kết/hoạt động/minh chứng vào hồ sơ CÔNG KHAI của Khoa CN&KT", async () => {
    // Đăng nhập giả lập bằng token hợp lệ của Khoa KT, Luật & QHQT (user-ktqt)
    activeCookieValue = createSessionToken("user-ktqt");

    const commitmentsRoute = await import("../src/app/api/commitments/route");
    const activitiesRoute = await import("../src/app/api/activities/route");
    const evidencesRoute = await import("../src/app/api/evidences/route");

    // ag-001 là thỏa thuận CÔNG KHAI của Khoa CN&KT (unit-cntt)
    const resCm = await commitmentsRoute.POST(
      new Request("http://localhost/api/commitments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementId: "ag-001",
          title: "Cố tình ghi chéo khoa",
          targetValue: 10,
          unitLabel: "suất",
        }),
      })
    );
    expect(resCm.status).toBe(403);

    const resAct = await activitiesRoute.POST(
      new Request("http://localhost/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitmentId: "cm-01",
          title: "Cố tình thêm hoạt động chéo khoa",
          activityDate: "2026-06-10",
        }),
      })
    );
    expect(resAct.status).toBe(403);

    const resEv = await evidencesRoute.POST(
      new Request("http://localhost/api/evidences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: "act-fpt-q1",
          title: "Cố tình tải minh chứng chéo khoa",
          fileName: "hack.pdf",
          contributedValue: 5,
        }),
      })
    );
    expect(resEv.status).toBe(403);

    activeCookieValue = undefined;
  });
});

describe("Giới hạn loại tệp và dung lượng minh chứng", () => {
  it("chấp nhận PDF và ảnh hợp lệ <= 5 MB, chặn loại lạ và quá dung lượng", () => {
    expect(() =>
      validateEvidenceFile({ name: "bienban.pdf", type: "application/pdf", size: 1024 })
    ).not.toThrow();
    expect(() =>
      validateEvidenceFile({ name: "anh.png", type: "image/png", size: 2048 })
    ).not.toThrow();
    expect(() =>
      validateEvidenceFile({ name: "script.html", type: "text/html", size: 512 })
    ).toThrow(/PDF hoặc ảnh/);
    expect(() =>
      validateEvidenceFile({
        name: "lon.pdf",
        type: "application/pdf",
        size: MAX_EVIDENCE_FILE_BYTES + 1,
      })
    ).toThrow(/5 MB/);
  });
});

describe("Bỏ xác nhận minh chứng làm mất hiệu lực điểm Đầu ra / Tác động", () => {
  it("bỏ xác nhận 1 minh chứng trong evidenceIds -> điểm Đầu ra & Tác động chuyển về Chưa đủ cơ sở", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const period = state.periods.find((p) => p.id === "per-2026")!;

    // Ban đầu FPT đủ cả 4 minh chứng (ev-fpt-1..4) -> Đầu ra = 100, Tác động = 100
    const before = computePartnerScoreFromChain({
      partnerId: "pt-fpt",
      period,
      agreements: state.agreements,
      commitments: state.commitments,
      activities: state.activities,
      evidences: state.evidences,
      rubricEvaluations: state.rubricEvaluations,
      asOfDate: new Date("2026-12-27T09:00:00Z"),
    });
    expect(before.inputs.output).toBe(100);
    expect(before.inputs.impact).toBe(100);
    expect(before.totalScore).toBe(100);

    // Bỏ xác nhận riêng ev-fpt-1 (được dùng bởi cả rb-fpt-out-2026 và rb-fpt-imp-2026)
    const modifiedEvs = state.evidences.map((e) =>
      e.id === "ev-fpt-1" ? { ...e, verified: false } : e
    );
    const after = computePartnerScoreFromChain({
      partnerId: "pt-fpt",
      period,
      agreements: state.agreements,
      commitments: state.commitments,
      activities: state.activities,
      evidences: modifiedEvs,
      rubricEvaluations: state.rubricEvaluations,
      asOfDate: new Date("2026-12-27T09:00:00Z"),
    });
    expect(after.inputs.output).toBeNull();
    expect(after.inputs.impact).toBeNull();
    expect(after.totalScore).toBeNull();
    expect(after.classification).toBe("CHUA_DU_CO_SO");
  });
});

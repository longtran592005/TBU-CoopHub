import { describe, expect, it, vi } from "vitest";
import { createSessionToken } from "../src/lib/auth";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import {
  detectFileTypeByMagicBytes,
  MAX_EVIDENCE_FILE_BYTES,
  savePrivateEvidenceFileMemory,
  validateEvidenceFile,
} from "../src/lib/file-storage";
import { canDownloadEvidenceFile } from "../src/lib/rbac";
import { computePartnerScoreFromChain } from "../src/lib/scoring";

let activeCookieValue: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (activeCookieValue ? { value: activeCookieValue } : undefined),
  }),
}));

const VALID_PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
const VALID_PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const VALID_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_WEBP_BYTES = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ");

describe("Kiểm tra quyền GHI qua API trực tiếp (canEditUnitRecord -> 403)", () => {
  it("từ chối tạo minh chứng bằng JSON (HTTP 415)", async () => {
    activeCookieValue = createSessionToken("user-cntt");
    const evidencesRoute = await import("../src/app/api/evidences/route");
    const res = await evidencesRoute.POST(
      new Request("http://localhost/api/evidences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityId: "act-fpt-q1",
          title: "JSON không được phép",
          fileName: "test.pdf",
          contributedValue: 1,
        }),
      })
    );
    expect(res.status).toBe(415);
    activeCookieValue = undefined;
  });

  it("Khoa KT, Luật & QHQT KHÔNG được ghi cam kết/hoạt động/minh chứng vào hồ sơ CÔNG KHAI của Khoa CN&KT", async () => {
    activeCookieValue = createSessionToken("user-ktqt");

    const commitmentsRoute = await import("../src/app/api/commitments/route");
    const activitiesRoute = await import("../src/app/api/activities/route");
    const evidencesRoute = await import("../src/app/api/evidences/route");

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

    const fd = new FormData();
    fd.append("activityId", "act-fpt-q1");
    fd.append("title", "Cố tình tải minh chứng chéo khoa");
    fd.append("contributedValue", "5");
    fd.append(
      "file",
      new File([VALID_PDF_BYTES], "test.pdf", { type: "application/pdf" })
    );
    const resEv = await evidencesRoute.POST(
      new Request("http://localhost/api/evidences", {
        method: "POST",
        body: fd,
      })
    );
    expect(resEv.status).toBe(403);

    activeCookieValue = undefined;
  });
});

describe("Giới hạn 4 MB, kiểm tra chữ ký đầu tệp (magic bytes) và phân quyền tải xuống", () => {
  it("kiểm tra đúng magic bytes cho PDF, PNG, JPEG, WEBP và chặn tệp giả mạo MIME", () => {
    expect(detectFileTypeByMagicBytes(VALID_PDF_BYTES)).toBe("application/pdf");
    expect(detectFileTypeByMagicBytes(VALID_PNG_BYTES)).toBe("image/png");
    expect(detectFileTypeByMagicBytes(VALID_JPEG_BYTES)).toBe("image/jpeg");
    expect(detectFileTypeByMagicBytes(VALID_WEBP_BYTES)).toBe("image/webp");

    // Hợp lệ
    expect(() =>
      validateEvidenceFile({
        name: "bienban.pdf",
        type: "application/pdf",
        size: VALID_PDF_BYTES.length,
        data: VALID_PDF_BYTES,
      })
    ).not.toThrow();

    // Giả mạo MIME: khai application/pdf nhưng nội dung là HTML
    const fakePdf = Buffer.from("<html><body>fake</body></html>");
    expect(() =>
      validateEvidenceFile({
        name: "fake.pdf",
        type: "application/pdf",
        size: fakePdf.length,
        data: fakePdf,
      })
    ).toThrow(/đầu tệp/);

    // Khai PNG nhưng nội dung là PDF
    expect(() =>
      validateEvidenceFile({
        name: "mismatch.png",
        type: "image/png",
        size: VALID_PDF_BYTES.length,
        data: VALID_PDF_BYTES,
      })
    ).toThrow(/không khớp/);

    // Quá 4 MB
    expect(() =>
      validateEvidenceFile({
        name: "lon.pdf",
        type: "application/pdf",
        size: MAX_EVIDENCE_FILE_BYTES + 1,
        data: VALID_PDF_BYTES,
      })
    ).toThrow(/4 MB/);
  });

  it("chỉ đơn vị chủ trì, HTPT, BGH, Admin mới được tải tệp minh chứng (kể cả thỏa thuận công khai)", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const agPublicCntt = state.agreements.find((a) => a.id === "ag-001")!; // unit-cntt, CONG_KHAI
    const cntt = state.users.find((u) => u.id === "user-cntt")!;
    const ktqt = state.users.find((u) => u.id === "user-ktqt")!;
    const htpt = state.users.find((u) => u.id === "user-htpt")!;
    const bgh = state.users.find((u) => u.id === "user-bgh")!;
    const admin = state.users.find((u) => u.id === "user-admin")!;

    expect(canDownloadEvidenceFile(cntt, agPublicCntt)).toBe(true);
    expect(canDownloadEvidenceFile(htpt, agPublicCntt)).toBe(true);
    expect(canDownloadEvidenceFile(bgh, agPublicCntt)).toBe(true);
    expect(canDownloadEvidenceFile(admin, agPublicCntt)).toBe(true);
    expect(canDownloadEvidenceFile(ktqt, agPublicCntt)).toBe(false);

    // Kiểm tra thẳng route GET /api/evidences/[id]/download
    savePrivateEvidenceFileMemory({
      evidenceId: "ev-fpt-1",
      fileName: "sample.pdf",
      mimeType: "application/pdf",
      sizeBytes: VALID_PDF_BYTES.length,
      data: VALID_PDF_BYTES,
    });

    const downloadRoute = await import("../src/app/api/evidences/[id]/download/route");
    activeCookieValue = createSessionToken("user-ktqt");
    const denied = await downloadRoute.GET(
      new Request("http://localhost/api/evidences/ev-fpt-1/download"),
      { params: Promise.resolve({ id: "ev-fpt-1" }) }
    );
    expect(denied.status).toBe(403);

    activeCookieValue = createSessionToken("user-cntt");
    const allowed = await downloadRoute.GET(
      new Request("http://localhost/api/evidences/ev-fpt-1/download"),
      { params: Promise.resolve({ id: "ev-fpt-1" }) }
    );
    expect(allowed.status).toBe(200);
    activeCookieValue = undefined;
  });

  it("lưu tệp lỗi KHÔNG để lại bản ghi mồ côi trong bảng evidences", async () => {
    const repo = new MemoryRelationalRepository();
    const beforeCount = (await repo.listAllState()).evidences.length;

    await expect(
      repo.createEvidenceWithFile(
        {
          id: "ev-orphan-test",
          activityId: "act-fpt-q1",
          commitmentId: "cm-01",
          agreementId: "ag-001",
          partnerId: "pt-fpt",
          unitId: "unit-cntt",
          title: "Bản ghi không được phép tồn tại",
          fileName: "fail.pdf",
          contributedValue: 1,
          uploadedByUserId: "user-cntt",
          uploadedByName: "CNKT",
          uploadedAt: new Date().toISOString(),
          verified: false,
          rowVersion: 1,
          isDemo: true,
        },
        {
          evidenceId: "ev-orphan-test",
          fileName: "fail.pdf",
          mimeType: "application/pdf",
          sizeBytes: VALID_PDF_BYTES.length,
          data: VALID_PDF_BYTES,
        },
        {
          id: "log-orphan-test",
          actorId: "user-cntt",
          actorName: "CNKT",
          actorRole: "DON_VI",
          actorUnitId: "unit-cntt",
          action: "UPLOAD_EVIDENCE",
          entityType: "EVIDENCE",
          entityId: "ev-orphan-test",
          summary: "Should rollback",
          createdAt: new Date().toISOString(),
        },
        async () => {
          throw new Error("Simulated storage failure");
        }
      )
    ).rejects.toThrow(/Simulated storage failure/);

    const afterState = await repo.listAllState();
    expect(afterState.evidences.length).toBe(beforeCount);
    expect(afterState.evidences.some((e) => e.id === "ev-orphan-test")).toBe(false);
  });
});

describe("Bỏ xác nhận minh chứng làm mất hiệu lực điểm Đầu ra / Tác động", () => {
  it("bỏ xác nhận 1 minh chứng trong evidenceIds -> điểm Đầu ra & Tác động chuyển về Chưa đủ cơ sở", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const period = state.periods.find((p) => p.id === "per-2026")!;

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
    expect(before.totalScore).toBe(100);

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

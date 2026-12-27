import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/backup/route";
import { getRepository } from "@/lib/db/repository";
import {
  deletePrivateEvidenceFileMemory,
  getPrivateEvidenceFile,
  savePrivateEvidenceFileMemory,
} from "@/lib/file-storage";
import { listFunds, replaceAllFunds } from "@/lib/funds-store";

let activeUserId = "user-admin";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAuth: async () => {
      const store = await getRepository().listAllState();
      const user = store.users.find((u) => u.id === activeUserId);
      if (!user) throw new Error("Missing test user");
      return user;
    },
  };
});

describe("Backup & Restore (gồm quỹ và tệp minh chứng)", () => {
  beforeEach(() => {
    delete process.env.DATABASE_URL;
    activeUserId = "user-admin";
  });

  it("chặn người không phải ADMIN sao lưu/khôi phục (403)", async () => {
    activeUserId = "user-cntt";
    const getRes = await GET();
    expect(getRes.status).toBe(403);
    const postRes = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify({ funds: [] }),
      })
    );
    expect(postRes.status).toBe(403);
  });

  it("sao lưu và khôi phục lại đúng quỹ học bổng và tệp minh chứng đã xóa", async () => {
    const samplePdf = Buffer.from("%PDF-1.4\n%test backup\n", "ascii");
    savePrivateEvidenceFileMemory({
      evidenceId: "ev-backup-test",
      fileName: "minh-chung-test.pdf",
      mimeType: "application/pdf",
      sizeBytes: samplePdf.length,
      data: samplePdf,
    });

    const exportRes = await GET();
    expect(exportRes.status).toBe(200);
    const payload = await exportRes.json();
    expect(payload.schemaVersion).toBe("v3-full-with-funds-and-files");
    expect(payload.funds.length).toBeGreaterThan(0);
    expect(
      payload.evidenceFiles.some((f: { evidenceId: string }) => f.evidenceId === "ev-backup-test")
    ).toBe(true);

    // Xóa tạm dữ liệu quỹ và tệp minh chứng rồi khôi phục lại
    await replaceAllFunds([]);
    deletePrivateEvidenceFileMemory("ev-backup-test");
    expect((await listFunds()).length).toBe(0);
    expect(await getPrivateEvidenceFile("ev-backup-test")).toBeNull();

    const restoreRes = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify({
          funds: payload.funds,
          evidenceFiles: payload.evidenceFiles,
        }),
      })
    );
    expect(restoreRes.status).toBe(200);
    const restored = await restoreRes.json();
    expect(restored.restoredFunds).toBe(payload.funds.length);
    expect(restored.restoredFiles).toBeGreaterThanOrEqual(1);

    expect((await listFunds()).length).toBe(payload.funds.length);
    const fileAfter = await getPrivateEvidenceFile("ev-backup-test");
    expect(fileAfter?.fileName).toBe("minh-chung-test.pdf");
    expect(fileAfter?.data.toString("ascii")).toContain("%test backup");
  });
});

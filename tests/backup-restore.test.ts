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

describe("Backup & Restore toàn bộ bảng (transaction, rollback, giữ nguyên mật khẩu)", () => {
  beforeEach(async () => {
    delete process.env.DATABASE_URL;
    activeUserId = "user-admin";
    const repo = getRepository();
    const store = await repo.listAllState();
    const admin = store.users.find((u) => u.id === "user-admin")!;
    await repo.resetDemoData(admin);
  });

  it("chặn người không phải ADMIN sao lưu/khôi phục (403)", async () => {
    activeUserId = "user-cntt";
    expect((await GET()).status).toBe(403);
    expect(
      (
        await POST(
          new Request("http://localhost/api/admin/backup", {
            method: "POST",
            body: JSON.stringify({ funds: [] }),
          })
        )
      ).status
    ).toBe(403);
  });

  it("sao lưu → sửa/xóa dữ liệu → rollback khi lỗi → khôi phục → so sánh khớp từng bảng và giữ nguyên mật khẩu", async () => {
    const repo = getRepository();
    const adminBefore = (await repo.listAllState()).users.find((u) => u.id === "user-admin")!;
    const knownPasswordHash = "scrypt$custom$preserved-hash-2026";
    await repo.updateUserPasswordHash(adminBefore.id, knownPasswordHash);

    const samplePdf = Buffer.from("%PDF-1.4\n%test backup\n", "ascii");
    savePrivateEvidenceFileMemory({
      evidenceId: "ev-backup-test",
      fileName: "minh-chung-test.pdf",
      mimeType: "application/pdf",
      sizeBytes: samplePdf.length,
      data: samplePdf,
    });

    // 1. Sao lưu
    const exportRes = await GET();
    expect(exportRes.status).toBe(200);
    const payload = await exportRes.json();
    expect(payload.schemaVersion).toBe("v3-full-with-funds-and-files");
    expect(JSON.stringify(payload)).not.toContain(knownPasswordHash);

    // 2. Sửa / xóa dữ liệu sau khi sao lưu
    await repo.createPartner(
      {
        id: "pt-after-backup",
        name: "Đối tác thêm sau sao lưu",
        country: "Nhật Bản",
        type: "DAI_HOC",
        scope: "QUOC_TE",
        unitId: "unit-htpt",
        accessLevel: "CONG_KHAI",
        contactName: "Test",
        contactEmail: "after@example.vn",
        isDemo: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: "log-after-backup",
        actorId: adminBefore.id,
        actorName: adminBefore.fullName,
        actorRole: adminBefore.role,
        actorUnitId: adminBefore.unitId,
        action: "CREATE_PARTNER",
        entityType: "PARTNER",
        entityId: "pt-after-backup",
        summary: "Thêm đối tác sau sao lưu",
        createdAt: new Date().toISOString(),
      }
    );
    await replaceAllFunds([]);
    deletePrivateEvidenceFileMemory("ev-backup-test");

    // 3. Thử lỗi giữa chừng -> phải rollback, không được mất pt-after-backup
    const failRes = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify({ ...payload, simulateFailure: true }),
      })
    );
    expect(failRes.status).toBeGreaterThanOrEqual(500);
    const afterRollback = await repo.listAllState();
    expect(afterRollback.partners.some((p) => p.id === "pt-after-backup")).toBe(true);

    // 4. Khôi phục thật
    const restoreRes = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify(payload),
      })
    );
    expect(restoreRes.status).toBe(200);

    // 5. So sánh khớp từng bảng nghiệp vụ
    const restored = await repo.listAllState();
    expect(restored.units.map((x) => x.id).sort()).toEqual(
      payload.data.units.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.users.map((x) => x.id).sort()).toEqual(
      payload.data.users.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.partners.map((x) => x.id).sort()).toEqual(
      payload.data.partners.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.partners.some((p) => p.id === "pt-after-backup")).toBe(false);
    expect(restored.agreements.map((x) => x.id).sort()).toEqual(
      payload.data.agreements.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.commitments.map((x) => x.id).sort()).toEqual(
      payload.data.commitments.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.activities.map((x) => x.id).sort()).toEqual(
      payload.data.activities.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.evidences.map((x) => x.id).sort()).toEqual(
      payload.data.evidences.map((x: { id: string }) => x.id).sort()
    );
    expect(restored.periods.map((x) => x.id).sort()).toEqual(
      payload.data.periods.map((x: { id: string }) => x.id).sort()
    );
    expect((await listFunds()).map((x) => x.id).sort()).toEqual(
      payload.funds.map((x: { id: string }) => x.id).sort()
    );
    const fileAfter = await getPrivateEvidenceFile("ev-backup-test");
    expect(fileAfter?.fileName).toBe("minh-chung-test.pdf");
    expect(fileAfter?.data.toString("ascii")).toContain("%test backup");

    // 6. Mật khẩu hiện có được giữ nguyên
    const adminWithPwd = await repo.findUserByEmailWithPassword(adminBefore.email);
    expect(adminWithPwd?.passwordHash).toBe(knownPasswordHash);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/backup/route";
import { getRepository } from "@/lib/db/repository";
import {
  deletePrivateEvidenceFileMemory,
  getPrivateEvidenceFile,
  listAllPrivateEvidenceFiles,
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

async function seedEvidenceFilesForStore() {
  const store = await getRepository().listAllState();
  for (const ev of store.evidences) {
    const buf = Buffer.from(`%PDF-1.4\n%seed-${ev.id}\n`, "ascii");
    savePrivateEvidenceFileMemory({
      evidenceId: ev.id,
      fileName: ev.fileName || `${ev.id}.pdf`,
      mimeType: "application/pdf",
      sizeBytes: buf.length,
      data: buf,
    });
  }
}

describe("Backup & Restore toàn bộ bảng (1 transaction, validate chặt, rollback, giữ nguyên mật khẩu)", () => {
  beforeEach(async () => {
    delete process.env.DATABASE_URL;
    activeUserId = "user-admin";
    const repo = getRepository();
    const store = await repo.listAllState();
    const admin = store.users.find((u) => u.id === "user-admin")!;
    await repo.resetDemoData(admin);
    for (const f of await listAllPrivateEvidenceFiles()) {
      deletePrivateEvidenceFileMemory(f.evidenceId);
    }
    await seedEvidenceFilesForStore();
  });

  it("chặn người không phải ADMIN sao lưu/khôi phục (403)", async () => {
    activeUserId = "user-cntt";
    expect((await GET()).status).toBe(403);
    expect(
      (
        await POST(
          new Request("http://localhost/api/admin/backup", {
            method: "POST",
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(403);
  });

  it("từ chối file sao lưu thiếu bảng, thiếu tệp minh chứng hoặc chứa simulateFailure (400) trước khi xóa dữ liệu", async () => {
    const exportRes = await GET();
    const payload = await exportRes.json();
    const repo = getRepository();
    const beforePartners = (await repo.listAllState()).partners.length;

    // 1. Thiếu bảng commitments
    const missingTable = structuredClone(payload);
    delete missingTable.data.commitments;
    const res1 = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify(missingTable),
      })
    );
    expect(res1.status).toBe(400);

    // 2. Thiếu tệp của minh chứng
    const missingFile = structuredClone(payload);
    missingFile.evidenceFiles = missingFile.evidenceFiles.slice(1);
    const res2 = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify(missingFile),
      })
    );
    expect(res2.status).toBe(400);

    // 3. API công khai từ chối trường simulateFailure
    const withSim = { ...payload, simulateFailure: true };
    const res3 = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify(withSim),
      })
    );
    expect(res3.status).toBe(400);

    // Dữ liệu cũ hoàn toàn nguyên vẹn
    expect((await repo.listAllState()).partners.length).toBe(beforePartners);
  });

  it("lỗi khi ghi tệp minh chứng rollback toàn bộ dữ liệu và tệp cũ; khôi phục thật khớp từng bảng và giữ nguyên mật khẩu", async () => {
    const repo = getRepository();
    const adminBefore = (await repo.listAllState()).users.find((u) => u.id === "user-admin")!;
    const knownPasswordHash = "scrypt$custom$preserved-hash-2026";
    await repo.updateUserPasswordHash(adminBefore.id, knownPasswordHash);

    // Sao lưu
    const exportRes = await GET();
    expect(exportRes.status).toBe(200);
    const payload = await exportRes.json();
    expect(payload.schemaVersion).toBe("v3-full-with-funds-and-files");
    expect(JSON.stringify(payload)).not.toContain(knownPasswordHash);

    // Thêm dữ liệu mới và tệp cũ khác trước khi thử khôi phục lỗi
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
    const oldBuf = Buffer.from("%PDF-1.4\n%OLD_FILE_BEFORE_FAIL\n", "ascii");
    savePrivateEvidenceFileMemory({
      evidenceId: "ev-old-before-fail",
      fileName: "old.pdf",
      mimeType: "application/pdf",
      sizeBytes: oldBuf.length,
      data: oldBuf,
    });

    // Giả lập lỗi ở bước ghi tệp minh chứng qua hàm nội bộ -> phải rollback tất cả
    await expect(
      repo.restoreFullBackup({
        data: payload.data,
        funds: payload.funds,
        evidenceFiles: payload.evidenceFiles,
        actor: adminBefore,
        __testFailOnStep: "ON_EVIDENCE_FILE",
      })
    ).rejects.toThrow(/rollback/i);

    const afterRollback = await repo.listAllState();
    expect(afterRollback.partners.some((p) => p.id === "pt-after-backup")).toBe(true);
    expect((await listFunds()).length).toBe(0);
    const oldFileStillThere = await getPrivateEvidenceFile("ev-old-before-fail");
    expect(oldFileStillThere?.data.toString("ascii")).toContain("OLD_FILE_BEFORE_FAIL");

    // Khôi phục thật qua API công khai
    const restoreRes = await POST(
      new Request("http://localhost/api/admin/backup", {
        method: "POST",
        body: JSON.stringify(payload),
      })
    );
    expect(restoreRes.status).toBe(200);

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

    // Mật khẩu hiện có được giữ nguyên
    const adminWithPwd = await repo.findUserByEmailWithPassword(adminBefore.email);
    expect(adminWithPwd?.passwordHash).toBe(knownPasswordHash);
  });
});

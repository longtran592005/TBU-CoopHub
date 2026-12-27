import { describe, expect, it, vi } from "vitest";
import { getSessionSecret } from "../src/lib/auth";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { ConflictError, UnauthorizedError } from "../src/lib/errors";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { canEditUnitRecord, canViewRecord } from "../src/lib/rbac";
import { canTransitionAgreement } from "../src/lib/workflow";

// Mock next/headers cookies() so we can test unauthenticated API routes directly
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
  }),
}));

describe("Bảo mật xác thực & SESSION_SECRET", () => {
  it("băm mật khẩu bằng scrypt có salt ngẫu nhiên và kiểm tra chính xác", async () => {
    const h1 = await hashPassword("MatKhauTest#2026");
    const h2 = await hashPassword("MatKhauTest#2026");
    expect(h1.startsWith("scrypt:")).toBe(true);
    expect(h1).not.toBe(h2); // salt khác nhau
    expect(await verifyPassword("MatKhauTest#2026", h1)).toBe(true);
    expect(await verifyPassword("SaiMatKhau", h1)).toBe(false);
  });

  it("chặn thiếu SESSION_SECRET trên production (không dùng khóa dự phòng)", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.SESSION_SECRET;
      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevSecret !== undefined) process.env.SESSION_SECRET = prevSecret;
      else delete process.env.SESSION_SECRET;
    }
  });

  it("truy cập API khi chưa đăng nhập bị trả HTTP 401", async () => {
    const stateRoute = await import("../src/app/api/state/route");
    const partnersRoute = await import("../src/app/api/partners/route");
    const aiChatRoute = await import("../src/app/api/ai/chat/route");

    const resState = await stateRoute.GET();
    expect(resState.status).toBe(401);

    const resPartners = await partnersRoute.GET();
    expect(resPartners.status).toBe(401);

    const resChat = await aiChatRoute.POST(
      new Request("http://localhost/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: "FPT Software" }),
      })
    );
    expect(resChat.status).toBe(401);
  });

  it("requireAuth ném UnauthorizedError (401) khi không có cookie phiên", async () => {
    const { requireAuth } = await import("../src/lib/auth");
    await expect(requireAuth()).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("API đổi vai trò tự do /api/session đã bị vô hiệu hóa (410 Gone)", async () => {
    const sessionRoute = await import("../src/app/api/session/route");
    const res = await sessionRoute.POST();
    expect(res.status).toBe(410);
  });
});

describe("Vượt quyền giữa các đơn vị (Cross-unit RBAC)", () => {
  it("Khoa KT, Luật & QHQT KHÔNG xem, sửa hoặc chuyển trạng thái hồ sơ HAN_CHE của Khoa CN&KT", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const cnttRestrictedAg = state.agreements.find((a) => a.id === "ag-003")!;
    const ktqtUser = state.users.find((u) => u.id === "user-ktqt")!;
    const cnttUser = state.users.find((u) => u.id === "user-cntt")!;

    expect(canViewRecord(ktqtUser, cnttRestrictedAg)).toBe(false);
    expect(canEditUnitRecord(ktqtUser, cnttRestrictedAg)).toBe(false);
    expect(canTransitionAgreement(ktqtUser, cnttRestrictedAg, "GIA_HAN").allowed).toBe(
      false
    );

    // Đúng đơn vị vẫn xem và thao tác được
    expect(canViewRecord(cnttUser, cnttRestrictedAg)).toBe(true);
    expect(canEditUnitRecord(cnttUser, cnttRestrictedAg)).toBe(true);
  });
});

describe("Hai người cập nhật cùng lúc (Optimistic Concurrency Control)", () => {
  it("chặn ghi đè thỏa thuận bằng ConflictError (409) khi rowVersion đã cũ", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const user = state.users.find((u) => u.id === "user-htpt")!;
    const ag = state.agreements.find((a) => a.id === "ag-006")!;
    const initialVersion = ag.rowVersion;

    // Người thứ nhất cập nhật thành công -> rowVersion tăng lên +1
    const updated1 = await repo.updateAgreementWithLock({
      id: ag.id,
      expectedRowVersion: initialVersion,
      nextStatus: "THAM_DINH",
      log: {
        id: "log-test-1",
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: "TEST_UPDATE_1",
        entityType: "AGREEMENT",
        entityId: ag.id,
        summary: "Người thứ nhất cập nhật.",
        createdAt: new Date().toISOString(),
      },
    });
    expect(updated1.rowVersion).toBe(initialVersion + 1);
    expect(updated1.status).toBe("THAM_DINH");

    // Người thứ hai gửi lại expectedRowVersion cũ -> phải bị từ chối bằng ConflictError (409)
    await expect(
      repo.updateAgreementWithLock({
        id: ag.id,
        expectedRowVersion: initialVersion,
        nextStatus: "NHAP",
        log: {
          id: "log-test-2",
          actorId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          actorUnitId: user.unitId,
          action: "TEST_UPDATE_2",
          entityType: "AGREEMENT",
          entityId: ag.id,
          summary: "Người thứ hai ghi đè lỗi thời.",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ConflictError);

    // Đảm bảo dữ liệu của người thứ nhất không bị ghi đè
    const after = (await repo.listAllState()).agreements.find((a) => a.id === ag.id)!;
    expect(after.status).toBe("THAM_DINH");
    expect(after.rowVersion).toBe(initialVersion + 1);
  });

  it("chặn ghi đè cam kết bằng ConflictError (409) khi rowVersion đã cũ", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const user = state.users.find((u) => u.id === "user-htpt")!;
    const cm = state.commitments[0];
    const initialVersion = cm.rowVersion;

    const updated1 = await repo.updateCommitmentWithLock({
      id: cm.id,
      expectedRowVersion: initialVersion,
      verified: true,
      verifiedBy: user.fullName,
      log: {
        id: "log-cm-1",
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: "VERIFY_CM",
        entityType: "COMMITMENT",
        entityId: cm.id,
        summary: "Xác nhận minh chứng.",
        createdAt: new Date().toISOString(),
      },
    });
    expect(updated1.rowVersion).toBe(initialVersion + 1);

    await expect(
      repo.updateCommitmentWithLock({
        id: cm.id,
        expectedRowVersion: initialVersion,
        verified: false,
        log: {
          id: "log-cm-2",
          actorId: user.id,
          actorName: user.fullName,
          actorRole: user.role,
          actorUnitId: user.unitId,
          action: "UNVERIFY_CM",
          entityType: "COMMITMENT",
          entityId: cm.id,
          summary: "Cố ghi đè với version cũ.",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

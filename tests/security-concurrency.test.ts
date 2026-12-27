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

  it("tự động mở khóa tài khoản đang LOCKED_NO_ENV_PASSWORD khi đã có biến môi trường", async () => {
    const prev = process.env.DEMO_DEFAULT_PASSWORD;
    try {
      const repo = new MemoryRelationalRepository();
      // Giả lập tài khoản từng bị khóa khi seed lúc chưa có env
      await repo.updateUserPasswordHash("user-bgh", "LOCKED_NO_ENV_PASSWORD");

      // Sau khi quản trị viên cấu hình DEMO_DEFAULT_PASSWORD
      process.env.DEMO_DEFAULT_PASSWORD = "UnlockDemoPassword#2026";
      const unlocked = await repo.findUserByEmailWithPassword("hieutruong.demo@tbu.edu.vn");
      expect(unlocked).not.toBeNull();
      expect(unlocked!.passwordHash.startsWith("scrypt:")).toBe(true);
      expect(await verifyPassword("UnlockDemoPassword#2026", unlocked!.passwordHash)).toBe(true);
    } finally {
      if (prev !== undefined) process.env.DEMO_DEFAULT_PASSWORD = prev;
      else delete process.env.DEMO_DEFAULT_PASSWORD;
    }
  });

  it("giới hạn đăng nhập sai (rate limit) khóa sau 5 lần và mở lại sau khi xóa", async () => {
    const repo = new MemoryRelationalRepository();
    const key = "test.user@tbu.edu.vn|10.0.0.1";
    const maxAttempts = 5;
    const windowMs = 15 * 60 * 1000;

    for (let i = 1; i <= 4; i++) {
      const st = await repo.recordFailedLogin(key, maxAttempts, windowMs);
      expect(st.allowed).toBe(true);
      expect(st.attempts).toBe(i);
    }

    const fifth = await repo.recordFailedLogin(key, maxAttempts, windowMs);
    expect(fifth.allowed).toBe(false);
    expect(fifth.attempts).toBe(5);
    expect(fifth.retryAfterSeconds).toBeGreaterThan(0);

    const check = await repo.checkLoginRateLimit(key, maxAttempts, windowMs);
    expect(check.allowed).toBe(false);

    await repo.clearLoginRateLimit(key);
    const afterClear = await repo.checkLoginRateLimit(key, maxAttempts, windowMs);
    expect(afterClear.allowed).toBe(true);
    expect(afterClear.attempts).toBe(0);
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

  it("chặn ghi đè xác nhận minh chứng bằng ConflictError (409) khi rowVersion đã cũ", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const htptUser = state.users.find((u) => u.id === "user-htpt")!;
    const ev = state.evidences.find((e) => e.id === "ev-fpt-1")!;
    const initialVersion = ev.rowVersion;

    const updated1 = await repo.verifyEvidenceWithSoD({
      evidenceId: ev.id,
      expectedRowVersion: initialVersion,
      verified: false,
      actor: htptUser,
      log: {
        id: "log-ev-1",
        actorId: htptUser.id,
        actorName: htptUser.fullName,
        actorRole: htptUser.role,
        actorUnitId: htptUser.unitId,
        action: "UNVERIFY_EV",
        entityType: "EVIDENCE",
        entityId: ev.id,
        summary: "Bỏ xác nhận minh chứng.",
        createdAt: new Date().toISOString(),
      },
    });
    expect(updated1.evidence.rowVersion).toBe(initialVersion + 1);

    await expect(
      repo.verifyEvidenceWithSoD({
        evidenceId: ev.id,
        expectedRowVersion: initialVersion,
        verified: true,
        actor: htptUser,
        log: {
          id: "log-ev-2",
          actorId: htptUser.id,
          actorName: htptUser.fullName,
          actorRole: htptUser.role,
          actorUnitId: htptUser.unitId,
          action: "VERIFY_EV",
          entityType: "EVIDENCE",
          entityId: ev.id,
          summary: "Cố ghi đè với version cũ.",
          createdAt: new Date().toISOString(),
        },
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

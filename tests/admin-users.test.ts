import { describe, expect, it } from "vitest";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { ConflictError } from "../src/lib/errors";
import { hashPassword, MIN_PASSWORD_LENGTH, validatePasswordPolicy, verifyPassword } from "../src/lib/password";
import { ROLE_LABELS } from "../src/lib/types";

describe("Quản trị người dùng, đơn vị & chính sách mật khẩu (≥10 ký tự)", () => {
  it("từ chối mật khẩu ngắn hơn 10 ký tự", async () => {
    expect(MIN_PASSWORD_LENGTH).toBe(10);
    expect(validatePasswordPolicy("123456789").valid).toBe(false);
    expect(validatePasswordPolicy("1234567890").valid).toBe(true);
    await expect(hashPassword("short")).rejects.toThrow(/10/);
  });

  it("tạo user bắt buộc đổi mật khẩu lần đầu, đổi mật khẩu xong tắt cờ, khóa user chặn đăng nhập", async () => {
    const repo = new MemoryRelationalRepository();
    const admin = (await repo.findUserById("user-admin"))!;
    const initHash = await hashPassword("TempPassword#2026");

    const created = await repo.createUser(
      {
        id: "user-new-test",
        email: "new.staff@tbu.edu.vn",
        fullName: "Cán bộ Mới (DEMO)",
        role: "DON_VI",
        roleLabel: ROLE_LABELS.DON_VI,
        unitId: "unit-cntt",
        title: "Chuyên viên",
        isDemo: false,
        active: true,
        mustChangePassword: true,
      },
      initHash,
      {
        id: "l-cu",
        actorId: admin.id,
        actorName: admin.fullName,
        actorRole: admin.role,
        actorUnitId: admin.unitId,
        action: "CREATE_USER",
        entityType: "SYSTEM",
        entityId: "user-new-test",
        summary: "Create test user",
        createdAt: new Date().toISOString(),
      }
    );
    expect(created.mustChangePassword).toBe(true);

    // Chặn trùng email
    await expect(
      repo.createUser(created, initHash, {
        id: "l-dup",
        actorId: admin.id,
        actorName: admin.fullName,
        actorRole: admin.role,
        actorUnitId: admin.unitId,
        action: "CREATE_USER",
        entityType: "SYSTEM",
        entityId: "dup",
        summary: "Dup",
        createdAt: new Date().toISOString(),
      })
    ).rejects.toBeInstanceOf(ConflictError);

    // Đổi mật khẩu -> tắt cờ mustChangePassword
    const newHash = await hashPassword("StrongNewPass#2026");
    const changed = await repo.changeOwnPassword(created.id, newHash, {
      id: "l-cp",
      actorId: created.id,
      actorName: created.fullName,
      actorRole: created.role,
      actorUnitId: created.unitId,
      action: "CHANGE_PASSWORD",
      entityType: "SYSTEM",
      entityId: created.id,
      summary: "Changed pass",
      createdAt: new Date().toISOString(),
    });
    expect(changed.mustChangePassword).toBe(false);
    const check = await repo.findUserByEmailWithPassword(created.email);
    expect(await verifyPassword("StrongNewPass#2026", check!.passwordHash)).toBe(true);

    // Khóa tài khoản -> không thể đăng nhập (findUserByEmailWithPassword trả null)
    await repo.updateUserAdmin(
      { id: created.id, active: false },
      {
        id: "l-lock-u",
        actorId: admin.id,
        actorName: admin.fullName,
        actorRole: admin.role,
        actorUnitId: admin.unitId,
        action: "UPDATE_USER",
        entityType: "SYSTEM",
        entityId: created.id,
        summary: "Lock user",
        createdAt: new Date().toISOString(),
      }
    );
    expect(await repo.findUserByEmailWithPassword(created.email)).toBeNull();
  });
});

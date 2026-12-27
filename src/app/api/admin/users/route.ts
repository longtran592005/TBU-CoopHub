import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { hashPassword, MIN_PASSWORD_LENGTH, validatePasswordPolicy } from "@/lib/password";
import { ROLE_LABELS, Role } from "@/lib/types";

const createUserSchema = z.object({
  email: z.string().email("Email không hợp lệ."),
  fullName: z.string().min(2).max(120),
  role: z.enum(["ADMIN", "BGH", "HTPT", "DON_VI"]),
  unitId: z.string().min(1),
  title: z.string().max(120).default(""),
  initialPassword: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`),
});

const patchUserSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().min(2).max(120).optional(),
  title: z.string().max(120).optional(),
  role: z.enum(["ADMIN", "BGH", "HTPT", "DON_VI"]).optional(),
  unitId: z.string().min(1).optional(),
  active: z.boolean().optional(),
  resetPassword: z.string().optional(),
});

export async function GET() {
  try {
    const actor = await requireAuth();
    if (actor.role !== "ADMIN") {
      return NextResponse.json({ error: "Chỉ Quản trị viên mới được xem danh sách tài khoản." }, { status: 403 });
    }
    const store = await getRepository().listAllState();
    return NextResponse.json({ users: store.users, units: store.units });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    if (actor.role !== "ADMIN") {
      return NextResponse.json({ error: "Chỉ Quản trị viên mới được tạo tài khoản." }, { status: 403 });
    }
    const json = await req.json().catch(() => null);
    const parsed = createUserSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." }, { status: 400 });
    }
    const passHash = await hashPassword(parsed.data.initialPassword);
    const nowIso = new Date().toISOString();
    const role = parsed.data.role as Role;
    const created = await getRepository().createUser(
      {
        id: `user-${Date.now()}`,
        email: parsed.data.email.trim().toLowerCase(),
        fullName: parsed.data.fullName.trim(),
        role,
        roleLabel: ROLE_LABELS[role],
        unitId: parsed.data.unitId,
        title: parsed.data.title.trim(),
        isDemo: false,
        active: true,
        mustChangePassword: true, // Bắt buộc đổi mật khẩu ở lần đăng nhập đầu
      },
      passHash,
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "CREATE_USER",
        entityType: "SYSTEM",
        entityId: parsed.data.email.trim().toLowerCase(),
        summary: `Tạo tài khoản ${parsed.data.email} (${ROLE_LABELS[role]}, bắt đổi mật khẩu lần đầu).`,
        createdAt: nowIso,
      }
    );
    return NextResponse.json({ user: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireAuth();
    if (actor.role !== "ADMIN") {
      return NextResponse.json({ error: "Chỉ Quản trị viên mới được chỉnh sửa tài khoản." }, { status: 403 });
    }
    const json = await req.json().catch(() => null);
    const parsed = patchUserSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." }, { status: 400 });
    }
    const repo = getRepository();
    const nowIso = new Date().toISOString();

    if (parsed.data.resetPassword !== undefined) {
      const check = validatePasswordPolicy(parsed.data.resetPassword);
      if (!check.valid) {
        return NextResponse.json({ error: check.error }, { status: 400 });
      }
      const hash = await hashPassword(parsed.data.resetPassword);
      await repo.resetUserPassword(parsed.data.id, hash, true, {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "RESET_USER_PASSWORD",
        entityType: "SYSTEM",
        entityId: parsed.data.id,
        summary: `Đặt lại mật khẩu cho tài khoản ${parsed.data.id} (bắt đổi ở lần đăng nhập kế tiếp).`,
        createdAt: nowIso,
      });
    }

    const updated = await repo.updateUserAdmin(
      {
        id: parsed.data.id,
        fullName: parsed.data.fullName,
        title: parsed.data.title,
        role: parsed.data.role as Role | undefined,
        unitId: parsed.data.unitId,
        active: parsed.data.active,
      },
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "UPDATE_USER",
        entityType: "SYSTEM",
        entityId: parsed.data.id,
        summary: `Cập nhật tài khoản ${parsed.data.id}${parsed.data.active === false ? " (Khóa)" : parsed.data.active === true ? " (Mở khóa)" : ""}.`,
        createdAt: nowIso,
      }
    );

    return NextResponse.json({ user: updated });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

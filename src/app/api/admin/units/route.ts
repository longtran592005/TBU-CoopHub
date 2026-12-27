import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";

const unitSchema = z.object({
  id: z.string().min(1).optional(),
  code: z.string().min(2).max(20),
  name: z.string().min(2).max(160),
  shortName: z.string().min(2).max(60),
  description: z.string().max(400).default(""),
});

export async function GET() {
  try {
    const actor = await requireAuth();
    if (actor.role !== "ADMIN") {
      return NextResponse.json({ error: "Chỉ Quản trị viên mới được quản lý đơn vị." }, { status: 403 });
    }
    const store = await getRepository().listAllState();
    return NextResponse.json({ units: store.units });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireAuth();
    if (actor.role !== "ADMIN") {
      return NextResponse.json({ error: "Chỉ Quản trị viên mới được tạo đơn vị." }, { status: 403 });
    }
    const json = await req.json().catch(() => null);
    const parsed = unitSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu đơn vị không hợp lệ." }, { status: 400 });
    }
    const unit = {
      id: `unit-${Date.now()}`,
      code: parsed.data.code.trim().toUpperCase(),
      name: parsed.data.name.trim(),
      shortName: parsed.data.shortName.trim(),
      description: parsed.data.description.trim(),
      majors: [],
    };
    const created = await getRepository().createUnit(unit, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actorUnitId: actor.unitId,
      action: "CREATE_UNIT",
      entityType: "SYSTEM",
      entityId: unit.id,
      summary: `Tạo đơn vị mới: ${unit.name} (${unit.code}).`,
      createdAt: new Date().toISOString(),
    });
    return NextResponse.json({ unit: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const actor = await requireAuth();
    if (actor.role !== "ADMIN") {
      return NextResponse.json({ error: "Chỉ Quản trị viên mới được sửa đơn vị." }, { status: 403 });
    }
    const json = await req.json().catch(() => null);
    const parsed = unitSchema.extend({ id: z.string().min(1) }).safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Dữ liệu đơn vị không hợp lệ." }, { status: 400 });
    }
    const repo = getRepository();
    const state = await repo.listAllState();
    const existing = state.units.find((u) => u.id === parsed.data.id);
    if (!existing) return NextResponse.json({ error: "Không tìm thấy đơn vị." }, { status: 404 });

    const updated = await repo.updateUnit(
      {
        ...existing,
        code: parsed.data.code.trim().toUpperCase(),
        name: parsed.data.name.trim(),
        shortName: parsed.data.shortName.trim(),
        description: parsed.data.description.trim(),
      },
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "UPDATE_UNIT",
        entityType: "SYSTEM",
        entityId: parsed.data.id,
        summary: `Cập nhật đơn vị: ${parsed.data.name}.`,
        createdAt: new Date().toISOString(),
      }
    );
    return NextResponse.json({ unit: updated });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

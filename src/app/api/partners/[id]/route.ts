import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canEditUnitRecord } from "@/lib/rbac";

const patchPartnerSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  country: z.string().min(2).max(80).optional(),
  contactName: z.string().min(1).max(100).optional(),
  contactEmail: z.string().email().optional(),
  notes: z.string().max(600).optional(),
  cancelled: z.boolean().optional(),
  reason: z.string().min(3, "Vui lòng nhập lý do tối thiểu 3 ký tự.").max(400),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuth();
    const repo = getRepository();
    const state = await repo.listAllState();
    const partner = state.partners.find((p) => p.id === id);
    if (!partner) return NextResponse.json({ error: "Không tìm thấy đối tác." }, { status: 404 });

    if (!canEditUnitRecord(user, partner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền sửa hoặc hủy đối tác của đơn vị khác." },
        { status: 403 }
      );
    }

    const json = await req.json().catch(() => null);
    const parsed = patchPartnerSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const updated = {
      ...partner,
      name: parsed.data.name ?? partner.name,
      country: parsed.data.country ?? partner.country,
      contactName: parsed.data.contactName ?? partner.contactName,
      contactEmail: parsed.data.contactEmail ?? partner.contactEmail,
      notes: parsed.data.notes ?? partner.notes,
      cancelled: parsed.data.cancelled ?? partner.cancelled,
      cancelReason: parsed.data.cancelled ? parsed.data.reason : partner.cancelReason,
    };

    await repo.createPartner(updated, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: parsed.data.cancelled ? "CANCEL_PARTNER" : "UPDATE_PARTNER",
      entityType: "PARTNER",
      entityId: partner.id,
      summary: `${parsed.data.cancelled ? "Hủy" : "Cập nhật"} đối tác ${partner.name} — Lý do: ${parsed.data.reason}.`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ partner: updated });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

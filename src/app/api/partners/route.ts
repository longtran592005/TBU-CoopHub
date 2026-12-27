import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { filterVisibleRecords } from "@/lib/rbac";

const createPartnerSchema = z.object({
  name: z.string().min(2, "Tên đối tác tối thiểu 2 ký tự").max(160),
  country: z.string().min(2).max(80),
  type: z.enum(["DAI_HOC", "DOANH_NGHIEP", "VIEN_NGHIEN_CUU", "TO_CHUC_QT"]),
  scope: z.enum(["TRONG_NUOC", "QUOC_TE"]),
  unitId: z.string().min(1).optional(),
  accessLevel: z.enum(["CONG_KHAI", "HAN_CHE"]).default("CONG_KHAI"),
  contactName: z.string().min(1).max(100),
  contactEmail: z.string().email("Email liên hệ chưa hợp lệ"),
  website: z.string().optional(),
  notes: z.string().max(600).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const store = await getRepository().listAllState();
    return NextResponse.json({
      partners: filterVisibleRecords(user, store.partners),
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    if (user.role === "BGH") {
      return NextResponse.json(
        { error: "Ban Giám hiệu ở chế độ xem & phê duyệt, không trực tiếp tạo đối tác." },
        { status: 403 }
      );
    }

    const json = await req.json().catch(() => null);
    const parsed = createPartnerSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." },
        { status: 400 }
      );
    }

    const targetUnitId =
      user.role === "DON_VI" ? user.unitId : parsed.data.unitId || user.unitId;

    const nowIso = new Date().toISOString();
    const newPartner = {
      id: `pt-${Date.now()}`,
      name: parsed.data.name,
      country: parsed.data.country,
      type: parsed.data.type,
      scope: parsed.data.scope,
      unitId: targetUnitId,
      accessLevel: parsed.data.accessLevel,
      contactName: parsed.data.contactName,
      contactEmail: parsed.data.contactEmail,
      website: parsed.data.website || "",
      notes: parsed.data.notes || "",
      isDemo: true,
      createdAt: nowIso,
    };

    const created = await getRepository().createPartner(newPartner, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "CREATE_PARTNER",
      entityType: "PARTNER",
      entityId: newPartner.id,
      summary: `Thêm đối tác mới: ${newPartner.name} (${newPartner.accessLevel}).`,
      createdAt: nowIso,
    });

    return NextResponse.json({ partner: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

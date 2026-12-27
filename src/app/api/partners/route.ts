import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { filterVisibleRecords } from "@/lib/rbac";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";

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
  const user = await getCurrentUser();
  const store = await loadStore();
  return NextResponse.json({
    partners: filterVisibleRecords(user, store.partners),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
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

  const store = await loadStore();
  const targetUnitId =
    user.role === "DON_VI" ? user.unitId : parsed.data.unitId || user.unitId;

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
    createdAt: new Date().toISOString(),
  };

  store.partners.unshift(newPartner);
  addAuditLog(user, {
    action: "CREATE_PARTNER",
    entityType: "PARTNER",
    entityId: newPartner.id,
    summary: `Thêm đối tác mới: ${newPartner.name} (${newPartner.accessLevel}).`,
  }, store);
  await saveStore(store);

  return NextResponse.json({ partner: newPartner }, { status: 201 });
}

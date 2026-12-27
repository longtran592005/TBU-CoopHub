import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { filterVisibleRecords } from "@/lib/rbac";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";

const createAgreementSchema = z.object({
  code: z.string().min(3).max(40),
  title: z.string().min(5).max(200),
  partnerId: z.string().min(1),
  accessLevel: z.enum(["CONG_KHAI", "HAN_CHE"]).default("CONG_KHAI"),
  expiryDate: z.string().optional(),
  summary: z.string().max(800).default(""),
  fileName: z.string().max(180).optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  const store = await loadStore();
  return NextResponse.json({
    agreements: filterVisibleRecords(user, store.agreements),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  const json = await req.json().catch(() => null);
  const parsed = createAgreementSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Dữ liệu thỏa thuận chưa hợp lệ." },
      { status: 400 }
    );
  }

  const store = await loadStore();
  const partner = store.partners.find((p) => p.id === parsed.data.partnerId);
  if (!partner) {
    return NextResponse.json({ error: "Không tìm thấy đối tác." }, { status: 404 });
  }

  const now = new Date().toISOString();
  const id = `ag-${Date.now()}`;
  const agreement = {
    id,
    code: parsed.data.code.trim(),
    title: parsed.data.title.trim(),
    partnerId: partner.id,
    unitId: user.role === "DON_VI" ? user.unitId : partner.unitId,
    accessLevel: parsed.data.accessLevel,
    status: "NHAP" as const,
    signedDate: null,
    expiryDate: parsed.data.expiryDate || null,
    isSigned: false,
    version: 1,
    summary: parsed.data.summary,
    createdBy: user.id,
    updatedAt: now,
    isDemo: true,
    versions: parsed.data.fileName
      ? [
          {
            id: `ver-${Date.now()}`,
            agreementId: id,
            version: 1,
            fileName: parsed.data.fileName,
            note: "Bản đính kèm khởi tạo",
            uploadedBy: user.fullName,
            uploadedAt: now,
          },
        ]
      : [],
  };

  store.agreements.unshift(agreement);
  addAuditLog(user, {
    action: "CREATE_AGREEMENT",
    entityType: "AGREEMENT",
    entityId: agreement.id,
    summary: `Tạo bản nháp thỏa thuận ${agreement.code}: ${agreement.title}.`,
  }, store);
  await saveStore(store);

  return NextResponse.json({ agreement }, { status: 201 });
}

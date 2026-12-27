import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { canViewRecord, filterVisibleRecords } from "@/lib/rbac";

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
  try {
    const user = await requireAuth();
    const store = await getRepository().listAllState();
    return NextResponse.json({
      agreements: filterVisibleRecords(user, store.agreements),
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = createAgreementSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Dữ liệu thỏa thuận chưa hợp lệ." },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const store = await repo.listAllState();
    const partner = store.partners.find((p) => p.id === parsed.data.partnerId);
    if (!partner) {
      return NextResponse.json({ error: "Không tìm thấy đối tác." }, { status: 404 });
    }
    if (!canViewRecord(user, partner)) {
      return NextResponse.json(
        { error: "Bạn không có quyền tạo thỏa thuận cho đối tác hạn chế của đơn vị khác." },
        { status: 403 }
      );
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
      rowVersion: 1,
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

    const created = await repo.createAgreement(agreement, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "CREATE_AGREEMENT",
      entityType: "AGREEMENT",
      entityId: agreement.id,
      summary: `Tạo bản nháp thỏa thuận ${agreement.code}: ${agreement.title}.`,
      createdAt: now,
    });

    return NextResponse.json({ agreement: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

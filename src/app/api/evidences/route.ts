import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { sanitizeFileName, validateEvidenceFile } from "@/lib/file-storage";
import { canEditUnitRecord } from "@/lib/rbac";

const verifyEvidenceSchema = z.object({
  evidenceId: z.string().min(1),
  expectedRowVersion: z.number().int().positive(),
  verified: z.boolean(),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const contentType = req.headers.get("content-type") || "";

    // BẮT BUỘC tải tệp qua multipart/form-data; đã bỏ đường tạo minh chứng bằng JSON
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        {
          error:
            "Bắt buộc tải kèm tệp minh chứng qua multipart/form-data (PDF, PNG, JPEG hoặc WEBP, tối đa 4 MB). Không hỗ trợ tạo minh chứng chỉ bằng JSON.",
          code: "FILE_REQUIRED",
        },
        { status: 415 }
      );
    }

    const formData = await req.formData();
    const activityId = String(formData.get("activityId") || "").trim();
    const title = String(formData.get("title") || "").trim();
    const contributedValue = Number(formData.get("contributedValue") ?? 0);
    const rawFile = formData.get("file");

    if (!activityId || title.length < 3 || !Number.isFinite(contributedValue) || contributedValue < 0) {
      return NextResponse.json(
        { error: "Thiếu thông tin hoạt động, tiêu đề minh chứng hoặc giá trị đóng góp." },
        { status: 400 }
      );
    }

    if (!rawFile || typeof rawFile === "string") {
      return NextResponse.json(
        { error: "Bắt buộc chọn tệp minh chứng (PDF, PNG, JPEG hoặc WEBP, tối đa 4 MB)." },
        { status: 400 }
      );
    }

    const arrayBuf = await rawFile.arrayBuffer();
    const fileBuffer = Buffer.from(arrayBuf);
    const detectedMimeType = validateEvidenceFile({
      name: rawFile.name,
      type: rawFile.type,
      size: fileBuffer.length,
      data: fileBuffer,
    });
    const safeFileName = sanitizeFileName(rawFile.name);

    const repo = getRepository();
    const store = await repo.listAllState();
    const act = store.activities.find((a) => a.id === activityId);
    if (!act) return NextResponse.json({ error: "Không tìm thấy hoạt động." }, { status: 404 });
    const ag = store.agreements.find((a) => a.id === act.agreementId);
    if (!ag || !canEditUnitRecord(user, ag)) {
      return NextResponse.json(
        { error: "Bạn không có quyền tải minh chứng vào hồ sơ của đơn vị khác." },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const evidenceId = `ev-${Date.now()}`;
    const evidence = {
      id: evidenceId,
      activityId: act.id,
      commitmentId: act.commitmentId,
      agreementId: act.agreementId,
      partnerId: act.partnerId,
      unitId: act.unitId,
      title,
      fileName: safeFileName,
      contributedValue,
      uploadedByUserId: user.id,
      uploadedByName: user.fullName,
      uploadedAt: nowIso,
      verified: false,
      rowVersion: 1,
      isDemo: true,
    };

    const created = await repo.createEvidenceWithFile(
      evidence,
      {
        evidenceId,
        fileName: safeFileName,
        mimeType: detectedMimeType,
        sizeBytes: fileBuffer.length,
        data: fileBuffer,
      },
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: "UPLOAD_EVIDENCE",
        entityType: "EVIDENCE",
        entityId: evidence.id,
        summary: `Tải minh chứng "${evidence.title}" (${evidence.fileName}, chờ xác nhận).`,
        createdAt: nowIso,
      }
    );

    return NextResponse.json({ evidence: created }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = verifyEvidenceSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Dữ liệu xác nhận chưa hợp lệ." }, { status: 400 });
    }

    const repo = getRepository();
    const result = await repo.verifyEvidenceWithSoD({
      evidenceId: parsed.data.evidenceId,
      expectedRowVersion: parsed.data.expectedRowVersion,
      verified: parsed.data.verified,
      actor: user,
      log: {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actorUnitId: user.unitId,
        action: parsed.data.verified ? "VERIFY_EVIDENCE" : "UNVERIFY_EVIDENCE",
        entityType: "EVIDENCE",
        entityId: parsed.data.evidenceId,
        summary: `${parsed.data.verified ? "Xác nhận" : "Bỏ xác nhận"} minh chứng ${parsed.data.evidenceId}.`,
        createdAt: new Date().toISOString(),
      },
    });

    return NextResponse.json(result);
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

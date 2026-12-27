import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import {
  sanitizeFileName,
  savePrivateEvidenceFile,
  validateEvidenceFile,
} from "@/lib/file-storage";
import { canEditUnitRecord } from "@/lib/rbac";

const createEvidenceSchema = z.object({
  activityId: z.string().min(1),
  title: z.string().min(3).max(200),
  fileName: z.string().min(1).max(180),
  contributedValue: z.number().min(0),
});

const verifyEvidenceSchema = z.object({
  evidenceId: z.string().min(1),
  expectedRowVersion: z.number().int().positive(),
  verified: z.boolean(),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const contentType = req.headers.get("content-type") || "";

    let activityId = "";
    let title = "";
    let fileName = "";
    let contributedValue = 0;
    let uploadedFile: { name: string; type: string; size: number; data: Buffer } | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      activityId = String(formData.get("activityId") || "").trim();
      title = String(formData.get("title") || "").trim();
      contributedValue = Number(formData.get("contributedValue") ?? 0);
      const rawFile = formData.get("file");

      if (!activityId || title.length < 3 || !Number.isFinite(contributedValue) || contributedValue < 0) {
        return NextResponse.json(
          { error: "Thiếu thông tin hoạt động, tiêu đề minh chứng hoặc giá trị đóng góp." },
          { status: 400 }
        );
      }

      if (rawFile && typeof rawFile !== "string") {
        validateEvidenceFile({
          name: rawFile.name,
          type: rawFile.type,
          size: rawFile.size,
        });
        const arrayBuf = await rawFile.arrayBuffer();
        uploadedFile = {
          name: sanitizeFileName(rawFile.name),
          type: rawFile.type,
          size: rawFile.size,
          data: Buffer.from(arrayBuf),
        };
        fileName = uploadedFile.name;
      } else {
        return NextResponse.json(
          { error: "Vui lòng chọn tệp minh chứng (PDF, PNG, JPEG hoặc WEBP, tối đa 5 MB)." },
          { status: 400 }
        );
      }
    } else {
      const json = await req.json().catch(() => null);
      const parsed = createEvidenceSchema.safeParse(json);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Dữ liệu minh chứng chưa hợp lệ." },
          { status: 400 }
        );
      }
      activityId = parsed.data.activityId;
      title = parsed.data.title.trim();
      fileName = sanitizeFileName(parsed.data.fileName.trim());
      contributedValue = parsed.data.contributedValue;
    }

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
      fileName,
      contributedValue,
      uploadedByUserId: user.id,
      uploadedByName: user.fullName,
      uploadedAt: nowIso,
      verified: false,
      rowVersion: 1,
      isDemo: true,
    };

    const created = await repo.createEvidence(evidence, {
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
    });

    if (uploadedFile) {
      await savePrivateEvidenceFile({
        evidenceId: created.id,
        fileName: uploadedFile.name,
        mimeType: uploadedFile.type,
        sizeBytes: uploadedFile.size,
        data: uploadedFile.data,
      });
    }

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

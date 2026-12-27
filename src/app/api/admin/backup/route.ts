import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { scholarshipFundSchema } from "@/lib/funds";
import { listFunds, replaceAllFunds } from "@/lib/funds-store";
import {
  listAllPrivateEvidenceFiles,
  restorePrivateEvidenceFiles,
} from "@/lib/file-storage";

export const dynamic = "force-dynamic";

const restoreSchema = z.object({
  funds: z.array(scholarshipFundSchema).optional(),
  evidenceFiles: z
    .array(
      z.object({
        evidenceId: z.string().min(1),
        fileName: z.string().min(1),
        mimeType: z.string().min(1),
        sizeBytes: z.number().int().min(0),
        contentBase64: z.string(),
      })
    )
    .optional(),
});

/**
 * Sao lưu toàn bộ dữ liệu nghiệp vụ, quỹ học bổng và tệp minh chứng dạng JSON (chỉ ADMIN).
 * KHÔNG xuất password_hash của người dùng.
 */
export async function GET() {
  try {
    const user = await requireAuth();
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên (ADMIN) mới được sao lưu dữ liệu." },
        { status: 403 }
      );
    }

    const [store, funds, evidenceFiles] = await Promise.all([
      getRepository().listAllState(),
      listFunds(),
      listAllPrivateEvidenceFiles(),
    ]);

    const backupPayload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user.email,
      schemaVersion: "v3-full-with-funds-and-files",
      data: store,
      funds,
      evidenceFiles,
    };

    await getRepository().appendAuditLog({
      id: `log-backup-${Date.now()}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "EXPORT_BACKUP",
      entityType: "SYSTEM",
      entityId: "full-backup",
      summary: `${user.fullName} đã xuất bản sao lưu JSON (gồm ${funds.length} quỹ và ${evidenceFiles.length} tệp minh chứng, không kèm password_hash).`,
      createdAt: new Date().toISOString(),
    });

    return new NextResponse(JSON.stringify(backupPayload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="tbu-coophub-backup.json"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

/**
 * Khôi phục quỹ học bổng và tệp minh chứng từ bản sao lưu JSON (chỉ ADMIN).
 * Lưu ý: không tự ghi đè mật khẩu người dùng hay xóa thỏa thuận đã ký.
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Chỉ Quản trị viên (ADMIN) mới được khôi phục từ bản sao lưu." },
        { status: 403 }
      );
    }

    const json = await req.json().catch(() => null);
    const parsed = restoreSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Tệp sao lưu không đúng định dạng.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    let restoredFunds = 0;
    let restoredFiles = 0;

    if (parsed.data.funds) {
      await replaceAllFunds(parsed.data.funds);
      restoredFunds = parsed.data.funds.length;
    }

    if (parsed.data.evidenceFiles) {
      restoredFiles = await restorePrivateEvidenceFiles(parsed.data.evidenceFiles);
    }

    await getRepository().appendAuditLog({
      id: `log-restore-${Date.now()}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "RESTORE_BACKUP",
      entityType: "SYSTEM",
      entityId: "full-backup",
      summary: `${user.fullName} đã khôi phục ${restoredFunds} quỹ và ${restoredFiles} tệp minh chứng từ bản sao lưu JSON.`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({
      ok: true,
      restoredFunds,
      restoredFiles,
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

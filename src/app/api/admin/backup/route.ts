import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository, validateBackupIntegrity } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { scholarshipFundSchema } from "@/lib/funds";
import { listFunds } from "@/lib/funds-store";
import { listAllPrivateEvidenceFiles } from "@/lib/file-storage";
import { CoopHubStore } from "@/lib/types";

export const dynamic = "force-dynamic";

const restoreSchema = z
  .object({
    exportedAt: z.string().optional(),
    exportedBy: z.string().optional(),
    schemaVersion: z.string().optional(),
    data: z.object({
      units: z.array(z.any()),
      users: z.array(z.any()),
      partners: z.array(z.any()),
      agreements: z.array(z.any()),
      commitments: z.array(z.any()),
      activities: z.array(z.any()),
      evidences: z.array(z.any()),
      periods: z.array(z.any()),
      rubricEvaluations: z.array(z.any()).optional().default([]),
      periodSnapshots: z.array(z.any()).optional().default([]),
      partnerScores: z.array(z.any()).optional().default([]),
      reminders: z.array(z.any()).optional().default([]),
      auditLogs: z.array(z.any()).optional().default([]),
      lastResetAt: z.string().optional(),
    }),
    funds: z.array(scholarshipFundSchema),
    evidenceFiles: z.array(
      z.object({
        evidenceId: z.string().min(1),
        fileName: z.string().min(1),
        mimeType: z.string().min(1),
        sizeBytes: z.number().int().min(0),
        contentBase64: z.string().min(1),
      })
    ),
  })
  .strict();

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
      summary: `${user.fullName} đã xuất bản sao lưu JSON toàn hệ thống (gồm ${funds.length} quỹ và ${evidenceFiles.length} tệp minh chứng, không kèm password_hash).`,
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
 * Khôi phục toàn bộ dữ liệu nghiệp vụ (đối tác, thỏa thuận, cam kết, hoạt động,
 * minh chứng, quỹ và tệp minh chứng) trong CÙNG MỘT transaction; lỗi ở bước nào cũng rollback.
 * Giữ nguyên mật khẩu hiện có của người dùng.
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
        {
          error:
            "Tệp sao lưu thiếu bảng bắt buộc hoặc chứa trường không hợp lệ. Đã từ chối trước khi thay đổi dữ liệu.",
          issues: parsed.error.issues,
        },
        { status: 400 }
      );
    }

    const typedStore = parsed.data.data as unknown as CoopHubStore;
    // Kiểm tra đầy đủ tệp minh chứng trước khi mở transaction / xóa bất kỳ dữ liệu nào
    validateBackupIntegrity({
      data: typedStore,
      funds: parsed.data.funds,
      evidenceFiles: parsed.data.evidenceFiles,
    });

    const restoredCounts = await getRepository().restoreFullBackup({
      data: typedStore,
      funds: parsed.data.funds,
      evidenceFiles: parsed.data.evidenceFiles,
      actor: user,
    });

    return NextResponse.json({
      ok: true,
      restoredCounts,
      restoredFunds: restoredCounts.funds,
      restoredFiles: restoredCounts.evidenceFiles,
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

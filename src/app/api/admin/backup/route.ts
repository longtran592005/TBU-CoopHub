import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";

export const dynamic = "force-dynamic";

/**
 * Sao lưu toàn bộ dữ liệu nghiệp vụ dạng JSON (chỉ Quản trị viên ADMIN).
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

    const store = await getRepository().listAllState();
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      exportedBy: user.email,
      schemaVersion: "v2-linked-chain",
      data: store,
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
      summary: `${user.fullName} đã xuất bản sao lưu JSON toàn hệ thống (không kèm password_hash).`,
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

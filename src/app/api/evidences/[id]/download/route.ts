import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { getPrivateEvidenceFile } from "@/lib/file-storage";
import { canViewRecord } from "@/lib/rbac";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const user = await requireAuth();
    const store = await getRepository().listAllState();

    const ev = store.evidences.find((e) => e.id === id);
    if (!ev) {
      return NextResponse.json({ error: "Không tìm thấy minh chứng." }, { status: 404 });
    }

    const parentAg = store.agreements.find((a) => a.id === ev.agreementId);
    if (!parentAg || !canViewRecord(user, parentAg)) {
      return NextResponse.json(
        { error: "Bạn không có quyền tải tệp minh chứng này." },
        { status: 403 }
      );
    }

    const file = await getPrivateEvidenceFile(ev.id);
    if (!file) {
      return NextResponse.json(
        { error: "Bản ghi minh chứng mẫu này chưa có tệp nhị phân đính kèm." },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(file.data), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `attachment; filename="${encodeURIComponent(file.fileName)}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

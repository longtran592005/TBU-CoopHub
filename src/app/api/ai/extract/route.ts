import { NextResponse } from "next/server";
import { z } from "zod";
import { extractAgreementFields } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";

const schema = z.object({
  text: z.string().min(5, "Vui lòng nhập hoặc dán nội dung trích từ văn bản/PDF.").max(12000),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Nội dung chưa hợp lệ." },
        { status: 400 }
      );
    }

    const draft = extractAgreementFields(parsed.data.text);
    await getRepository().appendAuditLog({
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "AI_EXTRACT_DRAFT",
      entityType: "AI",
      entityId: "extractor",
      summary: `Trích xuất nháp thỏa thuận bằng ${draft.provider} (độ tin cậy ${draft.confidence}%, chờ người dùng xác nhận).`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ draft });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

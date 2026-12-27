import { NextResponse } from "next/server";
import { z } from "zod";
import { extractAgreementFields } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { addAuditLog, loadStore, saveStore } from "@/lib/store";

const schema = z.object({
  text: z.string().min(5, "Vui lòng nhập hoặc dán nội dung trích từ văn bản/PDF.").max(12000),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  const json = await req.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Nội dung chưa hợp lệ." },
      { status: 400 }
    );
  }

  const store = await loadStore();
  const draft = extractAgreementFields(parsed.data.text);
  addAuditLog(user, {
    action: "AI_EXTRACT_DRAFT",
    entityType: "AI",
    entityId: "extractor",
    summary: `Trích xuất nháp thỏa thuận bằng ${draft.provider} (độ tin cậy ${draft.confidence}%, chờ người dùng xác nhận).`,
  }, store);
  await saveStore(store);

  return NextResponse.json({ draft });
}

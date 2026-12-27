import { NextResponse } from "next/server";
import { z } from "zod";
import { answerCoopQuestion } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { loadStore } from "@/lib/store";

const schema = z.object({
  question: z.string().min(2, "Vui lòng nhập câu hỏi.").max(500),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  const store = await loadStore();
  const json = await req.json().catch(() => null);
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Câu hỏi chưa hợp lệ." },
      { status: 400 }
    );
  }

  const result = answerCoopQuestion(
    parsed.data.question,
    user,
    store.partners,
    store.agreements,
    store.partnerScores
  );

  return NextResponse.json(result);
}

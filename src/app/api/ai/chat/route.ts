import { NextResponse } from "next/server";
import { z } from "zod";
import { answerCoopQuestion } from "@/lib/ai";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";

const schema = z.object({
  question: z.string().min(2, "Vui lòng nhập câu hỏi.").max(500),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const store = await getRepository().listAllState();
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
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";

const schema = z.object({
  periodId: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    if (user.role !== "BGH" && user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Chỉ Ban Giám hiệu hoặc Admin được chốt kỳ đánh giá." },
        { status: 403 }
      );
    }

    const json = await req.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Thiếu periodId." }, { status: 400 });
    }

    const snapshot = await getRepository().lockPeriod(parsed.data.periodId, user, {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: user.id,
      actorName: user.fullName,
      actorRole: user.role,
      actorUnitId: user.unitId,
      action: "LOCK_PERIOD",
      entityType: "SCORING",
      entityId: parsed.data.periodId,
      summary: `Chốt kỳ ${parsed.data.periodId} và lưu bản chụp điểm bất biến.`,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ snapshot });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

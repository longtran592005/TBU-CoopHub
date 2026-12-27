import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { canEditUnitRecord, canViewRecord } from "@/lib/rbac";
import { listFunds, upsertFund } from "@/lib/funds-store";
import { scholarshipFundSchema } from "@/lib/funds";
import { ForbiddenError, getErrorPayload, NotFoundError } from "@/lib/errors";

export const dynamic = "force-dynamic";

const createFundSchema = scholarshipFundSchema.omit({ id: true }).extend({
  id: z.string().min(1).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const [store, allFunds] = await Promise.all([
      getRepository().listAllState(),
      listFunds(),
    ]);
    const agreementMap = new Map(store.agreements.map((a) => [a.id, a]));
    const visible = allFunds.filter((f) => {
      const ag = agreementMap.get(f.agreementId);
      if (!ag) return false;
      return canViewRecord(user, ag);
    });
    return NextResponse.json({ funds: visible });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = createFundSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu quỹ/học bổng không hợp lệ.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const store = await getRepository().listAllState();
    const ag = store.agreements.find((a) => a.id === parsed.data.agreementId);
    if (!ag) throw new NotFoundError("Không tìm thấy thỏa thuận liên kết.");
    if (!canEditUnitRecord(user, ag)) {
      throw new ForbiddenError("Bạn không có quyền thêm quỹ cho thỏa thuận của đơn vị khác.");
    }

    const saved = await upsertFund({
      ...parsed.data,
      id: parsed.data.id || `fund-${Date.now()}`,
      isDemo: process.env.APP_MODE === "demo",
    });

    return NextResponse.json({ fund: saved }, { status: 201 });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth();
    const json = await req.json().catch(() => null);
    const parsed = scholarshipFundSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cập nhật không hợp lệ.", issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const store = await getRepository().listAllState();
    const ag = store.agreements.find((a) => a.id === parsed.data.agreementId);
    if (!ag) throw new NotFoundError("Không tìm thấy thỏa thuận liên kết.");
    if (!canEditUnitRecord(user, ag)) {
      throw new ForbiddenError("Bạn không có quyền sửa quỹ thuộc đơn vị khác.");
    }

    const saved = await upsertFund(parsed.data);
    return NextResponse.json({ fund: saved });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

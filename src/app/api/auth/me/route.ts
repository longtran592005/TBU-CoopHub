import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getErrorPayload } from "@/lib/errors";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await requireAuth();
    return NextResponse.json({ user });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

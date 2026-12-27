import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db/repository";
import { getErrorPayload } from "@/lib/errors";
import { buildReportCsv, buildScopedReportRows } from "@/lib/reports";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireAuth();
    const url = new URL(req.url);
    const format = url.searchParams.get("format") || "csv";
    const scope = (url.searchParams.get("scope") || "summary") as "summary" | "unit" | "partner";

    const store = await getRepository().listAllState();

    if (format === "json") {
      return NextResponse.json({
        rows: buildScopedReportRows(user, store),
        scope,
      });
    }

    const csv = buildReportCsv(user, store, scope);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="tbu-coophub-bao-cao-${scope}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    const { status, body } = getErrorPayload(err);
    return NextResponse.json(body, { status });
  }
}

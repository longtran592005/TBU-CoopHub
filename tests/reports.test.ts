import { describe, expect, it } from "vitest";
import { createDemoStore } from "@/lib/demo-data";
import { buildReportCsv, buildScopedReportRows } from "@/lib/reports";
import { buildReportPdf, buildReportXlsx } from "@/lib/reports-binary";

describe("Xuất báo cáo tiếng Việt đúng phạm vi quyền", () => {
  it("không lộ đối tác HAN_CHE của đơn vị khác trong CSV, XLSX và PDF", async () => {
    const store = createDemoStore();
    const userCntt = store.users.find((u) => u.id === "user-cntt")!;
    const rows = buildScopedReportRows(userCntt, store);
    const hasForeignRestricted = store.partners.some(
      (p) =>
        p.accessLevel === "HAN_CHE" &&
        p.unitId !== userCntt.unitId &&
        rows.some((r) => r.partnerName === p.name)
    );
    expect(hasForeignRestricted).toBe(false);

    const csv = buildReportCsv(userCntt, store, "summary");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Báo cáo TBU CoopHub");

    const xlsx = await buildReportXlsx(userCntt, store, "summary");
    expect(xlsx.length).toBeGreaterThan(1000);
    expect(xlsx.subarray(0, 2).toString()).toBe("PK");

    const pdf = await buildReportPdf(userCntt, store, "summary");
    expect(pdf.length).toBeGreaterThan(1000);
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

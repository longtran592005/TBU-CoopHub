import { describe, expect, it } from "vitest";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { buildReportCsv, buildScopedReportRows } from "../src/lib/reports";

describe("Xuất báo cáo tiếng Việt đúng phạm vi quyền", () => {
  it("Khoa KT, Luật & QHQT không xuất được đối tác HAN_CHE của Khoa CN&KT", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const ktqt = state.users.find((u) => u.id === "user-ktqt")!;
    const htpt = state.users.find((u) => u.id === "user-htpt")!;

    const ktqtRows = buildScopedReportRows(ktqt, state);
    const htptRows = buildScopedReportRows(htpt, state);

    expect(ktqtRows.some((r) => r.partnerName.includes("Viettel"))).toBe(false);
    expect(htptRows.some((r) => r.partnerName.includes("Viettel"))).toBe(true);

    const csv = buildReportCsv(ktqt, state, "summary");
    expect(csv.startsWith("\uFEFF")).toBe(true); // UTF-8 BOM cho Excel tiếng Việt
    expect(csv).toContain("Đối tác");
    expect(csv).not.toContain("Viettel");
  });
});

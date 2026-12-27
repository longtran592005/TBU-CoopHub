import { describe, expect, it } from "vitest";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { buildCooperationNetwork } from "../src/lib/network";

describe("Bản đồ mạng lưới hợp tác theo quốc gia & đơn vị", () => {
  it("tổng hợp đúng số quốc gia, đối tác và liên kết đơn vị - quốc gia", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();

    const net = buildCooperationNetwork(state.partners, state.agreements, state.units);
    expect(net.totalPartners).toBe(8);
    expect(net.totalCountries).toBeGreaterThanOrEqual(4); // Việt Nam, Nhật Bản, Hàn Quốc, Đức
    expect(net.countries.find((c) => c.country === "Việt Nam")?.partnerCount).toBe(5);
    expect(net.edges.some((e) => e.country === "Nhật Bản" && e.unitId === "unit-spnn")).toBe(true);
  });
});

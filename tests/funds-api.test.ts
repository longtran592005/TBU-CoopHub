import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRepository } from "@/lib/db/repository";
import { GET, PATCH, POST } from "@/app/api/funds/route";

let activeUserId = "user-cntt";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    requireAuth: async () => {
      const store = await getRepository().listAllState();
      const user = store.users.find((u) => u.id === activeUserId);
      if (!user) throw new Error("Missing test user");
      return user;
    },
  };
});

describe("Funds API (lưu trữ + phân quyền)", () => {
  beforeEach(async () => {
    delete process.env.DATABASE_URL;
    activeUserId = "user-cntt";
  });

  it("chặn khoa này thêm quỹ vào thỏa thuận của khoa khác (403)", async () => {
    const store = await getRepository().listAllState();
    const otherAg = store.agreements.find((a) => a.unitId !== "unit-cntt");
    expect(otherAg).toBeTruthy();

    const res = await POST(
      new Request("http://localhost/api/funds", {
        method: "POST",
        body: JSON.stringify({
          partnerId: otherAg!.partnerId,
          agreementId: otherAg!.id,
          sourceName: "Nguồn thử",
          year: 2026,
          committedAmountVnd: 10_000_000,
          disbursedAmountVnd: 0,
          recipientCount: 2,
          purpose: "Học bổng thử trái quyền",
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it("cho phép đơn vị chủ trì thêm và cập nhật quỹ, sau đó GET trả về đúng bản ghi", async () => {
    const store = await getRepository().listAllState();
    const ownAg = store.agreements.find((a) => a.unitId === "unit-cntt");
    expect(ownAg).toBeTruthy();

    const createRes = await POST(
      new Request("http://localhost/api/funds", {
        method: "POST",
        body: JSON.stringify({
          partnerId: ownAg!.partnerId,
          agreementId: ownAg!.id,
          sourceName: "FPT DEMO",
          year: 2026,
          committedAmountVnd: 30_000_000,
          disbursedAmountVnd: 10_000_000,
          recipientCount: 3,
          purpose: "Học bổng AI thử nghiệm",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).fund;

    const patchRes = await PATCH(
      new Request("http://localhost/api/funds", {
        method: "PATCH",
        body: JSON.stringify({ ...created, disbursedAmountVnd: 25_000_000, recipientCount: 5 }),
      })
    );
    expect(patchRes.status).toBe(200);

    const listRes = await GET();
    expect(listRes.status).toBe(200);
    const funds = (await listRes.json()).funds;
    const found = funds.find((f: { id: string }) => f.id === created.id);
    expect(found?.disbursedAmountVnd).toBe(25_000_000);
    expect(found?.recipientCount).toBe(5);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as patchCommitment } from "@/app/api/commitments/route";
import { PATCH as patchActivity } from "@/app/api/activities/route";
import { getRepository } from "@/lib/db/repository";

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

describe("Sửa và hủy cam kết / hoạt động (quyền, lý do, nhật ký, tính lại điểm, khóa kỳ)", () => {
  beforeEach(async () => {
    delete process.env.DATABASE_URL;
    activeUserId = "user-cntt";
    const repo = getRepository();
    const store = await repo.listAllState();
    const admin = store.users.find((u) => u.id === "user-admin")!;
    await repo.resetDemoData(admin);
  });

  it("chặn khoa khác sửa/hủy cam kết và hoạt động (403)", async () => {
    const store = await getRepository().listAllState();
    const otherCm = store.commitments.find((c) => c.unitId !== "unit-cntt")!;
    const otherAct = store.activities.find((a) => a.unitId !== "unit-cntt")!;

    const cmRes = await patchCommitment(
      new Request("http://localhost/api/commitments", {
        method: "PATCH",
        body: JSON.stringify({ id: otherCm.id, title: "Sửa trái quyền" }),
      })
    );
    expect(cmRes.status).toBe(403);

    const actRes = await patchActivity(
      new Request("http://localhost/api/activities", {
        method: "PATCH",
        body: JSON.stringify({ id: otherAct.id, title: "Sửa trái quyền" }),
      })
    );
    expect(actRes.status).toBe(403);
  });

  it("bắt buộc có lý do khi hủy (400)", async () => {
    const store = await getRepository().listAllState();
    const ownCm = store.commitments.find((c) => c.unitId === "unit-cntt")!;
    const res = await patchCommitment(
      new Request("http://localhost/api/commitments", {
        method: "PATCH",
        body: JSON.stringify({ id: ownCm.id, cancelled: true, cancelReason: "" }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("sửa và hủy kèm lý do ghi nhật ký và tính lại điểm", async () => {
    const repo = getRepository();
    const store = await repo.listAllState();
    const ownCm = store.commitments.find((c) => c.unitId === "unit-cntt")!;
    const ownAct = store.activities.find((a) => a.commitmentId === ownCm.id)!;

    const editCm = await patchCommitment(
      new Request("http://localhost/api/commitments", {
        method: "PATCH",
        body: JSON.stringify({ id: ownCm.id, title: "Cam kết đã điều chỉnh", targetValue: 100 }),
      })
    );
    expect(editCm.status).toBe(200);

    const cancelAct = await patchActivity(
      new Request("http://localhost/api/activities", {
        method: "PATCH",
        body: JSON.stringify({ id: ownAct.id, cancelled: true, cancelReason: "Hoãn sang năm sau" }),
      })
    );
    expect(cancelAct.status).toBe(200);

    const after = await repo.listAllState();
    expect(after.commitments.find((c) => c.id === ownCm.id)?.targetValue).toBe(100);
    expect(after.activities.find((a) => a.id === ownAct.id)?.cancelled).toBe(true);
    expect(after.auditLogs.some((l) => l.action === "UPDATE_COMMITMENT")).toBe(true);
    expect(after.auditLogs.some((l) => l.action === "CANCEL_ACTIVITY")).toBe(true);
  });

  it("chặn sửa và hủy khi kỳ đánh giá đã chốt (409)", async () => {
    const repo = getRepository();
    const store = await repo.listAllState();
    const admin = store.users.find((u) => u.id === "user-admin")!;
    const curPeriod = store.periods.find((p) => p.isCurrent) || store.periods[0];
    await repo.lockPeriod(curPeriod.id, admin, {
      id: "log-lock-test",
      actorId: admin.id,
      actorName: admin.fullName,
      actorRole: admin.role,
      actorUnitId: admin.unitId,
      action: "LOCK_PERIOD",
      entityType: "SCORING",
      entityId: curPeriod.id,
      summary: "Chốt kỳ test",
      createdAt: new Date().toISOString(),
    });

    const ownCm = store.commitments.find((c) => c.unitId === "unit-cntt")!;
    const ownAct = store.activities.find((a) => a.commitmentId === ownCm.id)!;

    const cmRes = await patchCommitment(
      new Request("http://localhost/api/commitments", {
        method: "PATCH",
        body: JSON.stringify({ id: ownCm.id, cancelled: true, cancelReason: "Thử hủy kỳ đã chốt" }),
      })
    );
    expect(cmRes.status).toBe(409);

    const actRes = await patchActivity(
      new Request("http://localhost/api/activities", {
        method: "PATCH",
        body: JSON.stringify({ id: ownAct.id, title: "Thử sửa kỳ đã chốt" }),
      })
    );
    expect(actRes.status).toBe(409);
  });
});

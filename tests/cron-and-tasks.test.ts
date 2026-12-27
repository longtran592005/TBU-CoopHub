import { describe, expect, it } from "vitest";
import { MemoryRelationalRepository } from "../src/lib/db/repository";
import { buildMyTasks } from "../src/lib/my-tasks";
import { computePendingReminders } from "../src/lib/reminders";

describe("Vercel Cron nhắc hạn & Hộp Việc của tôi theo vai trò", () => {
  it("Cron từ chối khi thiếu hoặc sai CRON_SECRET (401/503) và chạy OK khi đúng khóa", async () => {
    const prev = process.env.CRON_SECRET;
    try {
      const cronRoute = await import("../src/app/api/cron/reminders/route");

      delete process.env.CRON_SECRET;
      const missingRes = await cronRoute.GET(
        new Request("http://localhost/api/cron/reminders")
      );
      expect(missingRes.status).toBe(503);

      process.env.CRON_SECRET = "super-secret-cron-token-2026";
      const wrongRes = await cronRoute.GET(
        new Request("http://localhost/api/cron/reminders", {
          headers: { Authorization: "Bearer wrong-token" },
        })
      );
      expect(wrongRes.status).toBe(401);

      const okRes = await cronRoute.GET(
        new Request("http://localhost/api/cron/reminders", {
          headers: { Authorization: "Bearer super-secret-cron-token-2026" },
        })
      );
      expect(okRes.status).toBe(200);
    } finally {
      if (prev !== undefined) process.env.CRON_SECRET = prev;
      else delete process.env.CRON_SECRET;
    }
  });

  it("buildMyTasks trả đúng việc theo từng vai trò", async () => {
    const repo = new MemoryRelationalRepository();
    const state = await repo.listAllState();
    const reminders = computePendingReminders(state.agreements, state.reminders);

    const bghTasks = buildMyTasks(
      state.users.find((u) => u.id === "user-bgh")!,
      state.agreements,
      state.evidences,
      reminders
    );
    expect(bghTasks.some((t) => t.title.includes("Phê duyệt"))).toBe(true);

    const htptTasks = buildMyTasks(
      state.users.find((u) => u.id === "user-htpt")!,
      state.agreements,
      state.evidences,
      reminders
    );
    expect(htptTasks.some((t) => t.title.includes("Thẩm định"))).toBe(true);
  });
});

import { describe, expect, it, vi } from "vitest";
import { createSessionToken } from "../src/lib/auth";

let activeCookieValue: string | undefined;

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (activeCookieValue ? { value: activeCookieValue } : undefined),
  }),
}));

describe("Sửa, hủy, trả lại hồ sơ kèm lý do & không xóa thỏa thuận đã ký", () => {
  it("bắt buộc nhập lý do khi trả lại / từ chối thỏa thuận (400)", async () => {
    activeCookieValue = createSessionToken("user-bgh");
    const route = await import("../src/app/api/agreements/[id]/route");

    // ag-005 đang ở trạng thái THAM_DINH
    const resNoReason = await route.PATCH(
      new Request("http://localhost/api/agreements/ag-005", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedRowVersion: 1,
          targetStatus: "TU_CHOI",
          note: "",
        }),
      }),
      { params: Promise.resolve({ id: "ag-005" }) }
    );
    expect(resNoReason.status).toBe(400);

    // Xóa thỏa thuận đã ký ag-001 bị chặn 409 (với tài khoản có quyền sửa HTPT)
    activeCookieValue = createSessionToken("user-htpt");
    const delSigned = await route.DELETE(
      new Request("http://localhost/api/agreements/ag-001", { method: "DELETE" }),
      { params: Promise.resolve({ id: "ag-001" }) }
    );
    expect(delSigned.status).toBe(409);
    activeCookieValue = undefined;
  });

  it("chặn khoa khác sửa/hủy đối tác của đơn vị khác (403)", async () => {
    activeCookieValue = createSessionToken("user-ktqt");
    const partnerRoute = await import("../src/app/api/partners/[id]/route");

    const res = await partnerRoute.PATCH(
      new Request("http://localhost/api/partners/pt-fpt", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cancelled: true,
          reason: "Thử hủy chéo khoa",
        }),
      }),
      { params: Promise.resolve({ id: "pt-fpt" }) }
    );
    expect(res.status).toBe(403);
    activeCookieValue = undefined;
  });
});

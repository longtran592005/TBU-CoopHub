import { describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  getErrorPayload,
  isAppError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../src/lib/errors";

describe("Chuẩn hóa lỗi HTTP (ForbiddenError / ConflictError không trả 500)", () => {
  it("trả đúng mã HTTP 401/403/404/409/400 cho instance AppError", () => {
    expect(getErrorPayload(new UnauthorizedError()).status).toBe(401);
    expect(getErrorPayload(new ForbiddenError("Cấm")).status).toBe(403);
    expect(getErrorPayload(new NotFoundError("Thiếu")).status).toBe(404);
    expect(getErrorPayload(new ConflictError("Xung đột")).status).toBe(409);
    expect(getErrorPayload(new ValidationError("Sai")).status).toBe(400);
  });

  it("trả đúng mã HTTP 403/409 ngay cả khi lỗi khác realm/module boundary", () => {
    const crossRealmForbidden = Object.assign(new Error("Không có quyền"), {
      name: "ForbiddenError",
    });
    const crossRealmConflict = Object.assign(new Error("Đã chốt kỳ"), {
      name: "ConflictError",
      status: 409,
      code: "CONFLICT",
    });

    expect(isAppError(crossRealmForbidden)).toBe(true);
    expect(getErrorPayload(crossRealmForbidden)).toEqual({
      status: 403,
      body: { error: "Không có quyền", code: "FORBIDDEN" },
    });

    expect(isAppError(crossRealmConflict)).toBe(true);
    expect(getErrorPayload(crossRealmConflict)).toEqual({
      status: 409,
      body: { error: "Đã chốt kỳ", code: "CONFLICT" },
    });
  });

  it("lỗi lạ không phải AppError mới trả 500", () => {
    expect(getErrorPayload(new Error("unexpected")).status).toBe(500);
  });
});

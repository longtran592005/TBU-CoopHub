export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Bạn cần đăng nhập để truy cập tài nguyên này.") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Bạn không có quyền thực hiện thao tác này.") {
    super(403, "FORBIDDEN", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Không tìm thấy dữ liệu yêu cầu.") {
    super(404, "NOT_FOUND", message);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Dữ liệu đã bị người dùng khác cập nhật. Vui lòng tải lại trang và thử lại.") {
    super(409, "CONFLICT", message);
  }
}

export class ValidationError extends AppError {
  constructor(message = "Dữ liệu đầu vào không hợp lệ.") {
    super(400, "VALIDATION_ERROR", message);
  }
}

export class DatabaseError extends AppError {
  constructor(message = "Lỗi kết nối hoặc ghi cơ sở dữ liệu. Thay đổi chưa được lưu.") {
    super(503, "DATABASE_ERROR", message);
  }
}

const KNOWN_ERROR_STATUS_BY_NAME: Record<string, { status: number; code: string }> = {
  UnauthorizedError: { status: 401, code: "UNAUTHORIZED" },
  ForbiddenError: { status: 403, code: "FORBIDDEN" },
  NotFoundError: { status: 404, code: "NOT_FOUND" },
  ConflictError: { status: 409, code: "CONFLICT" },
  ValidationError: { status: 400, code: "VALIDATION_ERROR" },
  DatabaseError: { status: 503, code: "DATABASE_ERROR" },
};

export function isAppError(err: unknown): err is AppError {
  if (err instanceof AppError) return true;
  if (err && typeof err === "object") {
    const candidate = err as { status?: unknown; code?: unknown; name?: unknown; message?: unknown };
    if (
      typeof candidate.status === "number" &&
      candidate.status >= 400 &&
      candidate.status < 600 &&
      typeof candidate.code === "string" &&
      typeof candidate.message === "string"
    ) {
      return true;
    }
    if (typeof candidate.name === "string" && candidate.name in KNOWN_ERROR_STATUS_BY_NAME) {
      return true;
    }
  }
  return false;
}

export function getErrorPayload(err: unknown): {
  status: number;
  body: { error: string; code: string };
} {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: { error: err.message, code: err.code },
    };
  }
  if (err && typeof err === "object") {
    const candidate = err as { status?: unknown; code?: unknown; name?: unknown; message?: unknown };
    if (
      typeof candidate.status === "number" &&
      candidate.status >= 400 &&
      candidate.status < 600 &&
      typeof candidate.code === "string" &&
      typeof candidate.message === "string"
    ) {
      return {
        status: candidate.status,
        body: { error: candidate.message, code: candidate.code },
      };
    }
    if (typeof candidate.name === "string" && candidate.name in KNOWN_ERROR_STATUS_BY_NAME) {
      const mapped = KNOWN_ERROR_STATUS_BY_NAME[candidate.name];
      return {
        status: mapped.status,
        body: {
          error: typeof candidate.message === "string" ? candidate.message : "Đã xảy ra lỗi.",
          code: mapped.code,
        },
      };
    }
  }
  console.error("[TBU CoopHub] Lỗi không xác định:", err);
  return {
    status: 500,
    body: {
      error: "Đã xảy ra lỗi hệ thống phía máy chủ.",
      code: "INTERNAL_ERROR",
    },
  };
}

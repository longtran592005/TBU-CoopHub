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
  console.error("[TBU CoopHub] Lỗi không xác định:", err);
  return {
    status: 500,
    body: {
      error: "Đã xảy ra lỗi hệ thống phía máy chủ.",
      code: "INTERNAL_ERROR",
    },
  };
}

import { Agreement, AgreementStatus, Role, User } from "./types";

interface TransitionRule {
  from: AgreementStatus;
  to: AgreementStatus;
  allowedRoles: Role[];
  label: string;
  requireSameUnitForDonVi?: boolean;
  marksSigned?: boolean;
}

export const TRANSITION_RULES: TransitionRule[] = [
  {
    from: "NHAP",
    to: "DE_XUAT",
    allowedRoles: ["DON_VI", "HTPT", "ADMIN"],
    label: "Gửi đề xuất",
    requireSameUnitForDonVi: true,
  },
  {
    from: "DE_XUAT",
    to: "THAM_DINH",
    allowedRoles: ["HTPT", "ADMIN"],
    label: "Nhận thẩm định",
  },
  {
    from: "DE_XUAT",
    to: "NHAP",
    allowedRoles: ["HTPT", "ADMIN"],
    label: "Trả về bổ sung",
  },
  {
    from: "THAM_DINH",
    to: "HIEU_LUC",
    allowedRoles: ["BGH", "ADMIN"],
    label: "Phê duyệt hiệu lực",
    marksSigned: true,
  },
  {
    from: "THAM_DINH",
    to: "TU_CHOI",
    allowedRoles: ["BGH", "ADMIN"],
    label: "Từ chối",
  },
  {
    from: "THAM_DINH",
    to: "DE_XUAT",
    allowedRoles: ["BGH", "ADMIN"],
    label: "Yêu cầu thẩm định lại",
  },
  {
    from: "HIEU_LUC",
    to: "GIA_HAN",
    allowedRoles: ["DON_VI", "HTPT", "BGH", "ADMIN"],
    label: "Đề nghị gia hạn",
    requireSameUnitForDonVi: true,
  },
  {
    from: "HIEU_LUC",
    to: "HET_HAN",
    allowedRoles: ["HTPT", "BGH", "ADMIN"],
    label: "Chuyển hết hạn",
  },
  {
    from: "GIA_HAN",
    to: "HIEU_LUC",
    allowedRoles: ["BGH", "ADMIN"],
    label: "Duyệt gia hạn",
    marksSigned: true,
  },
  {
    from: "TU_CHOI",
    to: "NHAP",
    allowedRoles: ["DON_VI", "HTPT", "ADMIN"],
    label: "Lập lại đề xuất",
    requireSameUnitForDonVi: true,
  },
];

export function canTransitionAgreement(
  user: User,
  agreement: Agreement,
  targetStatus: AgreementStatus
): { allowed: boolean; reason?: string; rule?: TransitionRule } {
  const rule = TRANSITION_RULES.find(
    (r) => r.from === agreement.status && r.to === targetStatus
  );

  if (!rule) {
    return {
      allowed: false,
      reason: `Không cho phép chuyển trạng thái từ "${agreement.status}" sang "${targetStatus}".`,
    };
  }

  if (!rule.allowedRoles.includes(user.role)) {
    return {
      allowed: false,
      reason: `Vai trò "${user.roleLabel}" không có quyền thực hiện thao tác "${rule.label}".`,
    };
  }

  if (
    rule.requireSameUnitForDonVi &&
    user.role === "DON_VI" &&
    user.unitId !== agreement.unitId
  ) {
    return {
      allowed: false,
      reason: "Cán bộ đơn vị chỉ được thao tác trên thỏa thuận thuộc đơn vị mình.",
    };
  }

  return { allowed: true, rule };
}

export function getAvailableTransitions(user: User, agreement: Agreement) {
  return TRANSITION_RULES.filter(
    (r) => r.from === agreement.status && canTransitionAgreement(user, agreement, r.to).allowed
  );
}

export function canDeleteAgreement(agreement: Agreement): {
  allowed: boolean;
  reason?: string;
} {
  if (agreement.isSigned || agreement.status === "HIEU_LUC" || agreement.status === "GIA_HAN") {
    return {
      allowed: false,
      reason: "Không được xóa hẳn thỏa thuận đã ký hoặc đang hiệu lực theo quy định lưu trữ.",
    };
  }
  return { allowed: true };
}

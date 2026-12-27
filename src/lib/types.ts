export type Role = "ADMIN" | "BGH" | "HTPT" | "DON_VI";

export type AccessLevel = "CONG_KHAI" | "HAN_CHE";

export type PartnerType =
  | "DAI_HOC"
  | "DOANH_NGHIEP"
  | "VIEN_NGHIEN_CUU"
  | "TO_CHUC_QT";

export type PartnerScope = "TRONG_NUOC" | "QUOC_TE";

export type AgreementStatus =
  | "NHAP"
  | "DE_XUAT"
  | "THAM_DINH"
  | "HIEU_LUC"
  | "TU_CHOI"
  | "GIA_HAN"
  | "HET_HAN";

export type CommitmentStage =
  | "CAM_KET"
  | "HOAT_DONG"
  | "KET_QUA"
  | "TAC_DONG";

export type ScoreClassification =
  | "HIEU_QUA"
  | "CAN_THUC_DAY"
  | "KEM_HIEU_QUA"
  | "CHUA_DU_CO_SO";

export interface MajorInfo {
  code: string;
  name: string;
}

export interface Unit {
  id: string;
  code: string;
  name: string;
  shortName: string;
  description: string;
  majors?: MajorInfo[];
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  roleLabel: string;
  unitId: string;
  title: string;
  isDemo: boolean;
}

export interface Partner {
  id: string;
  name: string;
  country: string;
  type: PartnerType;
  scope: PartnerScope;
  unitId: string;
  accessLevel: AccessLevel;
  contactName: string;
  contactEmail: string;
  website?: string;
  notes?: string;
  isDemo: boolean;
  createdAt: string;
}

export interface AgreementVersion {
  id: string;
  agreementId: string;
  version: number;
  fileName: string;
  note: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface Agreement {
  id: string;
  code: string;
  title: string;
  partnerId: string;
  unitId: string;
  accessLevel: AccessLevel;
  status: AgreementStatus;
  signedDate?: string | null;
  expiryDate?: string | null;
  isSigned: boolean;
  version: number;
  summary: string;
  createdBy: string;
  updatedAt: string;
  rowVersion: number;
  versions: AgreementVersion[];
  isDemo: boolean;
}

export interface ReminderLog {
  id: string;
  agreementId: string;
  thresholdDays: 90 | 60 | 30;
  sentAt: string;
  recipientUnitId: string;
  message: string;
}

export interface Commitment {
  id: string;
  agreementId: string;
  partnerId: string;
  unitId: string;
  title: string;
  stage: CommitmentStage;
  targetValue: number;
  achievedValue: number | null;
  unitLabel: string;
  evidenceNote: string;
  verified: boolean;
  verifiedBy?: string;
  updatedAt: string;
  rowVersion: number;
  isDemo: boolean;
}

export interface ScoreWeights {
  execution: number; // Thực hiện (mặc định 40)
  output: number; // Đầu ra (mặc định 25)
  impact: number; // Tác động (mặc định 25)
  continuity: number; // Liên tục (mặc định 10)
}

export interface EvaluationPeriod {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  weights: ScoreWeights;
  isCurrent: boolean;
}

export interface PartnerScoreInput {
  execution: number | null;
  output: number | null;
  impact: number | null;
  continuity: number | null;
}

export interface PartnerScoreResult {
  id: string;
  periodId: string;
  partnerId: string;
  inputs: PartnerScoreInput;
  weightsSnapshot: ScoreWeights;
  totalScore: number | null;
  classification: ScoreClassification;
  classificationLabel: string;
  rationale: string[];
  computedAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  actorUnitId: string;
  action: string;
  entityType: "PARTNER" | "AGREEMENT" | "COMMITMENT" | "SCORING" | "AI" | "SYSTEM" | "REMINDER";
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface ExtractedAgreementDraft {
  partnerName: string;
  agreementCode: string;
  signedDate: string;
  expiryDate: string;
  scope: PartnerScope;
  commitments: string[];
  warnings: string[];
  provider: string;
  confidence: number;
  requiresConfirmation: true;
}

export interface CoopHubStore {
  units: Unit[];
  users: User[];
  partners: Partner[];
  agreements: Agreement[];
  reminders: ReminderLog[];
  commitments: Commitment[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  auditLogs: AuditLog[];
  lastResetAt: string;
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Quản trị hệ thống",
  BGH: "Ban Giám hiệu",
  HTPT: "Phòng KHCN & HTPT",
  DON_VI: "Cán bộ đơn vị",
};

export const PARTNER_TYPE_LABELS: Record<PartnerType, string> = {
  DAI_HOC: "Trường đại học",
  DOANH_NGHIEP: "Doanh nghiệp",
  VIEN_NGHIEN_CUU: "Viện nghiên cứu",
  TO_CHUC_QT: "Tổ chức quốc tế",
};

export const AGREEMENT_STATUS_LABELS: Record<AgreementStatus, string> = {
  NHAP: "Bản nháp",
  DE_XUAT: "Đang đề xuất",
  THAM_DINH: "Đang thẩm định",
  HIEU_LUC: "Đang hiệu lực",
  TU_CHOI: "Từ chối",
  GIA_HAN: "Đề nghị gia hạn",
  HET_HAN: "Hết hạn",
};

export const COMMITMENT_STAGE_LABELS: Record<CommitmentStage, string> = {
  CAM_KET: "Cam kết",
  HOAT_DONG: "Hoạt động",
  KET_QUA: "Kết quả",
  TAC_DONG: "Tác động",
};

export const SCORE_CLASSIFICATION_LABELS: Record<ScoreClassification, string> = {
  HIEU_QUA: "Hiệu quả",
  CAN_THUC_DAY: "Cần thúc đẩy",
  KEM_HIEU_QUA: "Kém hiệu quả",
  CHUA_DU_CO_SO: "Chưa đủ cơ sở",
};

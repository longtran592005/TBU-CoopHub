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

export type RubricLevel = 0 | 40 | 70 | 100;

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
  active?: boolean;
  mustChangePassword?: boolean;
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
  cancelled?: boolean;
  cancelReason?: string;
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
  lastReason?: string;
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

/**
 * 1. Cam kết (liên kết agreement_id)
 */
export interface Commitment {
  id: string;
  agreementId: string;
  partnerId: string;
  unitId: string;
  title: string;
  targetValue: number;
  unitLabel: string;
  cancelled?: boolean;
  cancelReason?: string;
  updatedAt: string;
  rowVersion: number;
  isDemo: boolean;
}

/**
 * 2. Hoạt động (liên kết commitment_id)
 */
export interface Activity {
  id: string;
  commitmentId: string;
  agreementId: string;
  partnerId: string;
  unitId: string;
  title: string;
  activityDate: string; // YYYY-MM-DD — quyết định minh chứng thuộc kỳ nào
  quarter: 1 | 2 | 3 | 4;
  cancelled?: boolean;
  cancelReason?: string;
  createdByUserId: string;
  createdAt: string;
  isDemo: boolean;
}

/**
 * 3. Minh chứng (liên kết activity_id)
 * Ràng buộc: người tải (uploadedByUserId) KHÔNG được tự xác nhận.
 */
export interface Evidence {
  id: string;
  activityId: string;
  commitmentId: string;
  agreementId: string;
  partnerId: string;
  unitId: string;
  title: string;
  fileName: string;
  contributedValue: number; // Giá trị đóng góp cho chỉ tiêu của cam kết cha
  uploadedByUserId: string;
  uploadedByName: string;
  uploadedAt: string;
  verified: boolean;
  verifiedByUserId?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  rowVersion: number;
  isDemo: boolean;
}

/**
 * 4. Đánh giá Đầu ra (Outcomes) — chấm theo mức hoàn thiện sản phẩm, KHÔNG theo % chỉ tiêu
 * 5. Đánh giá Tác động (Impacts) — xét thay đổi cho người học, giảng viên, Nhà trường
 */
export interface RubricEvaluation {
  id: string;
  periodId: string;
  partnerId: string;
  unitId: string;
  dimension: "OUTCOME" | "IMPACT";
  level: RubricLevel;
  reason: string; // Bắt buộc
  evidenceIds: string[]; // Bắt buộc >= 1 minh chứng đã xác nhận
  scoredByUserId: string;
  scoredByName: string;
  scoredByUnitId: string;
  scoredAt: string;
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
  startDate: string; // 12 tháng: YYYY-01-01
  endDate: string; // YYYY-12-31
  weights: ScoreWeights;
  isCurrent: boolean;
  isLocked: boolean;
  lockedAt?: string;
  lockedBy?: string;
  weightsNote: string; // Ghi rõ "Đề xuất, chờ chuyên gia xác nhận"
}

export interface SourceEvidenceRef {
  evidenceId: string;
  title: string;
  fileName: string;
  contributedValue: number;
  unitLabel: string;
  activityTitle: string;
  activityDate: string;
  quarter: 1 | 2 | 3 | 4;
  commitmentTitle: string;
  verifiedByName?: string;
}

export interface CommitmentBreakdown {
  commitmentId: string;
  agreementCode: string;
  title: string;
  targetValue: number;
  verifiedAchieved: number;
  unitLabel: string;
  ratio: number; // min(100, verifiedAchieved / targetValue * 100)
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
  isProvisional: boolean; // true khi kỳ đang chạy (chỉ tính quý đã bắt đầu)
  quartersEvaluated: number; // số quý đã xét (0..4)
  activeQuarters: number; // số quý có hoạt động kèm minh chứng đã xác nhận
  insufficientReason?: string;
  commitmentBreakdowns: CommitmentBreakdown[];
  sourceEvidences: SourceEvidenceRef[];
  outcomeEvaluation?: RubricEvaluation | null;
  impactEvaluation?: RubricEvaluation | null;
  formulaNote: string;
  rationale: string[];
  computedAt: string;
}

export interface PeriodSnapshot {
  periodId: string;
  lockedAt: string;
  lockedBy: string;
  weights: ScoreWeights;
  formulaVersion: string;
  scores: PartnerScoreResult[];
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  actorUnitId: string;
  action: string;
  entityType:
    | "PARTNER"
    | "AGREEMENT"
    | "COMMITMENT"
    | "ACTIVITY"
    | "EVIDENCE"
    | "SCORING"
    | "AI"
    | "SYSTEM"
    | "REMINDER";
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
  activities: Activity[];
  evidences: Evidence[];
  rubricEvaluations: RubricEvaluation[];
  periods: EvaluationPeriod[];
  partnerScores: PartnerScoreResult[];
  periodSnapshots: PeriodSnapshot[];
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

export const SCORE_CLASSIFICATION_LABELS: Record<ScoreClassification, string> = {
  HIEU_QUA: "Hiệu quả",
  CAN_THUC_DAY: "Cần thúc đẩy",
  KEM_HIEU_QUA: "Kém hiệu quả",
  CHUA_DU_CO_SO: "Chưa đủ cơ sở",
};

export const OUTCOME_RUBRIC: Array<{
  level: RubricLevel;
  label: string;
  description: string;
}> = [
  {
    level: 0,
    label: "Chưa có sản phẩm",
    description: "Chưa hình thành sản phẩm đầu ra nào theo cam kết.",
  },
  {
    level: 40,
    label: "Bản nháp / kế hoạch",
    description: "Đã có đề cương, dự thảo hoặc kế hoạch triển khai kèm minh chứng.",
  },
  {
    level: 70,
    label: "Sản phẩm đã hoàn thành",
    description: "Sản phẩm/tài liệu/chương trình đã hoàn thiện nhưng chưa nghiệm thu đưa vào sử dụng.",
  },
  {
    level: 100,
    label: "Đã nghiệm thu và được sử dụng",
    description: "Sản phẩm đã được nghiệm thu chính thức và đưa vào áp dụng thực tế.",
  },
];

export const IMPACT_RUBRIC: Array<{
  level: RubricLevel;
  label: string;
  description: string;
}> = [
  {
    level: 0,
    label: "Chưa có tác động",
    description: "Chưa ghi nhận thay đổi thực tế cho người học, giảng viên hoặc Nhà trường.",
  },
  {
    level: 40,
    label: "Tác động bước đầu",
    description: "Tạo kết nối, nhận diện hoặc thử nghiệm nội bộ ở phạm vi nhỏ.",
  },
  {
    level: 70,
    label: "Tác động tích cực rõ ràng",
    description: "Mang lại cải thiện cụ thể cho người học, giảng viên hoặc hoạt động đơn vị có minh chứng xác nhận.",
  },
  {
    level: 100,
    label: "Tác động bền vững & đo được",
    description: "Tạo giá trị thực chất, bền vững và đo lường được cho người học, giảng viên hoặc Nhà trường (không bắt buộc trích dẫn quốc tế).",
  },
];

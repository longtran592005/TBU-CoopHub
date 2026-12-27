export interface Migration {
  version: string;
  description: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: "001_initial_relational_schema",
    description: "Tạo các bảng quan hệ chuẩn theo docs/schema.sql (thay thế coophub_state)",
    sql: `
      CREATE TABLE IF NOT EXISTS units (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        majors JSONB NOT NULL DEFAULT '[]'::jsonb
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        full_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('ADMIN', 'BGH', 'HTPT', 'DON_VI')),
        unit_id TEXT NOT NULL REFERENCES units(id),
        title TEXT NOT NULL DEFAULT '',
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS partners (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        country TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('DAI_HOC', 'DOANH_NGHIEP', 'VIEN_NGHIEN_CUU', 'TO_CHUC_QT')),
        scope TEXT NOT NULL CHECK (scope IN ('TRONG_NUOC', 'QUOC_TE')),
        unit_id TEXT NOT NULL REFERENCES units(id),
        access_level TEXT NOT NULL CHECK (access_level IN ('CONG_KHAI', 'HAN_CHE')),
        contact_name TEXT NOT NULL DEFAULT '',
        contact_email TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        is_demo BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS agreements (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        partner_id TEXT NOT NULL REFERENCES partners(id),
        unit_id TEXT NOT NULL REFERENCES units(id),
        access_level TEXT NOT NULL CHECK (access_level IN ('CONG_KHAI', 'HAN_CHE')),
        status TEXT NOT NULL CHECK (status IN ('NHAP', 'DE_XUAT', 'THAM_DINH', 'HIEU_LUC', 'TU_CHOI', 'GIA_HAN', 'HET_HAN')),
        signed_date DATE,
        expiry_date DATE,
        is_signed BOOLEAN NOT NULL DEFAULT FALSE,
        version INTEGER NOT NULL DEFAULT 1,
        row_version INTEGER NOT NULL DEFAULT 1,
        summary TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL REFERENCES users(id),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        is_demo BOOLEAN NOT NULL DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS agreement_versions (
        id TEXT PRIMARY KEY,
        agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        file_name TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        uploaded_by TEXT NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
        threshold_days INTEGER NOT NULL CHECK (threshold_days IN (90, 60, 30)),
        sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        recipient_unit_id TEXT NOT NULL REFERENCES units(id),
        message TEXT NOT NULL,
        UNIQUE (agreement_id, threshold_days)
      );

      CREATE TABLE IF NOT EXISTS commitments (
        id TEXT PRIMARY KEY,
        agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
        partner_id TEXT NOT NULL REFERENCES partners(id),
        unit_id TEXT NOT NULL REFERENCES units(id),
        title TEXT NOT NULL,
        stage TEXT NOT NULL CHECK (stage IN ('CAM_KET', 'HOAT_DONG', 'KET_QUA', 'TAC_DONG')),
        target_value NUMERIC NOT NULL,
        achieved_value NUMERIC,
        unit_label TEXT NOT NULL,
        evidence_note TEXT NOT NULL DEFAULT '',
        verified BOOLEAN NOT NULL DEFAULT FALSE,
        verified_by TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        row_version INTEGER NOT NULL DEFAULT 1,
        is_demo BOOLEAN NOT NULL DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS evaluation_periods (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        weight_execution INTEGER NOT NULL,
        weight_output INTEGER NOT NULL,
        weight_impact INTEGER NOT NULL,
        weight_continuity INTEGER NOT NULL,
        is_current BOOLEAN NOT NULL DEFAULT FALSE,
        CHECK (weight_execution + weight_output + weight_impact + weight_continuity = 100)
      );

      CREATE TABLE IF NOT EXISTS partner_scores (
        id TEXT PRIMARY KEY,
        period_id TEXT NOT NULL REFERENCES evaluation_periods(id) ON DELETE CASCADE,
        partner_id TEXT NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
        score_execution NUMERIC,
        score_output NUMERIC,
        score_impact NUMERIC,
        score_continuity NUMERIC,
        weights_snapshot JSONB NOT NULL,
        total_score NUMERIC,
        classification TEXT NOT NULL CHECK (classification IN ('HIEU_QUA', 'CAN_THUC_DAY', 'KEM_HIEU_QUA', 'CHUA_DU_CO_SO')),
        classification_label TEXT NOT NULL,
        rationale JSONB NOT NULL DEFAULT '[]'::jsonb,
        computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (period_id, partner_id)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        actor_name TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        actor_unit_id TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS system_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_partners_unit_access ON partners(unit_id, access_level);
      CREATE INDEX IF NOT EXISTS idx_agreements_unit_access ON agreements(unit_id, access_level);
      CREATE INDEX IF NOT EXISTS idx_agreements_status_expiry ON agreements(status, expiry_date);
      CREATE INDEX IF NOT EXISTS idx_commitments_agreement ON commitments(agreement_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    `,
  },
  {
    version: "002_drop_legacy_coophub_state",
    description: "Gỡ bỏ bảng JSON đơn cũ coophub_state sau khi chuyển sang bảng quan hệ",
    sql: `DROP TABLE IF EXISTS coophub_state;`,
  },
  {
    version: "003_login_rate_limits",
    description: "Thêm bảng lưu giới hạn số lần đăng nhập sai (phù hợp serverless Vercel)",
    sql: `
      CREATE TABLE IF NOT EXISTS login_rate_limits (
        rate_key TEXT PRIMARY KEY,
        attempts INTEGER NOT NULL DEFAULT 0,
        window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        locked_until TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_login_rate_limits_locked ON login_rate_limits(locked_until);
    `,
  },
  {
    version: "004_linked_evaluation_chain",
    description: "Thêm bảng activities, evidences, rubric_evaluations, period_snapshots và khóa kỳ evaluation_periods.is_locked",
    sql: `
      ALTER TABLE commitments DROP COLUMN IF EXISTS stage;
      ALTER TABLE commitments DROP COLUMN IF EXISTS achieved_value;
      ALTER TABLE commitments DROP COLUMN IF EXISTS evidence_note;
      ALTER TABLE commitments DROP COLUMN IF EXISTS verified;
      ALTER TABLE commitments DROP COLUMN IF EXISTS verified_by;

      ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ;
      ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS locked_by TEXT;
      ALTER TABLE evaluation_periods ADD COLUMN IF NOT EXISTS weights_note TEXT NOT NULL DEFAULT 'Đề xuất, chờ chuyên gia xác nhận';

      CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY,
        commitment_id TEXT NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
        agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
        partner_id TEXT NOT NULL REFERENCES partners(id),
        unit_id TEXT NOT NULL REFERENCES units(id),
        title TEXT NOT NULL,
        activity_date DATE NOT NULL,
        quarter INTEGER NOT NULL CHECK (quarter BETWEEN 1 AND 4),
        created_by_user_id TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        is_demo BOOLEAN NOT NULL DEFAULT TRUE
      );

      CREATE TABLE IF NOT EXISTS evidences (
        id TEXT PRIMARY KEY,
        activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
        commitment_id TEXT NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
        agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
        partner_id TEXT NOT NULL REFERENCES partners(id),
        unit_id TEXT NOT NULL REFERENCES units(id),
        title TEXT NOT NULL,
        file_name TEXT NOT NULL,
        contributed_value NUMERIC NOT NULL CHECK (contributed_value >= 0),
        uploaded_by_user_id TEXT NOT NULL REFERENCES users(id),
        uploaded_by_name TEXT NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        verified BOOLEAN NOT NULL DEFAULT FALSE,
        verified_by_user_id TEXT REFERENCES users(id),
        verified_by_name TEXT,
        verified_at TIMESTAMPTZ,
        row_version INTEGER NOT NULL DEFAULT 1,
        is_demo BOOLEAN NOT NULL DEFAULT TRUE,
        CHECK (verified = FALSE OR verified_by_user_id IS NULL OR verified_by_user_id <> uploaded_by_user_id)
      );

      CREATE TABLE IF NOT EXISTS rubric_evaluations (
        id TEXT PRIMARY KEY,
        period_id TEXT NOT NULL REFERENCES evaluation_periods(id) ON DELETE CASCADE,
        partner_id TEXT NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
        unit_id TEXT NOT NULL REFERENCES units(id),
        dimension TEXT NOT NULL CHECK (dimension IN ('OUTCOME', 'IMPACT')),
        level INTEGER NOT NULL CHECK (level IN (0, 40, 70, 100)),
        reason TEXT NOT NULL CHECK (LENGTH(TRIM(reason)) > 0),
        evidence_ids JSONB NOT NULL,
        scored_by_user_id TEXT NOT NULL REFERENCES users(id),
        scored_by_name TEXT NOT NULL,
        scored_by_unit_id TEXT NOT NULL REFERENCES units(id),
        scored_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (period_id, partner_id, dimension)
      );

      CREATE TABLE IF NOT EXISTS period_snapshots (
        period_id TEXT PRIMARY KEY REFERENCES evaluation_periods(id) ON DELETE CASCADE,
        locked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        locked_by TEXT NOT NULL,
        weights JSONB NOT NULL,
        formula_version TEXT NOT NULL,
        scores JSONB NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_activities_commitment ON activities(commitment_id);
      CREATE INDEX IF NOT EXISTS idx_activities_date ON activities(activity_date);
      CREATE INDEX IF NOT EXISTS idx_evidences_activity ON evidences(activity_id);
    `,
  },
  {
    version: "005_private_evidence_files",
    description: "Thêm bảng lưu trữ tệp minh chứng riêng tư (PDF/ảnh <= 5MB) không public URL",
    sql: `
      CREATE TABLE IF NOT EXISTS evidence_files (
        evidence_id TEXT PRIMARY KEY REFERENCES evidences(id) ON DELETE CASCADE,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        content BYTEA NOT NULL,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `,
  },
  {
    version: "006_users_must_change_password",
    description: "Thêm cờ bắt buộc đổi mật khẩu ở lần đăng nhập đầu cho bảng users",
    sql: `
      ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
    `,
  },
  {
    version: "007_scholarship_funds",
    description: "Lưu trữ bảng Quỹ & Học bổng trên DB (không lưu dữ liệu cá nhân sinh viên)",
    sql: `
      CREATE TABLE IF NOT EXISTS scholarship_funds (
        id TEXT PRIMARY KEY,
        partner_id TEXT NOT NULL REFERENCES partners(id) ON DELETE RESTRICT,
        agreement_id TEXT NOT NULL REFERENCES agreements(id) ON DELETE RESTRICT,
        source_name TEXT NOT NULL,
        year INTEGER NOT NULL,
        committed_amount_vnd NUMERIC(18, 0) NOT NULL DEFAULT 0,
        disbursed_amount_vnd NUMERIC(18, 0) NOT NULL DEFAULT 0,
        recipient_count INTEGER NOT NULL DEFAULT 0,
        purpose TEXT NOT NULL,
        is_demo BOOLEAN NOT NULL DEFAULT FALSE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_funds_agreement ON scholarship_funds(agreement_id);
    `,
  },
  {
    version: "008_commitment_activity_cancel",
    description: "Thêm cột cancelled và cancel_reason cho commitments và activities",
    sql: `
      ALTER TABLE commitments ADD COLUMN IF NOT EXISTS cancelled BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE commitments ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
      ALTER TABLE activities ADD COLUMN IF NOT EXISTS cancelled BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE activities ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
    `,
  },
];

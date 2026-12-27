-- Schema PostgreSQL chuẩn cho TBU CoopHub (sẵn sàng triển khai trên Neon / Vercel Postgres / Supabase)
-- Ý tưởng cốt lõi: đo chuỗi Cam kết -> Hoạt động -> Kết quả -> Tác động

CREATE TABLE units (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'BGH', 'HTPT', 'DON_VI')),
  unit_id TEXT NOT NULL REFERENCES units(id),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE partners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('DAI_HOC', 'DOANH_NGHIEP', 'VIEN_NGHIEN_CUU', 'TO_CHUC_QT')),
  scope TEXT NOT NULL CHECK (scope IN ('TRONG_NUOC', 'QUOC_TE')),
  unit_id TEXT NOT NULL REFERENCES units(id),
  access_level TEXT NOT NULL CHECK (access_level IN ('CONG_KHAI', 'HAN_CHE')),
  contact_email TEXT,
  contact_name TEXT,
  website TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agreements (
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
  summary TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agreement_versions (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES agreements(id),
  version INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  file_url TEXT,
  checksum TEXT,
  note TEXT,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES agreements(id),
  threshold_days INTEGER NOT NULL CHECK (threshold_days IN (90, 60, 30)),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recipient_role TEXT NOT NULL,
  UNIQUE (agreement_id, threshold_days)
);

CREATE TABLE commitments (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES agreements(id),
  unit_id TEXT NOT NULL REFERENCES units(id),
  title TEXT NOT NULL,
  stage TEXT NOT NULL CHECK (stage IN ('CAM_KET', 'HOAT_DONG', 'KET_QUA', 'TAC_DONG')),
  target_value NUMERIC NOT NULL,
  achieved_value NUMERIC,
  unit_label TEXT NOT NULL,
  evidence_note TEXT,
  verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_by TEXT REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE evaluation_periods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  weight_execution INTEGER NOT NULL,
  weight_output INTEGER NOT NULL,
  weight_impact INTEGER NOT NULL,
  weight_continuity INTEGER NOT NULL,
  CHECK (weight_execution + weight_output + weight_impact + weight_continuity = 100)
);

CREATE TABLE partner_scores (
  id TEXT PRIMARY KEY,
  period_id TEXT NOT NULL REFERENCES evaluation_periods(id),
  partner_id TEXT NOT NULL REFERENCES partners(id),
  score_execution NUMERIC,
  score_output NUMERIC,
  score_impact NUMERIC,
  score_continuity NUMERIC,
  total_score NUMERIC,
  classification TEXT NOT NULL,
  rationale TEXT NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (period_id, partner_id)
);

CREATE TABLE audit_logs (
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

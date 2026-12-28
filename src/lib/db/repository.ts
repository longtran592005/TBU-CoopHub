import { Pool, PoolClient } from "@neondatabase/serverless";
import { createDemoStore, getDemoUserPasswordFromEnv } from "../demo-data";
import { ConflictError, DatabaseError, ForbiddenError, isAppError, ValidationError } from "../errors";
import {
  deletePrivateEvidenceFileMemory,
  listAllPrivateEvidenceFiles,
  restorePrivateEvidenceFiles,
  savePrivateEvidenceFileMemory,
  StoredEvidenceFile,
} from "../file-storage";
import { getQuarterFromDate } from "../format";
import { ScholarshipFund } from "../funds";
import { listFunds, replaceAllFunds } from "../funds-store";
import { hashPassword } from "../password";
import { computePartnerScoreFromChain, validateWeights } from "../scoring";
import {
  Activity,
  Agreement,
  AgreementStatus,
  AuditLog,
  Commitment,
  CoopHubStore,
  EvaluationPeriod,
  Evidence,
  Partner,
  PartnerScoreResult,
  PeriodSnapshot,
  ReminderLog,
  ROLE_LABELS,
  Role,
  RubricEvaluation,
  RubricLevel,
  ScoreWeights,
  Unit,
  User,
} from "../types";
import { MIGRATIONS } from "./migrations";

export interface UserWithPassword extends User {
  passwordHash: string;
}

export interface BackupEvidenceFile {
  evidenceId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  contentBase64: string;
}

export interface RestoreBackupResult {
  units: number;
  users: number;
  partners: number;
  agreements: number;
  commitments: number;
  activities: number;
  evidences: number;
  rubricEvaluations: number;
  periods: number;
  funds: number;
  evidenceFiles: number;
}

export function validateBackupIntegrity(params: {
  data: CoopHubStore;
  funds: ScholarshipFund[];
  evidenceFiles: BackupEvidenceFile[];
}): void {
  const { data, funds, evidenceFiles } = params;
  if (!data || typeof data !== "object") {
    throw new ValidationError("Bản sao lưu thiếu đối tượng dữ liệu nghiệp vụ (data).");
  }
  const requiredTables: Array<keyof CoopHubStore> = [
    "units",
    "users",
    "partners",
    "agreements",
    "commitments",
    "activities",
    "evidences",
    "periods",
  ];
  for (const key of requiredTables) {
    if (!Array.isArray(data[key])) {
      throw new ValidationError(`Bản sao lưu thiếu bảng bắt buộc: ${String(key)}.`);
    }
  }
  if (!Array.isArray(funds)) {
    throw new ValidationError("Bản sao lưu thiếu bảng bắt buộc: funds.");
  }
  if (!Array.isArray(evidenceFiles)) {
    throw new ValidationError("Bản sao lưu thiếu bảng bắt buộc: evidenceFiles.");
  }

  const fileMap = new Map<string, BackupEvidenceFile>();
  for (const f of evidenceFiles) {
    if (!f || !f.evidenceId || !f.contentBase64 || f.contentBase64.trim().length === 0) {
      throw new ValidationError(
        `Tệp minh chứng trong bản sao lưu bị rỗng hoặc thiếu mã: ${f?.evidenceId || "(trống)"}.`
      );
    }
    fileMap.set(f.evidenceId, f);
  }

  const missingIds: string[] = [];
  for (const ev of data.evidences) {
    if (!fileMap.has(ev.id)) {
      missingIds.push(ev.id);
    }
  }
  if (missingIds.length > 0) {
    throw new ValidationError(
      `Bản sao lưu thiếu tệp minh chứng cho các mã: ${missingIds.slice(0, 5).join(", ")}${
        missingIds.length > 5 ? ` (và ${missingIds.length - 5} tệp khác)` : ""
      }. Đã hủy khôi phục trước khi xóa dữ liệu.`
    );
  }
}

export interface RateLimitStatus {
  allowed: boolean;
  attempts: number;
  retryAfterSeconds: number;
}

export interface CoopHubRepository {
  readonly mode: "neon-postgres" | "memory-relational";
  findUserById(id: string): Promise<User | null>;
  findUserByEmailWithPassword(email: string): Promise<UserWithPassword | null>;
  updateUserPasswordHash(userId: string, passwordHash: string): Promise<void>;
  createUser(user: User, passwordHash: string, log: AuditLog): Promise<User>;
  updateUserAdmin(
    params: {
      id: string;
      fullName?: string;
      title?: string;
      role?: Role;
      unitId?: string;
      active?: boolean;
      mustChangePassword?: boolean;
    },
    log: AuditLog
  ): Promise<User>;
  resetUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
    log: AuditLog
  ): Promise<void>;
  changeOwnPassword(id: string, newPasswordHash: string, log: AuditLog): Promise<User>;
  createUnit(unit: Unit, log: AuditLog): Promise<Unit>;
  updateUnit(unit: Unit, log: AuditLog): Promise<Unit>;
  checkLoginRateLimit(key: string, maxAttempts: number, windowMs: number): Promise<RateLimitStatus>;
  recordFailedLogin(key: string, maxAttempts: number, windowMs: number): Promise<RateLimitStatus>;
  clearLoginRateLimit(key: string): Promise<void>;
  listAllState(): Promise<CoopHubStore>;
  createPartner(partner: Partner, log: AuditLog): Promise<Partner>;
  createAgreement(agreement: Agreement, log: AuditLog): Promise<Agreement>;
  updateAgreementWithLock(params: {
    id: string;
    expectedRowVersion: number;
    nextStatus?: AgreementStatus;
    marksSigned?: boolean;
    newVersionFile?: { fileName: string; note: string; uploadedBy: string };
    log: AuditLog;
  }): Promise<Agreement>;
  deleteAgreement(id: string, log: AuditLog): Promise<void>;
  createCommitment(commitment: Commitment, log: AuditLog): Promise<Commitment>;
  updateCommitment(
    params: {
      id: string;
      title?: string;
      targetValue?: number;
      unitLabel?: string;
      cancelled?: boolean;
      cancelReason?: string;
    },
    log: AuditLog
  ): Promise<{ commitment: Commitment; partnerScores: PartnerScoreResult[] }>;
  createActivity(activity: Activity, log: AuditLog): Promise<Activity>;
  updateActivity(
    params: {
      id: string;
      title?: string;
      activityDate?: string;
      cancelled?: boolean;
      cancelReason?: string;
    },
    log: AuditLog
  ): Promise<{ activity: Activity; partnerScores: PartnerScoreResult[] }>;
  createEvidence(evidence: Evidence, log: AuditLog): Promise<Evidence>;
  createEvidenceWithFile(
    evidence: Evidence,
    file: StoredEvidenceFile,
    log: AuditLog,
    persistFileOverride?: (file: StoredEvidenceFile) => Promise<void>
  ): Promise<Evidence>;
  verifyEvidenceWithSoD(params: {
    evidenceId: string;
    expectedRowVersion: number;
    verified: boolean;
    actor: User;
    log: AuditLog;
  }): Promise<{ evidence: Evidence; partnerScores: PartnerScoreResult[] }>;
  saveRubricEvaluation(params: {
    periodId: string;
    partnerId: string;
    dimension: "OUTCOME" | "IMPACT";
    level: RubricLevel;
    reason: string;
    evidenceIds: string[];
    actor: User;
    log: AuditLog;
  }): Promise<{ evaluation: RubricEvaluation; partnerScores: PartnerScoreResult[] }>;
  updatePeriodWeights(
    periodId: string,
    weights: ScoreWeights,
    log: AuditLog
  ): Promise<{ period: EvaluationPeriod; partnerScores: PartnerScoreResult[] }>;
  lockPeriod(periodId: string, actor: User, log: AuditLog): Promise<PeriodSnapshot>;
  saveReminders(logs: ReminderLog[], auditLog?: AuditLog): Promise<ReminderLog[]>;
  appendAuditLog(log: AuditLog): Promise<void>;
  resetDemoData(actor: User): Promise<string>;
  restoreFullBackup(params: {
    data: CoopHubStore;
    funds: ScholarshipFund[];
    evidenceFiles: BackupEvidenceFile[];
    actor: User;
    /** Chỉ dùng trong test nội bộ để kiểm chứng rollback, KHÔNG nhận từ HTTP API công khai */
    __testFailOnStep?: "AFTER_AGREEMENTS" | "ON_EVIDENCE_FILE";
  }): Promise<RestoreBackupResult>;
}

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

export function getStorageMode(): "neon-postgres" | "memory-relational" {
  return getDatabaseUrl() ? "neon-postgres" : "memory-relational";
}

function findPeriodForDate(periods: EvaluationPeriod[], dateStr: string): EvaluationPeriod | undefined {
  return periods.find((p) => dateStr >= p.startDate && dateStr <= p.endDate);
}

function recomputeScoresForPeriod(store: CoopHubStore, period: EvaluationPeriod): PartnerScoreResult[] {
  const computed = store.partners.map((p) =>
    computePartnerScoreFromChain({
      partnerId: p.id,
      period,
      agreements: store.agreements,
      commitments: store.commitments,
      activities: store.activities,
      evidences: store.evidences,
      rubricEvaluations: store.rubricEvaluations,
    })
  );
  store.partnerScores = [
    ...store.partnerScores.filter((s) => s.periodId !== period.id),
    ...computed,
  ];
  return computed;
}

function isoDateOnly(v: unknown): string | null {
  if (!v) return null;
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return null;
}

function isoDateTime(v: unknown): string {
  if (typeof v === "string") return v;
  if (v instanceof Date) return v.toISOString();
  return new Date().toISOString();
}

declare global {
  // eslint-disable-next-line no-var
  var __tbuNeonPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __tbuNeonMigrated: boolean | undefined;
  // eslint-disable-next-line no-var
  var __tbuMemoryRepo: MemoryRelationalRepository | undefined;
}

function getPool(): Pool {
  const url = getDatabaseUrl();
  if (!url) {
    throw new DatabaseError("Thiếu biến môi trường DATABASE_URL trên máy chủ.");
  }
  if (!globalThis.__tbuNeonPool) {
    globalThis.__tbuNeonPool = new Pool({ connectionString: url });
  }
  return globalThis.__tbuNeonPool;
}

async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (isAppError(err)) {
      throw err;
    }
    console.error("[TBU CoopHub][Neon Transaction Error]:", err);
    throw new DatabaseError(
      "Không thể hoàn tất giao dịch trên cơ sở dữ liệu Neon. Mọi thay đổi đã được hoàn tác."
    );
  } finally {
    client.release();
  }
}

async function insertAuditLogTx(client: PoolClient, log: AuditLog): Promise<void> {
  await client.query(
    `INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, actor_unit_id, action, entity_type, entity_id, summary, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      log.id,
      log.actorId,
      log.actorName,
      log.actorRole,
      log.actorUnitId,
      log.action,
      log.entityType,
      log.entityId,
      log.summary,
      log.createdAt,
    ]
  );
}

/* ============================================================
 * NEON POSTGRES RELATIONAL REPOSITORY
 * ============================================================ */

class NeonRelationalRepository implements CoopHubRepository {
  readonly mode = "neon-postgres" as const;

  private async ensureMigratedAndSeeded(): Promise<void> {
    if (globalThis.__tbuNeonMigrated) return;

    await withTransaction(async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      const appliedRes = await client.query<{ version: string }>(
        "SELECT version FROM schema_migrations"
      );
      const applied = new Set(appliedRes.rows.map((r) => r.version));

      for (const mig of MIGRATIONS) {
        if (!applied.has(mig.version)) {
          await client.query(mig.sql);
          await client.query(
            "INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING",
            [mig.version]
          );
        }
      }

      const unitCountRes = await client.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM units"
      );
      if (Number(unitCountRes.rows[0]?.count || 0) === 0) {
        await this.seedDemoTx(client);
      }
    });

    globalThis.__tbuNeonMigrated = true;
  }

  private async seedDemoTx(client: PoolClient): Promise<void> {
    const seed = createDemoStore();
    for (const u of seed.units) {
      await client.query(
        `INSERT INTO units (id, code, name, short_name, description, majors)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT (id) DO NOTHING`,
        [u.id, u.code, u.name, u.shortName, u.description, JSON.stringify(u.majors || [])]
      );
    }
    for (const usr of seed.users) {
      const envPass = getDemoUserPasswordFromEnv(usr.id);
      const passwordHash = envPass ? await hashPassword(envPass) : "LOCKED_NO_ENV_PASSWORD";
      await client.query(
        `INSERT INTO users (id, email, full_name, password_hash, role, unit_id, title, is_demo, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE) ON CONFLICT (id) DO NOTHING`,
        [usr.id, usr.email, usr.fullName, passwordHash, usr.role, usr.unitId, usr.title, usr.isDemo]
      );
    }
    for (const p of seed.partners) {
      await client.query(
        `INSERT INTO partners (id, name, country, type, scope, unit_id, access_level, contact_name, contact_email, website, notes, is_demo, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
        [p.id, p.name, p.country, p.type, p.scope, p.unitId, p.accessLevel, p.contactName, p.contactEmail, p.website || "", p.notes || "", p.isDemo, p.createdAt]
      );
    }
    for (const ag of seed.agreements) {
      await client.query(
        `INSERT INTO agreements (id, code, title, partner_id, unit_id, access_level, status, signed_date, expiry_date, is_signed, version, row_version, summary, created_by, updated_at, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT (id) DO NOTHING`,
        [ag.id, ag.code, ag.title, ag.partnerId, ag.unitId, ag.accessLevel, ag.status, ag.signedDate || null, ag.expiryDate || null, ag.isSigned, ag.version, ag.rowVersion, ag.summary, ag.createdBy, ag.updatedAt, ag.isDemo]
      );
      for (const v of ag.versions) {
        await client.query(
          `INSERT INTO agreement_versions (id, agreement_id, version, file_name, note, uploaded_by, uploaded_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
          [v.id, v.agreementId, v.version, v.fileName, v.note, v.uploadedBy, v.uploadedAt]
        );
      }
    }
    for (const cm of seed.commitments) {
      await client.query(
        `INSERT INTO commitments (id, agreement_id, partner_id, unit_id, title, target_value, unit_label, updated_at, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [cm.id, cm.agreementId, cm.partnerId, cm.unitId, cm.title, cm.targetValue, cm.unitLabel, cm.updatedAt, cm.rowVersion, cm.isDemo]
      );
    }
    for (const act of seed.activities) {
      await client.query(
        `INSERT INTO activities (id, commitment_id, agreement_id, partner_id, unit_id, title, activity_date, quarter, created_by_user_id, created_at, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
        [act.id, act.commitmentId, act.agreementId, act.partnerId, act.unitId, act.title, act.activityDate, act.quarter, act.createdByUserId, act.createdAt, act.isDemo]
      );
    }
    for (const ev of seed.evidences) {
      await client.query(
        `INSERT INTO evidences (id, activity_id, commitment_id, agreement_id, partner_id, unit_id, title, file_name, contributed_value, uploaded_by_user_id, uploaded_by_name, uploaded_at, verified, verified_by_user_id, verified_by_name, verified_at, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) ON CONFLICT (id) DO NOTHING`,
        [ev.id, ev.activityId, ev.commitmentId, ev.agreementId, ev.partnerId, ev.unitId, ev.title, ev.fileName, ev.contributedValue, ev.uploadedByUserId, ev.uploadedByName, ev.uploadedAt, ev.verified, ev.verifiedByUserId || null, ev.verifiedByName || null, ev.verifiedAt || null, ev.rowVersion, ev.isDemo]
      );
    }
    for (const per of seed.periods) {
      await client.query(
        `INSERT INTO evaluation_periods (id, name, start_date, end_date, weight_execution, weight_output, weight_impact, weight_continuity, is_current, is_locked, locked_at, locked_by, weights_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (id) DO NOTHING`,
        [per.id, per.name, per.startDate, per.endDate, per.weights.execution, per.weights.output, per.weights.impact, per.weights.continuity, per.isCurrent, per.isLocked, per.lockedAt || null, per.lockedBy || null, per.weightsNote]
      );
    }
    for (const rb of seed.rubricEvaluations) {
      await client.query(
        `INSERT INTO rubric_evaluations (id, period_id, partner_id, unit_id, dimension, level, reason, evidence_ids, scored_by_user_id, scored_by_name, scored_by_unit_id, scored_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12) ON CONFLICT (id) DO NOTHING`,
        [rb.id, rb.periodId, rb.partnerId, rb.unitId, rb.dimension, rb.level, rb.reason, JSON.stringify(rb.evidenceIds), rb.scoredByUserId, rb.scoredByName, rb.scoredByUnitId, rb.scoredAt]
      );
    }
    for (const snap of seed.periodSnapshots) {
      await client.query(
        `INSERT INTO period_snapshots (period_id, locked_at, locked_by, weights, formula_version, scores)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb) ON CONFLICT (period_id) DO NOTHING`,
        [snap.periodId, snap.lockedAt, snap.lockedBy, JSON.stringify(snap.weights), snap.formulaVersion, JSON.stringify(snap.scores)]
      );
    }
    for (const log of seed.auditLogs) {
      await insertAuditLogTx(client, log);
    }
    await client.query(
      `INSERT INTO system_meta (key, value, updated_at)
       VALUES ('last_reset_at', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [seed.lastResetAt]
    );
  }

  private mapUserRow(row: Record<string, unknown>): User {
    const role = row.role as Role;
    return {
      id: String(row.id),
      email: String(row.email),
      fullName: String(row.full_name),
      role,
      roleLabel: ROLE_LABELS[role] || role,
      unitId: String(row.unit_id),
      title: String(row.title || ""),
      isDemo: Boolean(row.is_demo),
      active: row.active === undefined ? true : Boolean(row.active),
      mustChangePassword: Boolean(row.must_change_password),
    };
  }

  async findUserById(id: string): Promise<User | null> {
    await this.ensureMigratedAndSeeded();
    const res = await getPool().query(
      "SELECT id, email, full_name, role, unit_id, title, is_demo, active, must_change_password FROM users WHERE id = $1 AND active = TRUE LIMIT 1",
      [id]
    );
    return res.rows.length ? this.mapUserRow(res.rows[0]) : null;
  }

  async findUserByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
    await this.ensureMigratedAndSeeded();
    const normalized = email.trim().toLowerCase();
    const res = await getPool().query(
      "SELECT id, email, full_name, password_hash, role, unit_id, title, is_demo, active, must_change_password FROM users WHERE LOWER(email) = $1 LIMIT 1",
      [normalized]
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    if (row.active === false) {
      return null;
    }
    const userId = String(row.id);
    let passwordHash = String(row.password_hash || "");
    if (Boolean(row.is_demo) && (!passwordHash || passwordHash === "LOCKED_NO_ENV_PASSWORD")) {
      const envPass = getDemoUserPasswordFromEnv(userId);
      if (envPass) {
        passwordHash = await hashPassword(envPass);
        await this.updateUserPasswordHash(userId, passwordHash);
      }
    }
    return { ...this.mapUserRow(row), passwordHash };
  }

  async updateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.ensureMigratedAndSeeded();
    await withTransaction(async (client) => {
      await client.query("UPDATE users SET password_hash = $1 WHERE id = $2", [passwordHash, userId]);
    });
  }

  async createUser(user: User, passwordHash: string, log: AuditLog): Promise<User> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const dup = await client.query("SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1", [user.email]);
      if (dup.rows.length > 0) {
        throw new ConflictError("Email này đã tồn tại trong hệ thống.");
      }
      await client.query(
        `INSERT INTO users (id, email, full_name, password_hash, role, unit_id, title, is_demo, active, must_change_password)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          user.id,
          user.email.trim().toLowerCase(),
          user.fullName,
          passwordHash,
          user.role,
          user.unitId,
          user.title,
          user.isDemo,
          user.active !== false,
          Boolean(user.mustChangePassword),
        ]
      );
      await insertAuditLogTx(client, log);
      return user;
    });
  }

  async updateUserAdmin(
    params: {
      id: string;
      fullName?: string;
      title?: string;
      role?: Role;
      unitId?: string;
      active?: boolean;
      mustChangePassword?: boolean;
    },
    log: AuditLog
  ): Promise<User> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const cur = await client.query("SELECT * FROM users WHERE id = $1 FOR UPDATE", [params.id]);
      if (cur.rows.length === 0) throw new ValidationError("Không tìm thấy người dùng.");
      const r = cur.rows[0];
      const next = await client.query(
        `UPDATE users
         SET full_name=$1, title=$2, role=$3, unit_id=$4, active=$5, must_change_password=$6
         WHERE id=$7
         RETURNING id, email, full_name, role, unit_id, title, is_demo, active, must_change_password`,
        [
          params.fullName ?? r.full_name,
          params.title ?? r.title,
          params.role ?? r.role,
          params.unitId ?? r.unit_id,
          params.active !== undefined ? params.active : r.active,
          params.mustChangePassword !== undefined ? params.mustChangePassword : r.must_change_password,
          params.id,
        ]
      );
      await insertAuditLogTx(client, log);
      return this.mapUserRow(next.rows[0]);
    });
  }

  async resetUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
    log: AuditLog
  ): Promise<void> {
    await this.ensureMigratedAndSeeded();
    await withTransaction(async (client) => {
      const res = await client.query(
        `UPDATE users SET password_hash=$1, must_change_password=$2, active=TRUE WHERE id=$3`,
        [passwordHash, mustChangePassword, id]
      );
      if (res.rowCount === 0) throw new ValidationError("Không tìm thấy người dùng.");
      await insertAuditLogTx(client, log);
    });
  }

  async changeOwnPassword(id: string, newPasswordHash: string, log: AuditLog): Promise<User> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const res = await client.query(
        `UPDATE users
         SET password_hash=$1, must_change_password=FALSE
         WHERE id=$2 AND active=TRUE
         RETURNING id, email, full_name, role, unit_id, title, is_demo, active, must_change_password`,
        [newPasswordHash, id]
      );
      if (res.rows.length === 0) throw new ValidationError("Không tìm thấy tài khoản.");
      await insertAuditLogTx(client, log);
      return this.mapUserRow(res.rows[0]);
    });
  }

  async createUnit(unit: Unit, log: AuditLog): Promise<Unit> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO units (id, code, name, short_name, description, majors)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [unit.id, unit.code, unit.name, unit.shortName, unit.description, JSON.stringify(unit.majors || [])]
      );
      await insertAuditLogTx(client, log);
      return unit;
    });
  }

  async updateUnit(unit: Unit, log: AuditLog): Promise<Unit> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const res = await client.query(
        `UPDATE units SET code=$1, name=$2, short_name=$3, description=$4, majors=$5::jsonb WHERE id=$6`,
        [unit.code, unit.name, unit.shortName, unit.description, JSON.stringify(unit.majors || []), unit.id]
      );
      if (res.rowCount === 0) throw new ValidationError("Không tìm thấy đơn vị.");
      await insertAuditLogTx(client, log);
      return unit;
    });
  }

  async checkLoginRateLimit(key: string, maxAttempts: number, windowMs: number): Promise<RateLimitStatus> {
    await this.ensureMigratedAndSeeded();
    const res = await getPool().query(
      "SELECT attempts, window_start, locked_until FROM login_rate_limits WHERE rate_key = $1 LIMIT 1",
      [key]
    );
    if (res.rows.length === 0) return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    const row = res.rows[0];
    const now = Date.now();
    const lockedUntilMs = row.locked_until ? new Date(row.locked_until).getTime() : 0;
    if (lockedUntilMs > now) {
      return {
        allowed: false,
        attempts: Number(row.attempts),
        retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - now) / 1000)),
      };
    }
    const windowStartMs = new Date(row.window_start).getTime();
    if (now - windowStartMs > windowMs) return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    const attempts = Number(row.attempts);
    return {
      allowed: attempts < maxAttempts,
      attempts,
      retryAfterSeconds: attempts >= maxAttempts ? Math.ceil(windowMs / 1000) : 0,
    };
  }

  async recordFailedLogin(key: string, maxAttempts: number, windowMs: number): Promise<RateLimitStatus> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const now = new Date();
      const nowMs = now.getTime();
      const curRes = await client.query(
        "SELECT attempts, window_start FROM login_rate_limits WHERE rate_key = $1 FOR UPDATE",
        [key]
      );
      let attempts = 1;
      let windowStart = now;
      if (curRes.rows.length > 0) {
        const prevStartMs = new Date(curRes.rows[0].window_start).getTime();
        if (nowMs - prevStartMs <= windowMs) {
          attempts = Number(curRes.rows[0].attempts) + 1;
          windowStart = new Date(prevStartMs);
        }
      }
      const lockedUntil = attempts >= maxAttempts ? new Date(nowMs + windowMs) : null;
      await client.query(
        `INSERT INTO login_rate_limits (rate_key, attempts, window_start, locked_until, updated_at)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (rate_key) DO UPDATE
         SET attempts = EXCLUDED.attempts, window_start = EXCLUDED.window_start,
             locked_until = EXCLUDED.locked_until, updated_at = EXCLUDED.updated_at`,
        [key, attempts, windowStart.toISOString(), lockedUntil ? lockedUntil.toISOString() : null, now.toISOString()]
      );
      return {
        allowed: !lockedUntil,
        attempts,
        retryAfterSeconds: lockedUntil ? Math.ceil(windowMs / 1000) : 0,
      };
    });
  }

  async clearLoginRateLimit(key: string): Promise<void> {
    await this.ensureMigratedAndSeeded();
    await getPool().query("DELETE FROM login_rate_limits WHERE rate_key = $1", [key]);
  }

  async listAllState(): Promise<CoopHubStore> {
    await this.ensureMigratedAndSeeded();
    const pool = getPool();
    const [
      unitsRes,
      usersRes,
      partnersRes,
      agreementsRes,
      versionsRes,
      remindersRes,
      commitmentsRes,
      activitiesRes,
      evidencesRes,
      rubricsRes,
      periodsRes,
      snapshotsRes,
      auditRes,
      metaRes,
    ] = await Promise.all([
      pool.query("SELECT * FROM units ORDER BY id"),
      pool.query("SELECT id, email, full_name, role, unit_id, title, is_demo, active, must_change_password FROM users ORDER BY id"),
      pool.query("SELECT * FROM partners ORDER BY created_at DESC"),
      pool.query("SELECT * FROM agreements ORDER BY updated_at DESC"),
      pool.query("SELECT * FROM agreement_versions ORDER BY version DESC"),
      pool.query("SELECT * FROM reminders ORDER BY sent_at DESC"),
      pool.query("SELECT * FROM commitments ORDER BY updated_at DESC"),
      pool.query("SELECT * FROM activities ORDER BY activity_date DESC"),
      pool.query("SELECT * FROM evidences ORDER BY uploaded_at DESC"),
      pool.query("SELECT * FROM rubric_evaluations ORDER BY scored_at DESC"),
      pool.query("SELECT * FROM evaluation_periods ORDER BY start_date DESC"),
      pool.query("SELECT * FROM period_snapshots"),
      pool.query("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200"),
      pool.query("SELECT value FROM system_meta WHERE key = 'last_reset_at' LIMIT 1"),
    ]);

    const versionsByAg = new Map<string, Agreement["versions"]>();
    for (const v of versionsRes.rows) {
      const agId = String(v.agreement_id);
      const list = versionsByAg.get(agId) || [];
      list.push({
        id: String(v.id),
        agreementId: agId,
        version: Number(v.version),
        fileName: String(v.file_name),
        note: String(v.note || ""),
        uploadedBy: String(v.uploaded_by),
        uploadedAt: isoDateTime(v.uploaded_at),
      });
      versionsByAg.set(agId, list);
    }

    const units: Unit[] = unitsRes.rows.map((u) => ({
      id: String(u.id),
      code: String(u.code),
      name: String(u.name),
      shortName: String(u.short_name),
      description: String(u.description || ""),
      majors: Array.isArray(u.majors) ? u.majors : [],
    }));
    const users: User[] = usersRes.rows.map((r) => this.mapUserRow(r));
    const partners: Partner[] = partnersRes.rows.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      country: String(p.country),
      type: p.type,
      scope: p.scope,
      unitId: String(p.unit_id),
      accessLevel: p.access_level,
      contactName: String(p.contact_name || ""),
      contactEmail: String(p.contact_email || ""),
      website: String(p.website || ""),
      notes: String(p.notes || ""),
      isDemo: Boolean(p.is_demo),
      createdAt: isoDateTime(p.created_at),
    }));
    const agreements: Agreement[] = agreementsRes.rows.map((a) => ({
      id: String(a.id),
      code: String(a.code),
      title: String(a.title),
      partnerId: String(a.partner_id),
      unitId: String(a.unit_id),
      accessLevel: a.access_level,
      status: a.status,
      signedDate: isoDateOnly(a.signed_date),
      expiryDate: isoDateOnly(a.expiry_date),
      isSigned: Boolean(a.is_signed),
      version: Number(a.version),
      rowVersion: Number(a.row_version),
      summary: String(a.summary || ""),
      createdBy: String(a.created_by),
      updatedAt: isoDateTime(a.updated_at),
      versions: versionsByAg.get(String(a.id)) || [],
      isDemo: Boolean(a.is_demo),
    }));
    const reminders: ReminderLog[] = remindersRes.rows.map((r) => ({
      id: String(r.id),
      agreementId: String(r.agreement_id),
      thresholdDays: Number(r.threshold_days) as 90 | 60 | 30,
      sentAt: isoDateTime(r.sent_at),
      recipientUnitId: String(r.recipient_unit_id),
      message: String(r.message),
    }));
    const commitments: Commitment[] = commitmentsRes.rows.map((c) => ({
      id: String(c.id),
      agreementId: String(c.agreement_id),
      partnerId: String(c.partner_id),
      unitId: String(c.unit_id),
      title: String(c.title),
      targetValue: Number(c.target_value),
      unitLabel: String(c.unit_label),
      cancelled: Boolean(c.cancelled),
      cancelReason: c.cancel_reason ? String(c.cancel_reason) : undefined,
      updatedAt: isoDateTime(c.updated_at),
      rowVersion: Number(c.row_version),
      isDemo: Boolean(c.is_demo),
    }));
    const activities: Activity[] = activitiesRes.rows.map((a) => ({
      id: String(a.id),
      commitmentId: String(a.commitment_id),
      agreementId: String(a.agreement_id),
      partnerId: String(a.partner_id),
      unitId: String(a.unit_id),
      title: String(a.title),
      activityDate: isoDateOnly(a.activity_date) || "",
      quarter: Number(a.quarter) as 1 | 2 | 3 | 4,
      cancelled: Boolean(a.cancelled),
      cancelReason: a.cancel_reason ? String(a.cancel_reason) : undefined,
      createdByUserId: String(a.created_by_user_id),
      createdAt: isoDateTime(a.created_at),
      isDemo: Boolean(a.is_demo),
    }));
    const evidences: Evidence[] = evidencesRes.rows.map((e) => ({
      id: String(e.id),
      activityId: String(e.activity_id),
      commitmentId: String(e.commitment_id),
      agreementId: String(e.agreement_id),
      partnerId: String(e.partner_id),
      unitId: String(e.unit_id),
      title: String(e.title),
      fileName: String(e.file_name),
      contributedValue: Number(e.contributed_value),
      uploadedByUserId: String(e.uploaded_by_user_id),
      uploadedByName: String(e.uploaded_by_name),
      uploadedAt: isoDateTime(e.uploaded_at),
      verified: Boolean(e.verified),
      verifiedByUserId: e.verified_by_user_id ? String(e.verified_by_user_id) : undefined,
      verifiedByName: e.verified_by_name ? String(e.verified_by_name) : undefined,
      verifiedAt: e.verified_at ? isoDateTime(e.verified_at) : undefined,
      rowVersion: Number(e.row_version),
      isDemo: Boolean(e.is_demo),
    }));
    const rubricEvaluations: RubricEvaluation[] = rubricsRes.rows.map((r) => ({
      id: String(r.id),
      periodId: String(r.period_id),
      partnerId: String(r.partner_id),
      unitId: String(r.unit_id),
      dimension: r.dimension,
      level: Number(r.level) as RubricLevel,
      reason: String(r.reason),
      evidenceIds: Array.isArray(r.evidence_ids) ? r.evidence_ids : [],
      scoredByUserId: String(r.scored_by_user_id),
      scoredByName: String(r.scored_by_name),
      scoredByUnitId: String(r.scored_by_unit_id),
      scoredAt: isoDateTime(r.scored_at),
    }));
    const periods: EvaluationPeriod[] = periodsRes.rows.map((per) => ({
      id: String(per.id),
      name: String(per.name),
      startDate: isoDateOnly(per.start_date) || "",
      endDate: isoDateOnly(per.end_date) || "",
      weights: {
        execution: Number(per.weight_execution),
        output: Number(per.weight_output),
        impact: Number(per.weight_impact),
        continuity: Number(per.weight_continuity),
      },
      isCurrent: Boolean(per.is_current),
      isLocked: Boolean(per.is_locked),
      lockedAt: per.locked_at ? isoDateTime(per.locked_at) : undefined,
      lockedBy: per.locked_by ? String(per.locked_by) : undefined,
      weightsNote: String(per.weights_note || "Đề xuất, chờ chuyên gia xác nhận"),
    }));
    const periodSnapshots: PeriodSnapshot[] = snapshotsRes.rows.map((sn) => ({
      periodId: String(sn.period_id),
      lockedAt: isoDateTime(sn.locked_at),
      lockedBy: String(sn.locked_by),
      weights: sn.weights as ScoreWeights,
      formulaVersion: String(sn.formula_version),
      scores: (sn.scores || []) as PartnerScoreResult[],
    }));
    const auditLogs: AuditLog[] = auditRes.rows.map((l) => ({
      id: String(l.id),
      actorId: String(l.actor_id),
      actorName: String(l.actor_name),
      actorRole: l.actor_role as Role,
      actorUnitId: String(l.actor_unit_id),
      action: String(l.action),
      entityType: l.entity_type,
      entityId: String(l.entity_id),
      summary: String(l.summary),
      createdAt: isoDateTime(l.created_at),
    }));

    const currentPeriod = periods.find((p) => p.isCurrent) || periods[0];
    const snapshotMap = new Map(periodSnapshots.map((s) => [s.periodId, s]));
    const partnerScores = currentPeriod
      ? currentPeriod.isLocked && snapshotMap.has(currentPeriod.id)
        ? snapshotMap.get(currentPeriod.id)!.scores
        : partners.map((p) =>
            computePartnerScoreFromChain({
              partnerId: p.id,
              period: currentPeriod,
              agreements,
              commitments,
              activities,
              evidences,
              rubricEvaluations,
            })
          )
      : [];

    return {
      units,
      users,
      partners,
      agreements,
      reminders,
      commitments,
      activities,
      evidences,
      rubricEvaluations,
      periods,
      partnerScores,
      periodSnapshots,
      auditLogs,
      lastResetAt: metaRes.rows[0]?.value || new Date().toISOString(),
    };
  }

  async createPartner(partner: Partner, log: AuditLog): Promise<Partner> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO partners (id, name, country, type, scope, unit_id, access_level, contact_name, contact_email, website, notes, is_demo, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [partner.id, partner.name, partner.country, partner.type, partner.scope, partner.unitId, partner.accessLevel, partner.contactName, partner.contactEmail, partner.website || "", partner.notes || "", partner.isDemo, partner.createdAt]
      );
      await insertAuditLogTx(client, log);
      return partner;
    });
  }

  async createAgreement(agreement: Agreement, log: AuditLog): Promise<Agreement> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO agreements (id, code, title, partner_id, unit_id, access_level, status, signed_date, expiry_date, is_signed, version, row_version, summary, created_by, updated_at, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [agreement.id, agreement.code, agreement.title, agreement.partnerId, agreement.unitId, agreement.accessLevel, agreement.status, agreement.signedDate || null, agreement.expiryDate || null, agreement.isSigned, agreement.version, agreement.rowVersion, agreement.summary, agreement.createdBy, agreement.updatedAt, agreement.isDemo]
      );
      for (const v of agreement.versions) {
        await client.query(
          `INSERT INTO agreement_versions (id, agreement_id, version, file_name, note, uploaded_by, uploaded_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [v.id, v.agreementId, v.version, v.fileName, v.note, v.uploadedBy, v.uploadedAt]
        );
      }
      await insertAuditLogTx(client, log);
      return agreement;
    });
  }

  async updateAgreementWithLock(params: {
    id: string;
    expectedRowVersion: number;
    nextStatus?: AgreementStatus;
    marksSigned?: boolean;
    newVersionFile?: { fileName: string; note: string; uploadedBy: string };
    log: AuditLog;
  }): Promise<Agreement> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const currentRes = await client.query("SELECT * FROM agreements WHERE id = $1 FOR UPDATE", [params.id]);
      if (currentRes.rows.length === 0) throw new DatabaseError("Không tìm thấy thỏa thuận.");
      const cur = currentRes.rows[0];
      if (Number(cur.row_version) !== params.expectedRowVersion) {
        throw new ConflictError(`Thỏa thuận ${cur.code} vừa được cập nhật. Vui lòng tải lại.`);
      }
      const nextStatus = params.nextStatus || (cur.status as AgreementStatus);
      const nextIsSigned = params.marksSigned ? true : Boolean(cur.is_signed);
      const nextSignedDate = params.marksSigned
        ? isoDateOnly(cur.signed_date) || new Date().toISOString().slice(0, 10)
        : isoDateOnly(cur.signed_date);
      const nextFileVersion = params.newVersionFile ? Number(cur.version) + 1 : Number(cur.version);
      const nowIso = new Date().toISOString();
      const updateRes = await client.query(
        `UPDATE agreements SET status=$1, is_signed=$2, signed_date=$3, version=$4, row_version=row_version+1, updated_at=$5
         WHERE id=$6 AND row_version=$7 RETURNING *`,
        [nextStatus, nextIsSigned, nextSignedDate, nextFileVersion, nowIso, params.id, params.expectedRowVersion]
      );
      if (updateRes.rowCount === 0) throw new ConflictError();
      if (params.newVersionFile) {
        await client.query(
          `INSERT INTO agreement_versions (id, agreement_id, version, file_name, note, uploaded_by, uploaded_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [`ver-${Date.now()}`, params.id, nextFileVersion, params.newVersionFile.fileName, params.newVersionFile.note, params.newVersionFile.uploadedBy, nowIso]
        );
      }
      await insertAuditLogTx(client, params.log);
      const verRes = await client.query("SELECT * FROM agreement_versions WHERE agreement_id = $1 ORDER BY version DESC", [params.id]);
      const row = updateRes.rows[0];
      return {
        id: String(row.id),
        code: String(row.code),
        title: String(row.title),
        partnerId: String(row.partner_id),
        unitId: String(row.unit_id),
        accessLevel: row.access_level,
        status: row.status,
        signedDate: isoDateOnly(row.signed_date),
        expiryDate: isoDateOnly(row.expiry_date),
        isSigned: Boolean(row.is_signed),
        version: Number(row.version),
        rowVersion: Number(row.row_version),
        summary: String(row.summary || ""),
        createdBy: String(row.created_by),
        updatedAt: isoDateTime(row.updated_at),
        versions: verRes.rows.map((v) => ({
          id: String(v.id),
          agreementId: String(v.agreement_id),
          version: Number(v.version),
          fileName: String(v.file_name),
          note: String(v.note || ""),
          uploadedBy: String(v.uploaded_by),
          uploadedAt: isoDateTime(v.uploaded_at),
        })),
        isDemo: Boolean(row.is_demo),
      };
    });
  }

  async deleteAgreement(id: string, log: AuditLog): Promise<void> {
    await this.ensureMigratedAndSeeded();
    await withTransaction(async (client) => {
      await client.query("DELETE FROM agreements WHERE id = $1", [id]);
      await insertAuditLogTx(client, log);
    });
  }

  async createCommitment(commitment: Commitment, log: AuditLog): Promise<Commitment> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO commitments (id, agreement_id, partner_id, unit_id, title, target_value, unit_label, cancelled, cancel_reason, updated_at, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          commitment.id,
          commitment.agreementId,
          commitment.partnerId,
          commitment.unitId,
          commitment.title,
          commitment.targetValue,
          commitment.unitLabel,
          Boolean(commitment.cancelled),
          commitment.cancelReason ?? null,
          commitment.updatedAt,
          commitment.rowVersion,
          commitment.isDemo,
        ]
      );
      await insertAuditLogTx(client, log);
      return commitment;
    });
  }

  async updateCommitment(
    params: {
      id: string;
      title?: string;
      targetValue?: number;
      unitLabel?: string;
      cancelled?: boolean;
      cancelReason?: string;
    },
    log: AuditLog
  ): Promise<{ commitment: Commitment; partnerScores: PartnerScoreResult[] }> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const existing = state.commitments.find((c) => c.id === params.id);
    if (!existing) throw new ValidationError("Không tìm thấy cam kết cần cập nhật.");
    const linkedActivities = state.activities.filter((a) => a.commitmentId === existing.id && !a.cancelled);
    for (const act of linkedActivities) {
      const per = findPeriodForDate(state.periods, act.activityDate);
      if (per?.isLocked) {
        throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể sửa hoặc hủy cam kết.`);
      }
    }
    const updated: Commitment = {
      ...existing,
      title: params.title !== undefined ? params.title.trim() : existing.title,
      targetValue: params.targetValue !== undefined ? params.targetValue : existing.targetValue,
      unitLabel: params.unitLabel !== undefined ? params.unitLabel.trim() : existing.unitLabel,
      cancelled: params.cancelled !== undefined ? params.cancelled : existing.cancelled,
      cancelReason: params.cancelReason !== undefined ? params.cancelReason.trim() : existing.cancelReason,
      updatedAt: new Date().toISOString(),
      rowVersion: existing.rowVersion + 1,
    };
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE commitments
         SET title = $1, target_value = $2, unit_label = $3, cancelled = $4, cancel_reason = $5, updated_at = $6, row_version = $7
         WHERE id = $8`,
        [
          updated.title,
          updated.targetValue,
          updated.unitLabel,
          Boolean(updated.cancelled),
          updated.cancelReason ?? null,
          updated.updatedAt,
          updated.rowVersion,
          updated.id,
        ]
      );
      await insertAuditLogTx(client, log);
    });
    const refreshed = await this.listAllState();
    const curPeriod = refreshed.periods.find((p) => p.isCurrent) || refreshed.periods[0];
    const partnerScores = curPeriod ? recomputeScoresForPeriod(refreshed, curPeriod) : refreshed.partnerScores;
    return { commitment: updated, partnerScores };
  }

  async createActivity(activity: Activity, log: AuditLog): Promise<Activity> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const per = findPeriodForDate(state.periods, activity.activityDate);
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể thêm hoạt động mới.`);
    }
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO activities (id, commitment_id, agreement_id, partner_id, unit_id, title, activity_date, quarter, cancelled, cancel_reason, created_by_user_id, created_at, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          activity.id,
          activity.commitmentId,
          activity.agreementId,
          activity.partnerId,
          activity.unitId,
          activity.title,
          activity.activityDate,
          getQuarterFromDate(activity.activityDate),
          Boolean(activity.cancelled),
          activity.cancelReason ?? null,
          activity.createdByUserId,
          activity.createdAt,
          activity.isDemo,
        ]
      );
      await insertAuditLogTx(client, log);
      return activity;
    });
  }

  async updateActivity(
    params: {
      id: string;
      title?: string;
      activityDate?: string;
      cancelled?: boolean;
      cancelReason?: string;
    },
    log: AuditLog
  ): Promise<{ activity: Activity; partnerScores: PartnerScoreResult[] }> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const existing = state.activities.find((a) => a.id === params.id);
    if (!existing) throw new ValidationError("Không tìm thấy hoạt động cần cập nhật.");
    const oldPeriod = findPeriodForDate(state.periods, existing.activityDate);
    if (oldPeriod?.isLocked) {
      throw new ConflictError(`Kỳ "${oldPeriod.name}" đã chốt, không thể sửa hoặc hủy hoạt động.`);
    }
    const nextDate = params.activityDate ?? existing.activityDate;
    const newPeriod = findPeriodForDate(state.periods, nextDate);
    if (newPeriod?.isLocked) {
      throw new ConflictError(`Kỳ "${newPeriod.name}" đã chốt, không thể chuyển hoạt động sang kỳ này.`);
    }
    const updated: Activity = {
      ...existing,
      title: params.title !== undefined ? params.title.trim() : existing.title,
      activityDate: nextDate,
      quarter: getQuarterFromDate(nextDate),
      cancelled: params.cancelled !== undefined ? params.cancelled : existing.cancelled,
      cancelReason: params.cancelReason !== undefined ? params.cancelReason.trim() : existing.cancelReason,
    };
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE activities
         SET title = $1, activity_date = $2, quarter = $3, cancelled = $4, cancel_reason = $5
         WHERE id = $6`,
        [
          updated.title,
          updated.activityDate,
          updated.quarter,
          Boolean(updated.cancelled),
          updated.cancelReason ?? null,
          updated.id,
        ]
      );
      await insertAuditLogTx(client, log);
    });
    const refreshed = await this.listAllState();
    const curPeriod = refreshed.periods.find((p) => p.isCurrent) || refreshed.periods[0];
    const partnerScores = curPeriod ? recomputeScoresForPeriod(refreshed, curPeriod) : refreshed.partnerScores;
    return { activity: updated, partnerScores };
  }

  async createEvidence(evidence: Evidence, log: AuditLog): Promise<Evidence> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const act = state.activities.find((a) => a.id === evidence.activityId);
    if (!act) throw new ValidationError("Không tìm thấy hoạt động liên kết.");
    const per = findPeriodForDate(state.periods, act.activityDate);
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể tải thêm minh chứng.`);
    }
    return withTransaction(async (client) => {
      await client.query(
        `INSERT INTO evidences (id, activity_id, commitment_id, agreement_id, partner_id, unit_id, title, file_name, contributed_value, uploaded_by_user_id, uploaded_by_name, uploaded_at, verified, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,FALSE,1,$13)`,
        [evidence.id, evidence.activityId, evidence.commitmentId, evidence.agreementId, evidence.partnerId, evidence.unitId, evidence.title, evidence.fileName, evidence.contributedValue, evidence.uploadedByUserId, evidence.uploadedByName, evidence.uploadedAt, evidence.isDemo]
      );
      await insertAuditLogTx(client, log);
      return evidence;
    });
  }

  async createEvidenceWithFile(
    evidence: Evidence,
    file: StoredEvidenceFile,
    log: AuditLog
  ): Promise<Evidence> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const act = state.activities.find((a) => a.id === evidence.activityId);
    if (!act) throw new ValidationError("Không tìm thấy hoạt động liên kết.");
    const per = findPeriodForDate(state.periods, act.activityDate);
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể tải thêm minh chứng.`);
    }
    return withTransaction(async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS evidence_files (
          evidence_id TEXT PRIMARY KEY REFERENCES evidences(id) ON DELETE CASCADE,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          content BYTEA NOT NULL,
          uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(
        `INSERT INTO evidences (id, activity_id, commitment_id, agreement_id, partner_id, unit_id, title, file_name, contributed_value, uploaded_by_user_id, uploaded_by_name, uploaded_at, verified, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,FALSE,1,$13)`,
        [evidence.id, evidence.activityId, evidence.commitmentId, evidence.agreementId, evidence.partnerId, evidence.unitId, evidence.title, evidence.fileName, evidence.contributedValue, evidence.uploadedByUserId, evidence.uploadedByName, evidence.uploadedAt, evidence.isDemo]
      );
      await client.query(
        `INSERT INTO evidence_files (evidence_id, file_name, mime_type, size_bytes, content)
         VALUES ($1,$2,$3,$4,$5)`,
        [file.evidenceId, file.fileName, file.mimeType, file.sizeBytes, file.data]
      );
      await insertAuditLogTx(client, log);
      return evidence;
    });
  }

  async verifyEvidenceWithSoD(params: {
    evidenceId: string;
    expectedRowVersion: number;
    verified: boolean;
    actor: User;
    log: AuditLog;
  }): Promise<{ evidence: Evidence; partnerScores: PartnerScoreResult[] }> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const ev = state.evidences.find((e) => e.id === params.evidenceId);
    if (!ev) throw new DatabaseError("Không tìm thấy minh chứng.");
    const act = state.activities.find((a) => a.id === ev.activityId);
    const per = act ? findPeriodForDate(state.periods, act.activityDate) : undefined;
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể thay đổi xác nhận minh chứng.`);
    }
    if (ev.uploadedByUserId === params.actor.id) {
      throw new ForbiddenError("Người tải minh chứng không được tự xác nhận minh chứng của chính mình.");
    }
    if (params.actor.role === "DON_VI") {
      throw new ForbiddenError("Chỉ Phòng KHCN & HTPT, Ban Giám hiệu hoặc Admin được xác nhận minh chứng.");
    }

    const updated = await withTransaction(async (client) => {
      const nowIso = new Date().toISOString();
      const res = await client.query(
        `UPDATE evidences
         SET verified = $1, verified_by_user_id = $2, verified_by_name = $3, verified_at = $4, row_version = row_version + 1
         WHERE id = $5 AND row_version = $6
         RETURNING *`,
        [
          params.verified,
          params.verified ? params.actor.id : null,
          params.verified ? params.actor.fullName : null,
          params.verified ? nowIso : null,
          params.evidenceId,
          params.expectedRowVersion,
        ]
      );
      if (res.rowCount === 0) throw new ConflictError("Minh chứng vừa được người khác cập nhật.");
      await insertAuditLogTx(client, params.log);
      const row = res.rows[0];
      return {
        id: String(row.id),
        activityId: String(row.activity_id),
        commitmentId: String(row.commitment_id),
        agreementId: String(row.agreement_id),
        partnerId: String(row.partner_id),
        unitId: String(row.unit_id),
        title: String(row.title),
        fileName: String(row.file_name),
        contributedValue: Number(row.contributed_value),
        uploadedByUserId: String(row.uploaded_by_user_id),
        uploadedByName: String(row.uploaded_by_name),
        uploadedAt: isoDateTime(row.uploaded_at),
        verified: Boolean(row.verified),
        verifiedByUserId: row.verified_by_user_id ? String(row.verified_by_user_id) : undefined,
        verifiedByName: row.verified_by_name ? String(row.verified_by_name) : undefined,
        verifiedAt: row.verified_at ? isoDateTime(row.verified_at) : undefined,
        rowVersion: Number(row.row_version),
        isDemo: Boolean(row.is_demo),
      };
    });

    const refreshed = await this.listAllState();
    return { evidence: updated, partnerScores: refreshed.partnerScores };
  }

  async saveRubricEvaluation(params: {
    periodId: string;
    partnerId: string;
    dimension: "OUTCOME" | "IMPACT";
    level: RubricLevel;
    reason: string;
    evidenceIds: string[];
    actor: User;
    log: AuditLog;
  }): Promise<{ evaluation: RubricEvaluation; partnerScores: PartnerScoreResult[] }> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const period = state.periods.find((p) => p.id === params.periodId);
    if (!period) throw new ValidationError("Không tìm thấy kỳ đánh giá.");
    if (period.isLocked) {
      throw new ConflictError(`Kỳ "${period.name}" đã chốt, không thể chấm lại.`);
    }
    const partner = state.partners.find((p) => p.id === params.partnerId);
    if (!partner) throw new ValidationError("Không tìm thấy đối tác.");
    if (params.actor.role === "DON_VI" || params.actor.unitId === partner.unitId) {
      throw new ForbiddenError("Người chấm không được thuộc đơn vị được chấm.");
    }
    if (!params.reason.trim()) {
      throw new ValidationError("Bắt buộc nhập lý do chấm.");
    }
    const validEvIds = params.evidenceIds.filter((id) =>
      state.evidences.some(
        (e) => e.id === id && e.partnerId === params.partnerId && e.verified
      )
    );
    if (validEvIds.length === 0) {
      throw new ValidationError("Bắt buộc gắn ít nhất 1 minh chứng đã xác nhận.");
    }

    const nowIso = new Date().toISOString();
    const evalObj: RubricEvaluation = {
      id: `rb-${params.periodId}-${params.partnerId}-${params.dimension.toLowerCase()}`,
      periodId: params.periodId,
      partnerId: params.partnerId,
      unitId: partner.unitId,
      dimension: params.dimension,
      level: params.level,
      reason: params.reason.trim(),
      evidenceIds: validEvIds,
      scoredByUserId: params.actor.id,
      scoredByName: params.actor.fullName,
      scoredByUnitId: params.actor.unitId,
      scoredAt: nowIso,
    };

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO rubric_evaluations (id, period_id, partner_id, unit_id, dimension, level, reason, evidence_ids, scored_by_user_id, scored_by_name, scored_by_unit_id, scored_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12)
         ON CONFLICT (period_id, partner_id, dimension) DO UPDATE
         SET level=EXCLUDED.level, reason=EXCLUDED.reason, evidence_ids=EXCLUDED.evidence_ids,
             scored_by_user_id=EXCLUDED.scored_by_user_id, scored_by_name=EXCLUDED.scored_by_name,
             scored_by_unit_id=EXCLUDED.scored_by_unit_id, scored_at=EXCLUDED.scored_at`,
        [evalObj.id, evalObj.periodId, evalObj.partnerId, evalObj.unitId, evalObj.dimension, evalObj.level, evalObj.reason, JSON.stringify(evalObj.evidenceIds), evalObj.scoredByUserId, evalObj.scoredByName, evalObj.scoredByUnitId, evalObj.scoredAt]
      );
      await insertAuditLogTx(client, params.log);
    });

    const refreshed = await this.listAllState();
    return { evaluation: evalObj, partnerScores: refreshed.partnerScores };
  }

  async updatePeriodWeights(
    periodId: string,
    weights: ScoreWeights,
    log: AuditLog
  ): Promise<{ period: EvaluationPeriod; partnerScores: PartnerScoreResult[] }> {
    const check = validateWeights(weights);
    if (!check.valid) throw new ValidationError(check.error);
    await this.ensureMigratedAndSeeded();

    await withTransaction(async (client) => {
      const cur = await client.query("SELECT is_locked, name FROM evaluation_periods WHERE id = $1 FOR UPDATE", [periodId]);
      if (cur.rows.length === 0) throw new DatabaseError("Không tìm thấy kỳ đánh giá.");
      if (Boolean(cur.rows[0].is_locked)) {
        throw new ConflictError(`Kỳ "${cur.rows[0].name}" đã chốt, không thể thay đổi trọng số.`);
      }
      await client.query(
        `UPDATE evaluation_periods
         SET weight_execution=$1, weight_output=$2, weight_impact=$3, weight_continuity=$4
         WHERE id=$5`,
        [weights.execution, weights.output, weights.impact, weights.continuity, periodId]
      );
      await insertAuditLogTx(client, log);
    });

    const refreshed = await this.listAllState();
    const period = refreshed.periods.find((p) => p.id === periodId)!;
    return { period, partnerScores: refreshed.partnerScores };
  }

  async lockPeriod(periodId: string, actor: User, log: AuditLog): Promise<PeriodSnapshot> {
    await this.ensureMigratedAndSeeded();
    const state = await this.listAllState();
    const period = state.periods.find((p) => p.id === periodId);
    if (!period) throw new ValidationError("Không tìm thấy kỳ đánh giá.");
    if (period.isLocked) {
      throw new ConflictError(`Kỳ "${period.name}" đã được chốt trước đó.`);
    }

    const nowIso = new Date().toISOString();
    const scores = state.partners.map((p) =>
      computePartnerScoreFromChain({
        partnerId: p.id,
        period,
        agreements: state.agreements,
        commitments: state.commitments,
        activities: state.activities,
        evidences: state.evidences,
        rubricEvaluations: state.rubricEvaluations,
      })
    );
    const snapshot: PeriodSnapshot = {
      periodId,
      lockedAt: nowIso,
      lockedBy: actor.fullName,
      weights: { ...period.weights },
      formulaVersion: "v2-linked-chain",
      scores,
    };

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE evaluation_periods SET is_locked = TRUE, locked_at = $1, locked_by = $2 WHERE id = $3`,
        [nowIso, actor.fullName, periodId]
      );
      await client.query(
        `INSERT INTO period_snapshots (period_id, locked_at, locked_by, weights, formula_version, scores)
         VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb)`,
        [snapshot.periodId, snapshot.lockedAt, snapshot.lockedBy, JSON.stringify(snapshot.weights), snapshot.formulaVersion, JSON.stringify(snapshot.scores)]
      );
      await insertAuditLogTx(client, log);
    });

    return snapshot;
  }

  async saveReminders(logs: ReminderLog[], auditLog?: AuditLog): Promise<ReminderLog[]> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const inserted: ReminderLog[] = [];
      for (const r of logs) {
        const res = await client.query(
          `INSERT INTO reminders (id, agreement_id, threshold_days, sent_at, recipient_unit_id, message)
           VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (agreement_id, threshold_days) DO NOTHING RETURNING id`,
          [r.id, r.agreementId, r.thresholdDays, r.sentAt, r.recipientUnitId, r.message]
        );
        if (res.rowCount && res.rowCount > 0) inserted.push(r);
      }
      if (inserted.length > 0 && auditLog) await insertAuditLogTx(client, auditLog);
      return inserted;
    });
  }

  async appendAuditLog(log: AuditLog): Promise<void> {
    await this.ensureMigratedAndSeeded();
    await withTransaction(async (client) => {
      await insertAuditLogTx(client, log);
    });
  }

  async resetDemoData(actor: User): Promise<string> {
    await this.ensureMigratedAndSeeded();
    const nowIso = new Date().toISOString();
    await withTransaction(async (client) => {
      await client.query(`
        TRUNCATE TABLE reminders, agreement_versions, evidences, activities, rubric_evaluations,
                       commitments, period_snapshots, partner_scores, agreements, partners,
                       evaluation_periods, audit_logs
        CASCADE
      `);
      await this.seedDemoTx(client);
      await insertAuditLogTx(client, {
        id: `log-reset-${Date.now()}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "RESET_DEMO",
        entityType: "SYSTEM",
        entityId: "demo-store",
        summary: `${actor.fullName} đã khôi phục dữ liệu DEMO.`,
        createdAt: nowIso,
      });
      await client.query(
        `INSERT INTO system_meta (key, value, updated_at) VALUES ('last_reset_at', $1, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [nowIso]
      );
    });
    return nowIso;
  }

  async restoreFullBackup(params: {
    data: CoopHubStore;
    funds: ScholarshipFund[];
    evidenceFiles: BackupEvidenceFile[];
    actor: User;
    __testFailOnStep?: "AFTER_AGREEMENTS" | "ON_EVIDENCE_FILE";
  }): Promise<RestoreBackupResult> {
    await this.ensureMigratedAndSeeded();
    const { data, funds, evidenceFiles, actor, __testFailOnStep } = params;
    // Kiểm tra toàn vẹn TRƯỚC khi mở transaction / xóa bất kỳ dữ liệu nào
    validateBackupIntegrity({ data, funds, evidenceFiles });
    const nowIso = new Date().toISOString();

    await withTransaction(async (client) => {
      // Giữ nguyên password_hash hiện có của người dùng trong DB
      const existingPwdRes = await client.query("SELECT id, email, password_hash FROM users");
      const pwdById = new Map<string, string>();
      const pwdByEmail = new Map<string, string>();
      for (const row of existingPwdRes.rows) {
        pwdById.set(String(row.id), String(row.password_hash));
        pwdByEmail.set(String(row.email).toLowerCase(), String(row.password_hash));
      }

      await client.query(`
        TRUNCATE TABLE reminders, agreement_versions, evidence_files, evidences, activities,
                       rubric_evaluations, commitments, period_snapshots, partner_scores,
                       scholarship_funds, agreements, partners, evaluation_periods, audit_logs
        CASCADE
      `);

      for (const u of data.units) {
        await client.query(
          `INSERT INTO units (id, code, name, short_name, description)
           VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (id) DO UPDATE SET code=$2, name=$3, short_name=$4, description=$5`,
          [u.id, u.code, u.name, u.shortName, u.description]
        );
      }

      for (const usr of data.users) {
        const preservedHash =
          pwdById.get(usr.id) ||
          pwdByEmail.get(usr.email.toLowerCase()) ||
          "LOCKED_NO_ENV_PASSWORD";
        await client.query(
          `INSERT INTO users (id, email, full_name, role, unit_id, title, password_hash, active, must_change_password)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (id) DO UPDATE SET
             email=$2, full_name=$3, role=$4, unit_id=$5, title=$6, password_hash=$7, active=$8, must_change_password=$9`,
          [
            usr.id, usr.email, usr.fullName, usr.role, usr.unitId, usr.title,
            preservedHash, usr.active !== false, Boolean(usr.mustChangePassword),
          ]
        );
      }

      for (const p of data.partners) {
        await client.query(
          `INSERT INTO partners (id, name, country, type, scope, unit_id, access_level, contact_name, contact_email, website, notes, is_demo, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [p.id, p.name, p.country, p.type, p.scope, p.unitId, p.accessLevel, p.contactName, p.contactEmail, p.website || "", p.notes || "", p.isDemo, p.createdAt]
        );
      }

      for (const per of data.periods) {
        await client.query(
          `INSERT INTO evaluation_periods (id, name, start_date, end_date, is_current, weight_execution, weight_output, weight_impact, weight_continuity, is_locked, locked_at, locked_by, weights_note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [
            per.id, per.name, per.startDate, per.endDate, per.isCurrent,
            per.weights.execution, per.weights.output, per.weights.impact, per.weights.continuity,
            Boolean(per.isLocked), per.lockedAt ?? null, per.lockedBy ?? null,
            per.weightsNote || "Đề xuất, chờ chuyên gia xác nhận",
          ]
        );
      }

      for (const ag of data.agreements) {
        await client.query(
          `INSERT INTO agreements (id, code, title, partner_id, unit_id, access_level, status, signed_date, expiry_date, is_signed, version, row_version, summary, created_by, updated_at, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [ag.id, ag.code, ag.title, ag.partnerId, ag.unitId, ag.accessLevel, ag.status, ag.signedDate ?? null, ag.expiryDate ?? null, ag.isSigned, ag.version, ag.rowVersion, ag.summary, ag.createdBy, ag.updatedAt, ag.isDemo]
        );
        for (const v of ag.versions || []) {
          await client.query(
            `INSERT INTO agreement_versions (id, agreement_id, version, file_name, note, uploaded_by, uploaded_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7)`,
            [`${ag.id}-v${v.version}`, ag.id, v.version, v.fileName, v.note, v.uploadedBy, v.uploadedAt]
          );
        }
      }

      if (__testFailOnStep === "AFTER_AGREEMENTS") {
        throw new DatabaseError("Lỗi kiểm thử sau khi ghi thỏa thuận (rollback toàn bộ).");
      }

      for (const cm of data.commitments) {
        await client.query(
          `INSERT INTO commitments (id, agreement_id, partner_id, unit_id, title, target_value, unit_label, cancelled, cancel_reason, updated_at, row_version, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [cm.id, cm.agreementId, cm.partnerId, cm.unitId, cm.title, cm.targetValue, cm.unitLabel, Boolean(cm.cancelled), cm.cancelReason ?? null, cm.updatedAt, cm.rowVersion, cm.isDemo]
        );
      }

      for (const act of data.activities) {
        await client.query(
          `INSERT INTO activities (id, commitment_id, agreement_id, partner_id, unit_id, title, activity_date, quarter, cancelled, cancel_reason, created_by_user_id, created_at, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [act.id, act.commitmentId, act.agreementId, act.partnerId, act.unitId, act.title, act.activityDate, act.quarter, Boolean(act.cancelled), act.cancelReason ?? null, act.createdByUserId, act.createdAt, act.isDemo]
        );
      }

      for (const ev of data.evidences) {
        await client.query(
          `INSERT INTO evidences (id, activity_id, commitment_id, agreement_id, partner_id, unit_id, title, file_name, contributed_value, uploaded_by_user_id, uploaded_by_name, uploaded_at, verified, verified_by_user_id, verified_by_name, verified_at, row_version, is_demo)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
          [ev.id, ev.activityId, ev.commitmentId, ev.agreementId, ev.partnerId, ev.unitId, ev.title, ev.fileName, ev.contributedValue, ev.uploadedByUserId, ev.uploadedByName, ev.uploadedAt, ev.verified, ev.verifiedByUserId ?? null, ev.verifiedByName ?? null, ev.verifiedAt ?? null, ev.rowVersion, ev.isDemo]
        );
      }

      for (const f of funds) {
        await client.query(
          `INSERT INTO scholarship_funds (
             id, partner_id, agreement_id, source_name, year,
             committed_amount_vnd, disbursed_amount_vnd, recipient_count, purpose, is_demo, updated_at
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())`,
          [
            f.id, f.partnerId, f.agreementId, f.sourceName, f.year,
            f.committedAmountVnd, f.disbursedAmountVnd, f.recipientCount, f.purpose, Boolean(f.isDemo),
          ]
        );
      }

      for (const ef of evidenceFiles) {
        if (__testFailOnStep === "ON_EVIDENCE_FILE") {
          throw new DatabaseError("Lỗi kiểm thử khi ghi tệp minh chứng (rollback toàn bộ).");
        }
        const buf = Buffer.from(ef.contentBase64, "base64");
        await client.query(
          `INSERT INTO evidence_files (evidence_id, file_name, mime_type, size_bytes, content)
           VALUES ($1,$2,$3,$4,$5)`,
          [ef.evidenceId, ef.fileName, ef.mimeType, buf.length, buf]
        );
      }

      for (const r of data.rubricEvaluations || []) {
        await client.query(
          `INSERT INTO rubric_evaluations (id, period_id, partner_id, unit_id, dimension, level, reason, evidence_ids, scored_by_user_id, scored_by_name, scored_by_unit_id, scored_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12)`,
          [r.id, r.periodId, r.partnerId, r.unitId, r.dimension, r.level, r.reason, JSON.stringify(r.evidenceIds || []), r.scoredByUserId, r.scoredByName, r.scoredByUnitId, r.scoredAt]
        );
      }

      for (const snap of data.periodSnapshots || []) {
        await client.query(
          `INSERT INTO period_snapshots (period_id, locked_at, locked_by, weights, formula_version, scores)
           VALUES ($1,$2,$3,$4::jsonb,$5,$6::jsonb)`,
          [snap.periodId, snap.lockedAt, snap.lockedBy, JSON.stringify(snap.weights), snap.formulaVersion, JSON.stringify(snap.scores)]
        );
      }

      for (const rm of data.reminders || []) {
        await client.query(
          `INSERT INTO reminders (id, agreement_id, threshold_days, sent_at, recipient_unit_id, message)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [rm.id, rm.agreementId, rm.thresholdDays, rm.sentAt, rm.recipientUnitId, rm.message]
        );
      }

      for (const l of data.auditLogs || []) {
        await insertAuditLogTx(client, l);
      }

      await insertAuditLogTx(client, {
        id: `log-restore-${Date.now()}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "RESTORE_BACKUP",
        entityType: "SYSTEM",
        entityId: "full-backup",
        summary: `${actor.fullName} đã khôi phục toàn bộ dữ liệu nghiệp vụ, ${funds.length} quỹ và ${evidenceFiles.length} tệp minh chứng trong một transaction (giữ nguyên mật khẩu hiện có).`,
        createdAt: nowIso,
      });
    });

    return {
      units: data.units.length,
      users: data.users.length,
      partners: data.partners.length,
      agreements: data.agreements.length,
      commitments: data.commitments.length,
      activities: data.activities.length,
      evidences: data.evidences.length,
      rubricEvaluations: (data.rubricEvaluations || []).length,
      periods: data.periods.length,
      funds: funds.length,
      evidenceFiles: evidenceFiles.length,
    };
  }
}

/* ============================================================
 * IN-MEMORY RELATIONAL ADAPTER (local dev / unit tests)
 * ============================================================ */

export class MemoryRelationalRepository implements CoopHubRepository {
  readonly mode = "memory-relational" as const;
  private store: CoopHubStore;
  private passwordHashes = new Map<string, string>();
  private rateLimits = new Map<string, { attempts: number; windowStartMs: number; lockedUntilMs: number | null }>();

  constructor() {
    this.store = createDemoStore();
  }

  private async ensurePasswordHash(userId: string): Promise<string> {
    const existing = this.passwordHashes.get(userId);
    if (existing && existing !== "LOCKED_NO_ENV_PASSWORD") return existing;
    const envPass = getDemoUserPasswordFromEnv(userId);
    if (!envPass) return existing || "";
    const hashed = await hashPassword(envPass);
    this.passwordHashes.set(userId, hashed);
    return hashed;
  }

  async findUserById(id: string): Promise<User | null> {
    const user = this.store.users.find((u) => u.id === id);
    if (!user || user.active === false) return null;
    return user;
  }

  async findUserByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
    const normalized = email.trim().toLowerCase();
    const user = this.store.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user || user.active === false) return null;
    const passwordHash = await this.ensurePasswordHash(user.id);
    return { ...user, passwordHash };
  }

  async updateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
    this.passwordHashes.set(userId, passwordHash);
  }

  async createUser(user: User, passwordHash: string, log: AuditLog): Promise<User> {
    if (this.store.users.some((u) => u.email.toLowerCase() === user.email.trim().toLowerCase())) {
      throw new ConflictError("Email này đã tồn tại trong hệ thống.");
    }
    const created: User = {
      ...user,
      email: user.email.trim().toLowerCase(),
      active: user.active !== false,
      mustChangePassword: Boolean(user.mustChangePassword),
    };
    this.store.users.unshift(created);
    this.passwordHashes.set(created.id, passwordHash);
    this.store.auditLogs.unshift(log);
    return structuredClone(created);
  }

  async updateUserAdmin(
    params: {
      id: string;
      fullName?: string;
      title?: string;
      role?: Role;
      unitId?: string;
      active?: boolean;
      mustChangePassword?: boolean;
    },
    log: AuditLog
  ): Promise<User> {
    const user = this.store.users.find((u) => u.id === params.id);
    if (!user) throw new ValidationError("Không tìm thấy người dùng.");
    if (params.fullName !== undefined) user.fullName = params.fullName;
    if (params.title !== undefined) user.title = params.title;
    if (params.role !== undefined) {
      user.role = params.role;
      user.roleLabel = ROLE_LABELS[params.role];
    }
    if (params.unitId !== undefined) user.unitId = params.unitId;
    if (params.active !== undefined) user.active = params.active;
    if (params.mustChangePassword !== undefined) user.mustChangePassword = params.mustChangePassword;
    this.store.auditLogs.unshift(log);
    return structuredClone(user);
  }

  async resetUserPassword(
    id: string,
    passwordHash: string,
    mustChangePassword: boolean,
    log: AuditLog
  ): Promise<void> {
    const user = this.store.users.find((u) => u.id === id);
    if (!user) throw new ValidationError("Không tìm thấy người dùng.");
    this.passwordHashes.set(id, passwordHash);
    user.active = true;
    user.mustChangePassword = mustChangePassword;
    this.store.auditLogs.unshift(log);
  }

  async changeOwnPassword(id: string, newPasswordHash: string, log: AuditLog): Promise<User> {
    const user = this.store.users.find((u) => u.id === id);
    if (!user || user.active === false) throw new ValidationError("Không tìm thấy tài khoản.");
    this.passwordHashes.set(id, newPasswordHash);
    user.mustChangePassword = false;
    this.store.auditLogs.unshift(log);
    return structuredClone(user);
  }

  async createUnit(unit: Unit, log: AuditLog): Promise<Unit> {
    if (this.store.units.some((u) => u.code.toLowerCase() === unit.code.toLowerCase())) {
      throw new ConflictError("Mã đơn vị đã tồn tại.");
    }
    this.store.units.push(unit);
    this.store.auditLogs.unshift(log);
    return structuredClone(unit);
  }

  async updateUnit(unit: Unit, log: AuditLog): Promise<Unit> {
    const idx = this.store.units.findIndex((u) => u.id === unit.id);
    if (idx === -1) throw new ValidationError("Không tìm thấy đơn vị.");
    this.store.units[idx] = { ...unit };
    this.store.auditLogs.unshift(log);
    return structuredClone(this.store.units[idx]);
  }

  async checkLoginRateLimit(key: string, maxAttempts: number, windowMs: number): Promise<RateLimitStatus> {
    const entry = this.rateLimits.get(key);
    if (!entry) return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    const now = Date.now();
    if (entry.lockedUntilMs && entry.lockedUntilMs > now) {
      return {
        allowed: false,
        attempts: entry.attempts,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntilMs - now) / 1000)),
      };
    }
    if (now - entry.windowStartMs > windowMs) return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    return {
      allowed: entry.attempts < maxAttempts,
      attempts: entry.attempts,
      retryAfterSeconds: entry.attempts >= maxAttempts ? Math.ceil(windowMs / 1000) : 0,
    };
  }

  async recordFailedLogin(key: string, maxAttempts: number, windowMs: number): Promise<RateLimitStatus> {
    const now = Date.now();
    const prev = this.rateLimits.get(key);
    let attempts = 1;
    let windowStartMs = now;
    if (prev && now - prev.windowStartMs <= windowMs) {
      attempts = prev.attempts + 1;
      windowStartMs = prev.windowStartMs;
    }
    const lockedUntilMs = attempts >= maxAttempts ? now + windowMs : null;
    this.rateLimits.set(key, { attempts, windowStartMs, lockedUntilMs });
    return {
      allowed: !lockedUntilMs,
      attempts,
      retryAfterSeconds: lockedUntilMs ? Math.ceil(windowMs / 1000) : 0,
    };
  }

  async clearLoginRateLimit(key: string): Promise<void> {
    this.rateLimits.delete(key);
  }

  async listAllState(): Promise<CoopHubStore> {
    return structuredClone(this.store);
  }

  async createPartner(partner: Partner, log: AuditLog): Promise<Partner> {
    this.store.partners.unshift(partner);
    this.store.auditLogs.unshift(log);
    return partner;
  }

  async createAgreement(agreement: Agreement, log: AuditLog): Promise<Agreement> {
    this.store.agreements.unshift(agreement);
    this.store.auditLogs.unshift(log);
    return agreement;
  }

  async updateAgreementWithLock(params: {
    id: string;
    expectedRowVersion: number;
    nextStatus?: AgreementStatus;
    marksSigned?: boolean;
    newVersionFile?: { fileName: string; note: string; uploadedBy: string };
    log: AuditLog;
  }): Promise<Agreement> {
    const ag = this.store.agreements.find((a) => a.id === params.id);
    if (!ag) throw new DatabaseError("Không tìm thấy thỏa thuận.");
    if (ag.rowVersion !== params.expectedRowVersion) {
      throw new ConflictError(`Thỏa thuận ${ag.code} vừa được người khác cập nhật.`);
    }
    if (params.nextStatus) ag.status = params.nextStatus;
    if (params.marksSigned) {
      ag.isSigned = true;
      ag.signedDate = ag.signedDate || new Date().toISOString().slice(0, 10);
    }
    if (params.newVersionFile) {
      ag.version += 1;
      ag.versions.unshift({
        id: `ver-${Date.now()}`,
        agreementId: ag.id,
        version: ag.version,
        fileName: params.newVersionFile.fileName,
        note: params.newVersionFile.note,
        uploadedBy: params.newVersionFile.uploadedBy,
        uploadedAt: new Date().toISOString(),
      });
    }
    ag.rowVersion += 1;
    ag.updatedAt = new Date().toISOString();
    this.store.auditLogs.unshift(params.log);
    return structuredClone(ag);
  }

  async deleteAgreement(id: string, log: AuditLog): Promise<void> {
    this.store.agreements = this.store.agreements.filter((a) => a.id !== id);
    this.store.auditLogs.unshift(log);
  }

  async createCommitment(commitment: Commitment, log: AuditLog): Promise<Commitment> {
    this.store.commitments.unshift(commitment);
    this.store.auditLogs.unshift(log);
    return commitment;
  }

  async updateCommitment(
    params: {
      id: string;
      title?: string;
      targetValue?: number;
      unitLabel?: string;
      cancelled?: boolean;
      cancelReason?: string;
    },
    log: AuditLog
  ): Promise<{ commitment: Commitment; partnerScores: PartnerScoreResult[] }> {
    const idx = this.store.commitments.findIndex((c) => c.id === params.id);
    if (idx < 0) throw new ValidationError("Không tìm thấy cam kết cần cập nhật.");
    const existing = this.store.commitments[idx];
    const linkedActivities = this.store.activities.filter((a) => a.commitmentId === existing.id && !a.cancelled);
    for (const act of linkedActivities) {
      const per = findPeriodForDate(this.store.periods, act.activityDate);
      if (per?.isLocked) {
        throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể sửa hoặc hủy cam kết.`);
      }
    }
    const updated: Commitment = {
      ...existing,
      title: params.title !== undefined ? params.title.trim() : existing.title,
      targetValue: params.targetValue !== undefined ? params.targetValue : existing.targetValue,
      unitLabel: params.unitLabel !== undefined ? params.unitLabel.trim() : existing.unitLabel,
      cancelled: params.cancelled !== undefined ? params.cancelled : existing.cancelled,
      cancelReason: params.cancelReason !== undefined ? params.cancelReason.trim() : existing.cancelReason,
      updatedAt: new Date().toISOString(),
      rowVersion: existing.rowVersion + 1,
    };
    this.store.commitments[idx] = updated;
    this.store.auditLogs.unshift(log);
    const curPeriod = this.store.periods.find((p) => p.isCurrent) || this.store.periods[0];
    const partnerScores = curPeriod ? recomputeScoresForPeriod(this.store, curPeriod) : this.store.partnerScores;
    return { commitment: updated, partnerScores };
  }

  async createActivity(activity: Activity, log: AuditLog): Promise<Activity> {
    const per = findPeriodForDate(this.store.periods, activity.activityDate);
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể thêm hoạt động.`);
    }
    this.store.activities.unshift(activity);
    this.store.auditLogs.unshift(log);
    return activity;
  }

  async updateActivity(
    params: {
      id: string;
      title?: string;
      activityDate?: string;
      cancelled?: boolean;
      cancelReason?: string;
    },
    log: AuditLog
  ): Promise<{ activity: Activity; partnerScores: PartnerScoreResult[] }> {
    const idx = this.store.activities.findIndex((a) => a.id === params.id);
    if (idx < 0) throw new ValidationError("Không tìm thấy hoạt động cần cập nhật.");
    const existing = this.store.activities[idx];
    const oldPeriod = findPeriodForDate(this.store.periods, existing.activityDate);
    if (oldPeriod?.isLocked) {
      throw new ConflictError(`Kỳ "${oldPeriod.name}" đã chốt, không thể sửa hoặc hủy hoạt động.`);
    }
    const nextDate = params.activityDate ?? existing.activityDate;
    const newPeriod = findPeriodForDate(this.store.periods, nextDate);
    if (newPeriod?.isLocked) {
      throw new ConflictError(`Kỳ "${newPeriod.name}" đã chốt, không thể chuyển hoạt động sang kỳ này.`);
    }
    const updated: Activity = {
      ...existing,
      title: params.title !== undefined ? params.title.trim() : existing.title,
      activityDate: nextDate,
      quarter: getQuarterFromDate(nextDate),
      cancelled: params.cancelled !== undefined ? params.cancelled : existing.cancelled,
      cancelReason: params.cancelReason !== undefined ? params.cancelReason.trim() : existing.cancelReason,
    };
    this.store.activities[idx] = updated;
    this.store.auditLogs.unshift(log);
    const curPeriod = this.store.periods.find((p) => p.isCurrent) || this.store.periods[0];
    const partnerScores = curPeriod ? recomputeScoresForPeriod(this.store, curPeriod) : this.store.partnerScores;
    return { activity: updated, partnerScores };
  }

  async createEvidence(evidence: Evidence, log: AuditLog): Promise<Evidence> {
    const act = this.store.activities.find((a) => a.id === evidence.activityId);
    if (!act) throw new ValidationError("Không tìm thấy hoạt động liên kết.");
    const per = findPeriodForDate(this.store.periods, act.activityDate);
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể thêm minh chứng.`);
    }
    this.store.evidences.unshift(evidence);
    this.store.auditLogs.unshift(log);
    return evidence;
  }

  async createEvidenceWithFile(
    evidence: Evidence,
    file: StoredEvidenceFile,
    log: AuditLog,
    persistFileOverride?: (file: StoredEvidenceFile) => Promise<void>
  ): Promise<Evidence> {
    const act = this.store.activities.find((a) => a.id === evidence.activityId);
    if (!act) throw new ValidationError("Không tìm thấy hoạt động liên kết.");
    const per = findPeriodForDate(this.store.periods, act.activityDate);
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể thêm minh chứng.`);
    }

    // Lưu tệp trước; nếu lỗi -> KHÔNG chèn bản ghi minh chứng hay nhật ký (không để lại bản ghi mồ côi)
    if (persistFileOverride) {
      await persistFileOverride(file);
    } else {
      savePrivateEvidenceFileMemory(file);
    }

    try {
      this.store.evidences.unshift(evidence);
      this.store.auditLogs.unshift(log);
      return evidence;
    } catch (err) {
      deletePrivateEvidenceFileMemory(file.evidenceId);
      throw err;
    }
  }

  async verifyEvidenceWithSoD(params: {
    evidenceId: string;
    expectedRowVersion: number;
    verified: boolean;
    actor: User;
    log: AuditLog;
  }): Promise<{ evidence: Evidence; partnerScores: PartnerScoreResult[] }> {
    const ev = this.store.evidences.find((e) => e.id === params.evidenceId);
    if (!ev) throw new DatabaseError("Không tìm thấy minh chứng.");
    const act = this.store.activities.find((a) => a.id === ev.activityId);
    const per = act ? findPeriodForDate(this.store.periods, act.activityDate) : undefined;
    if (per?.isLocked) {
      throw new ConflictError(`Kỳ "${per.name}" đã chốt, không thể xác nhận minh chứng.`);
    }
    if (ev.uploadedByUserId === params.actor.id) {
      throw new ForbiddenError("Người tải minh chứng không được tự xác nhận minh chứng của chính mình.");
    }
    if (params.actor.role === "DON_VI") {
      throw new ForbiddenError("Chỉ Phòng KHCN & HTPT, Ban Giám hiệu hoặc Admin được xác nhận minh chứng.");
    }
    if (ev.rowVersion !== params.expectedRowVersion) {
      throw new ConflictError("Minh chứng vừa được người khác cập nhật.");
    }
    ev.verified = params.verified;
    ev.verifiedByUserId = params.verified ? params.actor.id : undefined;
    ev.verifiedByName = params.verified ? params.actor.fullName : undefined;
    ev.verifiedAt = params.verified ? new Date().toISOString() : undefined;
    ev.rowVersion += 1;
    this.store.auditLogs.unshift(params.log);

    const currentPeriod = this.store.periods.find((p) => p.isCurrent) || this.store.periods[0];
    const scores = currentPeriod ? recomputeScoresForPeriod(this.store, currentPeriod) : [];
    return { evidence: structuredClone(ev), partnerScores: structuredClone(scores) };
  }

  async saveRubricEvaluation(params: {
    periodId: string;
    partnerId: string;
    dimension: "OUTCOME" | "IMPACT";
    level: RubricLevel;
    reason: string;
    evidenceIds: string[];
    actor: User;
    log: AuditLog;
  }): Promise<{ evaluation: RubricEvaluation; partnerScores: PartnerScoreResult[] }> {
    const period = this.store.periods.find((p) => p.id === params.periodId);
    if (!period) throw new ValidationError("Không tìm thấy kỳ đánh giá.");
    if (period.isLocked) {
      throw new ConflictError(`Kỳ "${period.name}" đã chốt, không thể chấm lại.`);
    }
    const partner = this.store.partners.find((p) => p.id === params.partnerId);
    if (!partner) throw new ValidationError("Không tìm thấy đối tác.");
    if (params.actor.role === "DON_VI" || params.actor.unitId === partner.unitId) {
      throw new ForbiddenError("Người chấm không được thuộc đơn vị được chấm.");
    }
    if (!params.reason.trim()) {
      throw new ValidationError("Bắt buộc nhập lý do chấm.");
    }
    const validEvIds = params.evidenceIds.filter((id) =>
      this.store.evidences.some((e) => e.id === id && e.partnerId === params.partnerId && e.verified)
    );
    if (validEvIds.length === 0) {
      throw new ValidationError("Bắt buộc gắn ít nhất 1 minh chứng đã xác nhận.");
    }

    const evalObj: RubricEvaluation = {
      id: `rb-${params.periodId}-${params.partnerId}-${params.dimension.toLowerCase()}`,
      periodId: params.periodId,
      partnerId: params.partnerId,
      unitId: partner.unitId,
      dimension: params.dimension,
      level: params.level,
      reason: params.reason.trim(),
      evidenceIds: validEvIds,
      scoredByUserId: params.actor.id,
      scoredByName: params.actor.fullName,
      scoredByUnitId: params.actor.unitId,
      scoredAt: new Date().toISOString(),
    };
    this.store.rubricEvaluations = [
      ...this.store.rubricEvaluations.filter(
        (r) => !(r.periodId === params.periodId && r.partnerId === params.partnerId && r.dimension === params.dimension)
      ),
      evalObj,
    ];
    this.store.auditLogs.unshift(params.log);
    const scores = recomputeScoresForPeriod(this.store, period);
    return { evaluation: structuredClone(evalObj), partnerScores: structuredClone(scores) };
  }

  async updatePeriodWeights(
    periodId: string,
    weights: ScoreWeights,
    log: AuditLog
  ): Promise<{ period: EvaluationPeriod; partnerScores: PartnerScoreResult[] }> {
    const check = validateWeights(weights);
    if (!check.valid) throw new ValidationError(check.error);
    const period = this.store.periods.find((p) => p.id === periodId);
    if (!period) throw new DatabaseError("Không tìm thấy kỳ đánh giá.");
    if (period.isLocked) {
      throw new ConflictError(`Kỳ "${period.name}" đã chốt, không thể thay đổi trọng số.`);
    }
    period.weights = { ...weights };
    const scores = recomputeScoresForPeriod(this.store, period);
    this.store.auditLogs.unshift(log);
    return { period: structuredClone(period), partnerScores: structuredClone(scores) };
  }

  async lockPeriod(periodId: string, actor: User, log: AuditLog): Promise<PeriodSnapshot> {
    const period = this.store.periods.find((p) => p.id === periodId);
    if (!period) throw new ValidationError("Không tìm thấy kỳ đánh giá.");
    if (period.isLocked) throw new ConflictError(`Kỳ "${period.name}" đã được chốt.`);
    const nowIso = new Date().toISOString();
    const scores = recomputeScoresForPeriod(this.store, period);
    period.isLocked = true;
    period.lockedAt = nowIso;
    period.lockedBy = actor.fullName;
    const snapshot: PeriodSnapshot = {
      periodId,
      lockedAt: nowIso,
      lockedBy: actor.fullName,
      weights: { ...period.weights },
      formulaVersion: "v2-linked-chain",
      scores: structuredClone(scores),
    };
    this.store.periodSnapshots = [
      ...this.store.periodSnapshots.filter((s) => s.periodId !== periodId),
      snapshot,
    ];
    this.store.auditLogs.unshift(log);
    return structuredClone(snapshot);
  }

  async saveReminders(logs: ReminderLog[], auditLog?: AuditLog): Promise<ReminderLog[]> {
    const keys = new Set(this.store.reminders.map((r) => `${r.agreementId}:${r.thresholdDays}`));
    const created: ReminderLog[] = [];
    for (const r of logs) {
      const k = `${r.agreementId}:${r.thresholdDays}`;
      if (keys.has(k)) continue;
      keys.add(k);
      this.store.reminders.unshift(r);
      created.push(r);
    }
    if (created.length > 0 && auditLog) this.store.auditLogs.unshift(auditLog);
    return created;
  }

  async appendAuditLog(log: AuditLog): Promise<void> {
    this.store.auditLogs.unshift(log);
  }

  async resetDemoData(actor: User): Promise<string> {
    const nowIso = new Date().toISOString();
    this.store = createDemoStore();
    this.store.lastResetAt = nowIso;
    this.store.auditLogs.unshift({
      id: `log-reset-${Date.now()}`,
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      actorUnitId: actor.unitId,
      action: "RESET_DEMO",
      entityType: "SYSTEM",
      entityId: "demo-store",
      summary: `${actor.fullName} đã khôi phục dữ liệu DEMO.`,
      createdAt: nowIso,
    });
    return nowIso;
  }

  async restoreFullBackup(params: {
    data: CoopHubStore;
    funds: ScholarshipFund[];
    evidenceFiles: BackupEvidenceFile[];
    actor: User;
    __testFailOnStep?: "AFTER_AGREEMENTS" | "ON_EVIDENCE_FILE";
  }): Promise<RestoreBackupResult> {
    const { data, funds, evidenceFiles, actor, __testFailOnStep } = params;
    // Kiểm tra toàn vẹn TRƯỚC khi sửa bất kỳ dữ liệu nào
    validateBackupIntegrity({ data, funds, evidenceFiles });

    // Tạo bản chụp toàn bộ (store, passwordHashes, funds, evidenceFiles) để rollback nếu có lỗi
    const snapshot = structuredClone(this.store);
    const pwdSnapshot = new Map(this.passwordHashes);
    const fundsSnapshot = structuredClone(await listFunds());
    const filesSnapshot = structuredClone(await listAllPrivateEvidenceFiles());
    try {
      const nextStore = structuredClone(data);
      // Giữ nguyên passwordHash hiện có; tài khoản mới không có hash sẽ bị khóa fail-closed
      for (const usr of nextStore.users) {
        if (!this.passwordHashes.has(usr.id)) {
          this.passwordHashes.set(usr.id, "LOCKED_NO_ENV_PASSWORD");
        }
      }
      if (__testFailOnStep === "AFTER_AGREEMENTS") {
        throw new DatabaseError("Lỗi kiểm thử sau khi ghi thỏa thuận (rollback toàn bộ).");
      }
      await replaceAllFunds(funds);
      if (__testFailOnStep === "ON_EVIDENCE_FILE") {
        throw new DatabaseError("Lỗi kiểm thử khi ghi tệp minh chứng (rollback toàn bộ).");
      }
      await restorePrivateEvidenceFiles(evidenceFiles);

      this.store = nextStore;
      this.store.auditLogs.unshift({
        id: `log-restore-${Date.now()}`,
        actorId: actor.id,
        actorName: actor.fullName,
        actorRole: actor.role,
        actorUnitId: actor.unitId,
        action: "RESTORE_BACKUP",
        entityType: "SYSTEM",
        entityId: "full-backup",
        summary: `${actor.fullName} đã khôi phục toàn bộ dữ liệu nghiệp vụ, ${funds.length} quỹ và ${evidenceFiles.length} tệp minh chứng (giữ nguyên mật khẩu hiện có).`,
        createdAt: new Date().toISOString(),
      });
      return {
        units: nextStore.units.length,
        users: nextStore.users.length,
        partners: nextStore.partners.length,
        agreements: nextStore.agreements.length,
        commitments: nextStore.commitments.length,
        activities: nextStore.activities.length,
        evidences: nextStore.evidences.length,
        rubricEvaluations: (nextStore.rubricEvaluations || []).length,
        periods: nextStore.periods.length,
        funds: funds.length,
        evidenceFiles: evidenceFiles.length,
      };
    } catch (err) {
      // Rollback toàn bộ store, mật khẩu, quỹ và tệp minh chứng
      this.store = snapshot;
      this.passwordHashes = pwdSnapshot;
      await replaceAllFunds(fundsSnapshot);
      for (const f of await listAllPrivateEvidenceFiles()) {
        deletePrivateEvidenceFileMemory(f.evidenceId);
      }
      await restorePrivateEvidenceFiles(filesSnapshot);
      throw err;
    }
  }
}

export function getRepository(): CoopHubRepository {
  if (getDatabaseUrl()) {
    return new NeonRelationalRepository();
  }
  if (!globalThis.__tbuMemoryRepo) {
    globalThis.__tbuMemoryRepo = new MemoryRelationalRepository();
  }
  return globalThis.__tbuMemoryRepo;
}

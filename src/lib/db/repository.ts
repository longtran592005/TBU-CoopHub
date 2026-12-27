import { Pool, PoolClient } from "@neondatabase/serverless";
import { createDemoStore, getDemoUserPasswordFromEnv } from "../demo-data";
import { ConflictError, DatabaseError } from "../errors";
import { hashPassword } from "../password";
import { calculatePartnerScore, validateWeights } from "../scoring";
import {
  Agreement,
  AgreementStatus,
  AuditLog,
  Commitment,
  CoopHubStore,
  EvaluationPeriod,
  Partner,
  PartnerScoreResult,
  ReminderLog,
  ROLE_LABELS,
  Role,
  ScoreWeights,
  Unit,
  User,
} from "../types";
import { MIGRATIONS } from "./migrations";

export interface UserWithPassword extends User {
  passwordHash: string;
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
  updateCommitmentWithLock(params: {
    id: string;
    expectedRowVersion: number;
    achievedValue?: number | null;
    evidenceNote?: string;
    verified?: boolean;
    verifiedBy?: string;
    log: AuditLog;
  }): Promise<Commitment>;
  updatePeriodWeights(
    periodId: string,
    weights: ScoreWeights,
    log: AuditLog
  ): Promise<{ period: EvaluationPeriod; partnerScores: PartnerScoreResult[] }>;
  saveReminders(logs: ReminderLog[], auditLog?: AuditLog): Promise<ReminderLog[]>;
  appendAuditLog(log: AuditLog): Promise<void>;
  resetDemoData(actor: User): Promise<string>;
}

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

export function getStorageMode(): "neon-postgres" | "memory-relational" {
  return getDatabaseUrl() ? "neon-postgres" : "memory-relational";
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

/* ============================================================
 * NEON POSTGRES RELATIONAL REPOSITORY (Transactions + Locking)
 * ============================================================ */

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
    if (err instanceof ConflictError || err instanceof DatabaseError) {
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

      // Kiểm tra nếu chưa có đơn vị nào thì seed dữ liệu DEMO ban đầu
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
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.code, u.name, u.shortName, u.description, JSON.stringify(u.majors || [])]
      );
    }

    for (const usr of seed.users) {
      const envPass = getDemoUserPasswordFromEnv(usr.id);
      const passwordHash = envPass
        ? await hashPassword(envPass)
        : "LOCKED_NO_ENV_PASSWORD";
      await client.query(
        `INSERT INTO users (id, email, full_name, password_hash, role, unit_id, title, is_demo, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE)
         ON CONFLICT (id) DO NOTHING`,
        [
          usr.id,
          usr.email,
          usr.fullName,
          passwordHash,
          usr.role,
          usr.unitId,
          usr.title,
          usr.isDemo,
        ]
      );
    }

    for (const p of seed.partners) {
      await client.query(
        `INSERT INTO partners (id, name, country, type, scope, unit_id, access_level, contact_name, contact_email, website, notes, is_demo, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (id) DO NOTHING`,
        [
          p.id,
          p.name,
          p.country,
          p.type,
          p.scope,
          p.unitId,
          p.accessLevel,
          p.contactName,
          p.contactEmail,
          p.website || "",
          p.notes || "",
          p.isDemo,
          p.createdAt,
        ]
      );
    }

    for (const ag of seed.agreements) {
      await client.query(
        `INSERT INTO agreements (id, code, title, partner_id, unit_id, access_level, status, signed_date, expiry_date, is_signed, version, row_version, summary, created_by, updated_at, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT (id) DO NOTHING`,
        [
          ag.id,
          ag.code,
          ag.title,
          ag.partnerId,
          ag.unitId,
          ag.accessLevel,
          ag.status,
          ag.signedDate || null,
          ag.expiryDate || null,
          ag.isSigned,
          ag.version,
          ag.rowVersion,
          ag.summary,
          ag.createdBy,
          ag.updatedAt,
          ag.isDemo,
        ]
      );
      for (const v of ag.versions) {
        await client.query(
          `INSERT INTO agreement_versions (id, agreement_id, version, file_name, note, uploaded_by, uploaded_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO NOTHING`,
          [v.id, v.agreementId, v.version, v.fileName, v.note, v.uploadedBy, v.uploadedAt]
        );
      }
    }

    for (const cm of seed.commitments) {
      await client.query(
        `INSERT INTO commitments (id, agreement_id, partner_id, unit_id, title, stage, target_value, achieved_value, unit_label, evidence_note, verified, verified_by, updated_at, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         ON CONFLICT (id) DO NOTHING`,
        [
          cm.id,
          cm.agreementId,
          cm.partnerId,
          cm.unitId,
          cm.title,
          cm.stage,
          cm.targetValue,
          cm.achievedValue,
          cm.unitLabel,
          cm.evidenceNote,
          cm.verified,
          cm.verifiedBy || null,
          cm.updatedAt,
          cm.rowVersion,
          cm.isDemo,
        ]
      );
    }

    for (const per of seed.periods) {
      await client.query(
        `INSERT INTO evaluation_periods (id, name, start_date, end_date, weight_execution, weight_output, weight_impact, weight_continuity, is_current)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (id) DO NOTHING`,
        [
          per.id,
          per.name,
          per.startDate,
          per.endDate,
          per.weights.execution,
          per.weights.output,
          per.weights.impact,
          per.weights.continuity,
          per.isCurrent,
        ]
      );
    }

    for (const sc of seed.partnerScores) {
      await client.query(
        `INSERT INTO partner_scores (id, period_id, partner_id, score_execution, score_output, score_impact, score_continuity, weights_snapshot, total_score, classification, classification_label, rationale, computed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12::jsonb,$13)
         ON CONFLICT (id) DO NOTHING`,
        [
          sc.id,
          sc.periodId,
          sc.partnerId,
          sc.inputs.execution,
          sc.inputs.output,
          sc.inputs.impact,
          sc.inputs.continuity,
          JSON.stringify(sc.weightsSnapshot),
          sc.totalScore,
          sc.classification,
          sc.classificationLabel,
          JSON.stringify(sc.rationale),
          sc.computedAt,
        ]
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
    };
  }

  async findUserById(id: string): Promise<User | null> {
    await this.ensureMigratedAndSeeded();
    const res = await getPool().query(
      "SELECT id, email, full_name, role, unit_id, title, is_demo FROM users WHERE id = $1 AND active = TRUE LIMIT 1",
      [id]
    );
    if (res.rows.length === 0) return null;
    return this.mapUserRow(res.rows[0]);
  }

  async findUserByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
    await this.ensureMigratedAndSeeded();
    const normalized = email.trim().toLowerCase();
    const res = await getPool().query(
      "SELECT id, email, full_name, password_hash, role, unit_id, title, is_demo FROM users WHERE LOWER(email) = $1 AND active = TRUE LIMIT 1",
      [normalized]
    );
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    const userId = String(row.id);
    let passwordHash = String(row.password_hash || "");

    // Tự động mở khóa tài khoản DEMO đang LOCKED_NO_ENV_PASSWORD khi biến môi trường đã được cấu hình
    if (
      Boolean(row.is_demo) &&
      (!passwordHash || passwordHash === "LOCKED_NO_ENV_PASSWORD")
    ) {
      const envPass = getDemoUserPasswordFromEnv(userId);
      if (envPass) {
        passwordHash = await hashPassword(envPass);
        await this.updateUserPasswordHash(userId, passwordHash);
      }
    }

    return {
      ...this.mapUserRow(row),
      passwordHash,
    };
  }

  async updateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
    await this.ensureMigratedAndSeeded();
    await withTransaction(async (client) => {
      await client.query(
        "UPDATE users SET password_hash = $1 WHERE id = $2",
        [passwordHash, userId]
      );
    });
  }

  async checkLoginRateLimit(
    key: string,
    maxAttempts: number,
    windowMs: number
  ): Promise<RateLimitStatus> {
    await this.ensureMigratedAndSeeded();
    const res = await getPool().query(
      "SELECT attempts, window_start, locked_until FROM login_rate_limits WHERE rate_key = $1 LIMIT 1",
      [key]
    );
    if (res.rows.length === 0) {
      return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    }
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
    if (now - windowStartMs > windowMs) {
      return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    }
    const attempts = Number(row.attempts);
    return {
      allowed: attempts < maxAttempts,
      attempts,
      retryAfterSeconds: attempts >= maxAttempts ? Math.ceil(windowMs / 1000) : 0,
    };
  }

  async recordFailedLogin(
    key: string,
    maxAttempts: number,
    windowMs: number
  ): Promise<RateLimitStatus> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const now = new Date();
      const nowMs = now.getTime();
      const curRes = await client.query(
        "SELECT attempts, window_start, locked_until FROM login_rate_limits WHERE rate_key = $1 FOR UPDATE",
        [key]
      );

      let attempts = 1;
      let windowStart = now;
      if (curRes.rows.length > 0) {
        const cur = curRes.rows[0];
        const prevStartMs = new Date(cur.window_start).getTime();
        if (nowMs - prevStartMs <= windowMs) {
          attempts = Number(cur.attempts) + 1;
          windowStart = new Date(prevStartMs);
        }
      }

      const lockedUntil =
        attempts >= maxAttempts ? new Date(nowMs + windowMs) : null;

      await client.query(
        `INSERT INTO login_rate_limits (rate_key, attempts, window_start, locked_until, updated_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (rate_key) DO UPDATE
         SET attempts = EXCLUDED.attempts,
             window_start = EXCLUDED.window_start,
             locked_until = EXCLUDED.locked_until,
             updated_at = EXCLUDED.updated_at`,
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
      periodsRes,
      scoresRes,
      auditRes,
      metaRes,
    ] = await Promise.all([
      pool.query("SELECT * FROM units ORDER BY id"),
      pool.query("SELECT id, email, full_name, role, unit_id, title, is_demo FROM users ORDER BY id"),
      pool.query("SELECT * FROM partners ORDER BY created_at DESC"),
      pool.query("SELECT * FROM agreements ORDER BY updated_at DESC"),
      pool.query("SELECT * FROM agreement_versions ORDER BY version DESC"),
      pool.query("SELECT * FROM reminders ORDER BY sent_at DESC"),
      pool.query("SELECT * FROM commitments ORDER BY updated_at DESC"),
      pool.query("SELECT * FROM evaluation_periods ORDER BY start_date DESC"),
      pool.query("SELECT * FROM partner_scores ORDER BY computed_at DESC"),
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
      stage: c.stage,
      targetValue: Number(c.target_value),
      achievedValue: c.achieved_value === null ? null : Number(c.achieved_value),
      unitLabel: String(c.unit_label),
      evidenceNote: String(c.evidence_note || ""),
      verified: Boolean(c.verified),
      verifiedBy: c.verified_by ? String(c.verified_by) : undefined,
      updatedAt: isoDateTime(c.updated_at),
      rowVersion: Number(c.row_version),
      isDemo: Boolean(c.is_demo),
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
    }));

    const partnerScores: PartnerScoreResult[] = scoresRes.rows.map((s) => ({
      id: String(s.id),
      periodId: String(s.period_id),
      partnerId: String(s.partner_id),
      inputs: {
        execution: s.score_execution === null ? null : Number(s.score_execution),
        output: s.score_output === null ? null : Number(s.score_output),
        impact: s.score_impact === null ? null : Number(s.score_impact),
        continuity: s.score_continuity === null ? null : Number(s.score_continuity),
      },
      weightsSnapshot: s.weights_snapshot as ScoreWeights,
      totalScore: s.total_score === null ? null : Number(s.total_score),
      classification: s.classification,
      classificationLabel: String(s.classification_label),
      rationale: Array.isArray(s.rationale) ? s.rationale : [],
      computedAt: isoDateTime(s.computed_at),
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

    return {
      units,
      users,
      partners,
      agreements,
      reminders,
      commitments,
      periods,
      partnerScores,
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
        [
          partner.id,
          partner.name,
          partner.country,
          partner.type,
          partner.scope,
          partner.unitId,
          partner.accessLevel,
          partner.contactName,
          partner.contactEmail,
          partner.website || "",
          partner.notes || "",
          partner.isDemo,
          partner.createdAt,
        ]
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
        [
          agreement.id,
          agreement.code,
          agreement.title,
          agreement.partnerId,
          agreement.unitId,
          agreement.accessLevel,
          agreement.status,
          agreement.signedDate || null,
          agreement.expiryDate || null,
          agreement.isSigned,
          agreement.version,
          agreement.rowVersion,
          agreement.summary,
          agreement.createdBy,
          agreement.updatedAt,
          agreement.isDemo,
        ]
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
      const currentRes = await client.query(
        "SELECT * FROM agreements WHERE id = $1 FOR UPDATE",
        [params.id]
      );
      if (currentRes.rows.length === 0) {
        throw new DatabaseError("Không tìm thấy thỏa thuận.");
      }
      const cur = currentRes.rows[0];
      const currentRowVersion = Number(cur.row_version);
      if (currentRowVersion !== params.expectedRowVersion) {
        throw new ConflictError(
          `Thỏa thuận ${cur.code} vừa được người dùng khác cập nhật (phiên bản hiện tại: ${currentRowVersion}). Vui lòng tải lại trước khi lưu.`
        );
      }

      const nextStatus = params.nextStatus || (cur.status as AgreementStatus);
      const nextIsSigned = params.marksSigned ? true : Boolean(cur.is_signed);
      const nextSignedDate = params.marksSigned
        ? isoDateOnly(cur.signed_date) || new Date().toISOString().slice(0, 10)
        : isoDateOnly(cur.signed_date);
      const nextFileVersion = params.newVersionFile
        ? Number(cur.version) + 1
        : Number(cur.version);
      const nowIso = new Date().toISOString();

      const updateRes = await client.query(
        `UPDATE agreements
         SET status = $1,
             is_signed = $2,
             signed_date = $3,
             version = $4,
             row_version = row_version + 1,
             updated_at = $5
         WHERE id = $6 AND row_version = $7
         RETURNING *`,
        [
          nextStatus,
          nextIsSigned,
          nextSignedDate,
          nextFileVersion,
          nowIso,
          params.id,
          params.expectedRowVersion,
        ]
      );

      if (updateRes.rowCount === 0) {
        throw new ConflictError();
      }

      if (params.newVersionFile) {
        await client.query(
          `INSERT INTO agreement_versions (id, agreement_id, version, file_name, note, uploaded_by, uploaded_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            `ver-${Date.now()}`,
            params.id,
            nextFileVersion,
            params.newVersionFile.fileName,
            params.newVersionFile.note,
            params.newVersionFile.uploadedBy,
            nowIso,
          ]
        );
      }

      await insertAuditLogTx(client, params.log);

      const verRes = await client.query(
        "SELECT * FROM agreement_versions WHERE agreement_id = $1 ORDER BY version DESC",
        [params.id]
      );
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
        `INSERT INTO commitments (id, agreement_id, partner_id, unit_id, title, stage, target_value, achieved_value, unit_label, evidence_note, verified, verified_by, updated_at, row_version, is_demo)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          commitment.id,
          commitment.agreementId,
          commitment.partnerId,
          commitment.unitId,
          commitment.title,
          commitment.stage,
          commitment.targetValue,
          commitment.achievedValue,
          commitment.unitLabel,
          commitment.evidenceNote,
          commitment.verified,
          commitment.verifiedBy || null,
          commitment.updatedAt,
          commitment.rowVersion,
          commitment.isDemo,
        ]
      );
      await insertAuditLogTx(client, log);
      return commitment;
    });
  }

  async updateCommitmentWithLock(params: {
    id: string;
    expectedRowVersion: number;
    achievedValue?: number | null;
    evidenceNote?: string;
    verified?: boolean;
    verifiedBy?: string;
    log: AuditLog;
  }): Promise<Commitment> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const curRes = await client.query(
        "SELECT * FROM commitments WHERE id = $1 FOR UPDATE",
        [params.id]
      );
      if (curRes.rows.length === 0) {
        throw new DatabaseError("Không tìm thấy cam kết.");
      }
      const cur = curRes.rows[0];
      if (Number(cur.row_version) !== params.expectedRowVersion) {
        throw new ConflictError(
          `Cam kết "${cur.title}" vừa được người khác cập nhật. Vui lòng tải lại trước khi lưu.`
        );
      }

      const nextAchieved =
        params.achievedValue !== undefined
          ? params.achievedValue
          : cur.achieved_value === null
          ? null
          : Number(cur.achieved_value);
      const nextNote =
        params.evidenceNote !== undefined
          ? params.evidenceNote
          : String(cur.evidence_note || "");
      const nextVerified =
        params.verified !== undefined ? params.verified : Boolean(cur.verified);
      const nextVerifiedBy =
        params.verified !== undefined
          ? params.verified
            ? params.verifiedBy || null
            : null
          : cur.verified_by;
      const nowIso = new Date().toISOString();

      const upd = await client.query(
        `UPDATE commitments
         SET achieved_value = $1,
             evidence_note = $2,
             verified = $3,
             verified_by = $4,
             row_version = row_version + 1,
             updated_at = $5
         WHERE id = $6 AND row_version = $7
         RETURNING *`,
        [
          nextAchieved,
          nextNote,
          nextVerified,
          nextVerifiedBy,
          nowIso,
          params.id,
          params.expectedRowVersion,
        ]
      );
      if (upd.rowCount === 0) {
        throw new ConflictError();
      }
      await insertAuditLogTx(client, params.log);
      const row = upd.rows[0];
      return {
        id: String(row.id),
        agreementId: String(row.agreement_id),
        partnerId: String(row.partner_id),
        unitId: String(row.unit_id),
        title: String(row.title),
        stage: row.stage,
        targetValue: Number(row.target_value),
        achievedValue: row.achieved_value === null ? null : Number(row.achieved_value),
        unitLabel: String(row.unit_label),
        evidenceNote: String(row.evidence_note || ""),
        verified: Boolean(row.verified),
        verifiedBy: row.verified_by ? String(row.verified_by) : undefined,
        updatedAt: isoDateTime(row.updated_at),
        rowVersion: Number(row.row_version),
        isDemo: Boolean(row.is_demo),
      };
    });
  }

  async updatePeriodWeights(
    periodId: string,
    weights: ScoreWeights,
    log: AuditLog
  ): Promise<{ period: EvaluationPeriod; partnerScores: PartnerScoreResult[] }> {
    const check = validateWeights(weights);
    if (!check.valid) throw new Error(check.error);
    await this.ensureMigratedAndSeeded();

    return withTransaction(async (client) => {
      const perRes = await client.query(
        `UPDATE evaluation_periods
         SET weight_execution = $1, weight_output = $2, weight_impact = $3, weight_continuity = $4
         WHERE id = $5
         RETURNING *`,
        [weights.execution, weights.output, weights.impact, weights.continuity, periodId]
      );
      if (perRes.rowCount === 0) {
        throw new DatabaseError("Không tìm thấy kỳ đánh giá.");
      }

      const scoresRes = await client.query(
        "SELECT * FROM partner_scores WHERE period_id = $1 FOR UPDATE",
        [periodId]
      );
      const nowIso = new Date().toISOString();
      const updatedScores: PartnerScoreResult[] = [];

      for (const s of scoresRes.rows) {
        const inputs = {
          execution: s.score_execution === null ? null : Number(s.score_execution),
          output: s.score_output === null ? null : Number(s.score_output),
          impact: s.score_impact === null ? null : Number(s.score_impact),
          continuity: s.score_continuity === null ? null : Number(s.score_continuity),
        };
        const calc = calculatePartnerScore(inputs, weights);
        await client.query(
          `UPDATE partner_scores
           SET weights_snapshot = $1::jsonb,
               total_score = $2,
               classification = $3,
               classification_label = $4,
               rationale = $5::jsonb,
               computed_at = $6
           WHERE id = $7`,
          [
            JSON.stringify(calc.weightsSnapshot),
            calc.totalScore,
            calc.classification,
            calc.classificationLabel,
            JSON.stringify(calc.rationale),
            nowIso,
            s.id,
          ]
        );
        updatedScores.push({
          id: String(s.id),
          periodId,
          partnerId: String(s.partner_id),
          inputs,
          weightsSnapshot: calc.weightsSnapshot,
          totalScore: calc.totalScore,
          classification: calc.classification,
          classificationLabel: calc.classificationLabel,
          rationale: calc.rationale,
          computedAt: nowIso,
        });
      }

      await insertAuditLogTx(client, log);
      const perRow = perRes.rows[0];
      return {
        period: {
          id: String(perRow.id),
          name: String(perRow.name),
          startDate: isoDateOnly(perRow.start_date) || "",
          endDate: isoDateOnly(perRow.end_date) || "",
          weights: { ...weights },
          isCurrent: Boolean(perRow.is_current),
        },
        partnerScores: updatedScores,
      };
    });
  }

  async saveReminders(logs: ReminderLog[], auditLog?: AuditLog): Promise<ReminderLog[]> {
    await this.ensureMigratedAndSeeded();
    return withTransaction(async (client) => {
      const inserted: ReminderLog[] = [];
      for (const r of logs) {
        const res = await client.query(
          `INSERT INTO reminders (id, agreement_id, threshold_days, sent_at, recipient_unit_id, message)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (agreement_id, threshold_days) DO NOTHING
           RETURNING id`,
          [r.id, r.agreementId, r.thresholdDays, r.sentAt, r.recipientUnitId, r.message]
        );
        if (res.rowCount && res.rowCount > 0) {
          inserted.push(r);
        }
      }
      if (inserted.length > 0 && auditLog) {
        await insertAuditLogTx(client, auditLog);
      }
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
        TRUNCATE TABLE
          reminders,
          agreement_versions,
          commitments,
          partner_scores,
          agreements,
          partners,
          evaluation_periods,
          audit_logs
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
        summary: `${actor.fullName} đã khôi phục dữ liệu DEMO về trạng thái ban đầu.`,
        createdAt: nowIso,
      });
      await client.query(
        `INSERT INTO system_meta (key, value, updated_at)
         VALUES ('last_reset_at', $1, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [nowIso]
      );
    });
    return nowIso;
  }
}

/* ============================================================
 * IN-MEMORY RELATIONAL ADAPTER (Chỉ dùng cho local dev / unit test
 * khi không cấu hình DATABASE_URL)
 * ============================================================ */

export class MemoryRelationalRepository implements CoopHubRepository {
  readonly mode = "memory-relational" as const;
  private store: CoopHubStore;
  private passwordHashes = new Map<string, string>();
  private rateLimits = new Map<
    string,
    { attempts: number; windowStartMs: number; lockedUntilMs: number | null }
  >();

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
    return this.store.users.find((u) => u.id === id) || null;
  }

  async findUserByEmailWithPassword(email: string): Promise<UserWithPassword | null> {
    const normalized = email.trim().toLowerCase();
    const user = this.store.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) return null;
    const passwordHash = await this.ensurePasswordHash(user.id);
    return { ...user, passwordHash };
  }

  async updateUserPasswordHash(userId: string, passwordHash: string): Promise<void> {
    this.passwordHashes.set(userId, passwordHash);
  }

  async checkLoginRateLimit(
    key: string,
    maxAttempts: number,
    windowMs: number
  ): Promise<RateLimitStatus> {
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
    if (now - entry.windowStartMs > windowMs) {
      return { allowed: true, attempts: 0, retryAfterSeconds: 0 };
    }
    return {
      allowed: entry.attempts < maxAttempts,
      attempts: entry.attempts,
      retryAfterSeconds: entry.attempts >= maxAttempts ? Math.ceil(windowMs / 1000) : 0,
    };
  }

  async recordFailedLogin(
    key: string,
    maxAttempts: number,
    windowMs: number
  ): Promise<RateLimitStatus> {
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
      throw new ConflictError(
        `Thỏa thuận ${ag.code} vừa được người dùng khác cập nhật (phiên bản hiện tại: ${ag.rowVersion}). Vui lòng tải lại trước khi lưu.`
      );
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

  async updateCommitmentWithLock(params: {
    id: string;
    expectedRowVersion: number;
    achievedValue?: number | null;
    evidenceNote?: string;
    verified?: boolean;
    verifiedBy?: string;
    log: AuditLog;
  }): Promise<Commitment> {
    const cm = this.store.commitments.find((c) => c.id === params.id);
    if (!cm) throw new DatabaseError("Không tìm thấy cam kết.");
    if (cm.rowVersion !== params.expectedRowVersion) {
      throw new ConflictError(
        `Cam kết "${cm.title}" vừa được người khác cập nhật. Vui lòng tải lại trước khi lưu.`
      );
    }
    if (params.achievedValue !== undefined) cm.achievedValue = params.achievedValue;
    if (params.evidenceNote !== undefined) cm.evidenceNote = params.evidenceNote;
    if (params.verified !== undefined) {
      cm.verified = params.verified;
      cm.verifiedBy = params.verified ? params.verifiedBy : undefined;
    }
    cm.rowVersion += 1;
    cm.updatedAt = new Date().toISOString();
    this.store.auditLogs.unshift(params.log);
    return structuredClone(cm);
  }

  async updatePeriodWeights(
    periodId: string,
    weights: ScoreWeights,
    log: AuditLog
  ): Promise<{ period: EvaluationPeriod; partnerScores: PartnerScoreResult[] }> {
    const period = this.store.periods.find((p) => p.id === periodId);
    if (!period) throw new DatabaseError("Không tìm thấy kỳ đánh giá.");
    period.weights = { ...weights };
    const nowIso = new Date().toISOString();
    this.store.partnerScores = this.store.partnerScores.map((sc) => {
      if (sc.periodId !== periodId) return sc;
      const calc = calculatePartnerScore(sc.inputs, weights);
      return {
        ...sc,
        weightsSnapshot: calc.weightsSnapshot,
        totalScore: calc.totalScore,
        classification: calc.classification,
        classificationLabel: calc.classificationLabel,
        rationale: calc.rationale,
        computedAt: nowIso,
      };
    });
    this.store.auditLogs.unshift(log);
    return {
      period: structuredClone(period),
      partnerScores: structuredClone(
        this.store.partnerScores.filter((s) => s.periodId === periodId)
      ),
    };
  }

  async saveReminders(logs: ReminderLog[], auditLog?: AuditLog): Promise<ReminderLog[]> {
    const keys = new Set(
      this.store.reminders.map((r) => `${r.agreementId}:${r.thresholdDays}`)
    );
    const created: ReminderLog[] = [];
    for (const r of logs) {
      const k = `${r.agreementId}:${r.thresholdDays}`;
      if (keys.has(k)) continue;
      keys.add(k);
      this.store.reminders.unshift(r);
      created.push(r);
    }
    if (created.length > 0 && auditLog) {
      this.store.auditLogs.unshift(auditLog);
    }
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
      summary: `${actor.fullName} đã khôi phục dữ liệu DEMO về trạng thái ban đầu.`,
      createdAt: nowIso,
    });
    return nowIso;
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

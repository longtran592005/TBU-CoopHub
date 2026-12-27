import { neon } from "@neondatabase/serverless";
import { DEMO_SCHOLARSHIP_FUNDS, ScholarshipFund } from "./funds";

const g = globalThis as typeof globalThis & {
  __tbuFundsMemory?: ScholarshipFund[];
};

function getMemoryFunds(): ScholarshipFund[] {
  if (!g.__tbuFundsMemory) {
    g.__tbuFundsMemory = DEMO_SCHOLARSHIP_FUNDS.map((f) => ({ ...f }));
  }
  return g.__tbuFundsMemory;
}

function getSql() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  return neon(url);
}

interface FundRow {
  id: string;
  partner_id: string;
  agreement_id: string;
  source_name: string;
  year: number;
  committed_amount_vnd: string | number;
  disbursed_amount_vnd: string | number;
  recipient_count: number;
  purpose: string;
  is_demo: boolean;
}

function mapRow(r: FundRow): ScholarshipFund {
  return {
    id: r.id,
    partnerId: r.partner_id,
    agreementId: r.agreement_id,
    sourceName: r.source_name,
    year: Number(r.year),
    committedAmountVnd: Number(r.committed_amount_vnd),
    disbursedAmountVnd: Number(r.disbursed_amount_vnd),
    recipientCount: Number(r.recipient_count),
    purpose: r.purpose,
    isDemo: Boolean(r.is_demo),
  };
}

export async function listFunds(): Promise<ScholarshipFund[]> {
  const sql = getSql();
  if (!sql) return [...getMemoryFunds()];
  const rows = (await sql`
    SELECT id, partner_id, agreement_id, source_name, year,
           committed_amount_vnd, disbursed_amount_vnd, recipient_count, purpose, is_demo
    FROM scholarship_funds
    ORDER BY year DESC, id ASC
  `) as FundRow[];
  return rows.map(mapRow);
}

export async function upsertFund(fund: ScholarshipFund): Promise<ScholarshipFund> {
  const sql = getSql();
  if (!sql) {
    const list = getMemoryFunds();
    const idx = list.findIndex((x) => x.id === fund.id);
    if (idx >= 0) list[idx] = { ...fund };
    else list.push({ ...fund });
    return { ...fund };
  }
  await sql`
    INSERT INTO scholarship_funds (
      id, partner_id, agreement_id, source_name, year,
      committed_amount_vnd, disbursed_amount_vnd, recipient_count, purpose, is_demo, updated_at
    )
    VALUES (
      ${fund.id}, ${fund.partnerId}, ${fund.agreementId}, ${fund.sourceName}, ${fund.year},
      ${fund.committedAmountVnd}, ${fund.disbursedAmountVnd}, ${fund.recipientCount}, ${fund.purpose}, ${fund.isDemo}, NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      partner_id = EXCLUDED.partner_id,
      agreement_id = EXCLUDED.agreement_id,
      source_name = EXCLUDED.source_name,
      year = EXCLUDED.year,
      committed_amount_vnd = EXCLUDED.committed_amount_vnd,
      disbursed_amount_vnd = EXCLUDED.disbursed_amount_vnd,
      recipient_count = EXCLUDED.recipient_count,
      purpose = EXCLUDED.purpose,
      is_demo = EXCLUDED.is_demo,
      updated_at = NOW()
  `;
  return fund;
}

export async function replaceAllFunds(funds: ScholarshipFund[]): Promise<void> {
  const sql = getSql();
  if (!sql) {
    g.__tbuFundsMemory = funds.map((f) => ({ ...f }));
    return;
  }
  await sql`DELETE FROM scholarship_funds`;
  for (const f of funds) {
    await upsertFund(f);
  }
}

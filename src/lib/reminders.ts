import { Agreement, ReminderLog } from "./types";

export const REMINDER_THRESHOLDS: Array<90 | 60 | 30> = [90, 60, 30];

export function daysUntil(dateStr: string | null | undefined, now = new Date()): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - now.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export interface PendingReminder {
  agreementId: string;
  agreementCode: string;
  title: string;
  unitId: string;
  expiryDate: string;
  daysLeft: number;
  thresholdDays: 90 | 60 | 30;
}

export function computePendingReminders(
  agreements: Agreement[],
  existingLogs: ReminderLog[],
  now = new Date()
): PendingReminder[] {
  const sentKeys = new Set(
    existingLogs.map((l) => `${l.agreementId}:${l.thresholdDays}`)
  );

  const pending: PendingReminder[] = [];

  for (const ag of agreements) {
    if (ag.status !== "HIEU_LUC" && ag.status !== "GIA_HAN") continue;
    const daysLeft = daysUntil(ag.expiryDate, now);
    if (daysLeft === null || daysLeft < 0 || daysLeft > 90) continue;

    // Pick the tightest threshold reached (30 -> 60 -> 90)
    const threshold: 90 | 60 | 30 =
      daysLeft <= 30 ? 30 : daysLeft <= 60 ? 60 : 90;

    const key = `${ag.id}:${threshold}`;
    if (sentKeys.has(key)) continue;

    pending.push({
      agreementId: ag.id,
      agreementCode: ag.code,
      title: ag.title,
      unitId: ag.unitId,
      expiryDate: ag.expiryDate || "",
      daysLeft,
      thresholdDays: threshold,
    });
  }

  return pending.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function createReminderLogs(
  pending: PendingReminder[],
  existingLogs: ReminderLog[],
  now = new Date()
): ReminderLog[] {
  const sentKeys = new Set(
    existingLogs.map((l) => `${l.agreementId}:${l.thresholdDays}`)
  );
  const created: ReminderLog[] = [];

  for (const item of pending) {
    const key = `${item.agreementId}:${item.thresholdDays}`;
    if (sentKeys.has(key)) continue;
    sentKeys.add(key);

    created.push({
      id: `rem-${item.agreementId}-${item.thresholdDays}`,
      agreementId: item.agreementId,
      thresholdDays: item.thresholdDays,
      sentAt: now.toISOString(),
      recipientUnitId: item.unitId,
      message: `Nhắc hạn ${item.thresholdDays} ngày: Thỏa thuận ${item.agreementCode} (${item.title}) còn ${item.daysLeft} ngày hết hiệu lực.`,
    });
  }

  return created;
}

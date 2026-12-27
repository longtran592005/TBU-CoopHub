import { Agreement, Evidence, User } from "./types";
import { PendingReminder } from "./reminders";

export interface RoleTaskItem {
  id: string;
  title: string;
  category: "THOA_THUAN" | "MINH_CHUNG" | "NHAC_HAN";
  priority: "HIGH" | "NORMAL";
  targetTab: "agreements" | "scoring";
  targetId?: string;
}

export function buildMyTasks(
  user: User,
  agreements: Agreement[],
  evidences: Evidence[],
  pendingReminders: PendingReminder[]
): RoleTaskItem[] {
  const tasks: RoleTaskItem[] = [];

  if (user.role === "DON_VI") {
    for (const ag of agreements) {
      if (ag.unitId === user.unitId && ag.status === "NHAP") {
        tasks.push({
          id: `task-ag-${ag.id}`,
          title: `Hoàn thiện và gửi đề xuất ${ag.code}`,
          category: "THOA_THUAN",
          priority: "NORMAL",
          targetTab: "agreements",
          targetId: ag.id,
        });
      }
    }
  }

  if (user.role === "HTPT" || user.role === "ADMIN") {
    for (const ag of agreements) {
      if (ag.status === "DE_XUAT") {
        tasks.push({
          id: `task-review-${ag.id}`,
          title: `Thẩm định thỏa thuận ${ag.code}`,
          category: "THOA_THUAN",
          priority: "HIGH",
          targetTab: "agreements",
          targetId: ag.id,
        });
      }
    }
    for (const ev of evidences) {
      if (!ev.verified && ev.uploadedByUserId !== user.id) {
        tasks.push({
          id: `task-ev-${ev.id}`,
          title: `Xác nhận minh chứng: ${ev.title}`,
          category: "MINH_CHUNG",
          priority: "NORMAL",
          targetTab: "scoring",
          targetId: ev.agreementId,
        });
      }
    }
  }

  if (user.role === "BGH" || user.role === "ADMIN") {
    for (const ag of agreements) {
      if (ag.status === "THAM_DINH") {
        tasks.push({
          id: `task-approve-${ag.id}`,
          title: `Phê duyệt hiệu lực ${ag.code}`,
          category: "THOA_THUAN",
          priority: "HIGH",
          targetTab: "agreements",
          targetId: ag.id,
        });
      }
    }
  }

  for (const r of pendingReminders) {
    if (user.role !== "DON_VI" || r.unitId === user.unitId) {
      tasks.push({
        id: `task-rem-${r.agreementId}-${r.thresholdDays}`,
        title: `Sắp hết hạn (${r.daysLeft} ngày): ${r.agreementCode}`,
        category: "NHAC_HAN",
        priority: r.thresholdDays <= 30 ? "HIGH" : "NORMAL",
        targetTab: "agreements",
        targetId: r.agreementId,
      });
    }
  }

  return tasks;
}

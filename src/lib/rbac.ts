import { AccessLevel, Role, User } from "./types";

export interface AccessControlledRecord {
  unitId: string;
  accessLevel: AccessLevel;
}

const GLOBAL_VIEW_ROLES: Role[] = ["ADMIN", "BGH", "HTPT"];

export function canViewRecord(
  user: User,
  record: AccessControlledRecord
): boolean {
  if (GLOBAL_VIEW_ROLES.includes(user.role)) {
    return true;
  }
  if (record.accessLevel === "CONG_KHAI") {
    return true;
  }
  return user.unitId === record.unitId;
}

export function canEditUnitRecord(
  user: User,
  record: AccessControlledRecord
): boolean {
  if (user.role === "ADMIN" || user.role === "HTPT") {
    return true;
  }
  if (user.role === "BGH") {
    return false;
  }
  return user.unitId === record.unitId;
}

export function canConfigureWeights(user: User): boolean {
  return user.role === "ADMIN" || user.role === "HTPT" || user.role === "BGH";
}

export function canResetDemo(user: User): boolean {
  return user.role === "ADMIN";
}

export function filterVisibleRecords<T extends AccessControlledRecord>(
  user: User,
  records: T[]
): T[] {
  return records.filter((item) => canViewRecord(user, item));
}

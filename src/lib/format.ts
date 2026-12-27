/**
 * Định dạng ngày chuẩn Việt Nam: dd/mm/yyyy
 */
export function formatDateVN(input: string | Date | null | undefined): string {
  if (!input) return "—";
  if (typeof input === "string") {
    const m = input.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return `${m[3]}/${m[2]}/${m[1]}`;
    }
    const d = new Date(input);
    if (Number.isNaN(d.getTime())) return input;
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }
  if (Number.isNaN(input.getTime())) return "—";
  return `${String(input.getDate()).padStart(2, "0")}/${String(input.getMonth() + 1).padStart(2, "0")}/${input.getFullYear()}`;
}

/**
 * Định dạng ngày giờ chuẩn Việt Nam: dd/mm/yyyy HH:mm
 */
export function formatDateTimeVN(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "—";
  const datePart = formatDateVN(d);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${datePart} ${hh}:${mm}`;
}

/**
 * Xác định quý (1..4) theo ngày ISO YYYY-MM-DD
 */
export function getQuarterFromDate(dateStr: string): 1 | 2 | 3 | 4 {
  const m = dateStr.match(/^\d{4}-(\d{2})-/);
  const month = m ? Number(m[1]) : new Date(dateStr).getMonth() + 1;
  if (month <= 3) return 1;
  if (month <= 6) return 2;
  if (month <= 9) return 3;
  return 4;
}

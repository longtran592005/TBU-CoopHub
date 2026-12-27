import fs from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { formatDateVN } from "./format";
import { buildScopedReportRows } from "./reports";
import { CoopHubStore, User } from "./types";

async function loadDejaVuFont(): Promise<Uint8Array> {
  const fontPath = path.join(
    process.cwd(),
    "node_modules",
    "dejavu-fonts-ttf",
    "ttf",
    "DejaVuSans.ttf"
  );
  const buf = await fs.readFile(fontPath);
  return new Uint8Array(buf);
}

export async function buildReportXlsx(
  user: User,
  store: CoopHubStore,
  scope: "summary" | "unit" | "partner" = "summary"
): Promise<Buffer> {
  const rows = buildScopedReportRows(user, store);
  const period = store.periods.find((p) => p.isCurrent) || store.periods[0];

  const wb = new ExcelJS.Workbook();
  wb.creator = "TBU CoopHub";
  wb.created = new Date();

  const ws = wb.addWorksheet("Báo cáo hợp tác");
  ws.addRow([`BÁO CÁO HIỆU QUẢ HỢP TÁC — TBU COOPHUB (${scope.toUpperCase()})`]).font = {
    bold: true,
    size: 13,
  };
  ws.addRow([
    `Kỳ đánh giá: ${period?.name || "—"} (${formatDateVN(period?.startDate)} - ${formatDateVN(period?.endDate)})`,
  ]);
  ws.addRow([`Người xuất: ${user.fullName} (${user.roleLabel})`]);
  ws.addRow([]);

  const headerRow = ws.addRow([
    "Đối tác",
    "Quốc gia",
    "Đơn vị phụ trách",
    "Thực hiện",
    "Đầu ra",
    "Tác động",
    "Liên tục",
    "Tổng điểm",
    "Xếp loại",
  ]);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF16529A" },
  };

  for (const r of rows) {
    ws.addRow([
      r.partnerName,
      r.country,
      r.unitName,
      r.execution,
      r.output,
      r.impact,
      r.continuity,
      r.totalScore,
      r.classification,
    ]);
  }

  ws.columns = [
    { width: 34 },
    { width: 14 },
    { width: 22 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 18 },
  ];

  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}

export async function buildReportPdf(
  user: User,
  store: CoopHubStore,
  scope: "summary" | "unit" | "partner" = "summary"
): Promise<Uint8Array> {
  const rows = buildScopedReportRows(user, store);
  const period = store.periods.find((p) => p.isCurrent) || store.periods[0];

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const fontBytes = await loadDejaVuFont();
  const font = await pdfDoc.embedFont(fontBytes, { subset: true });

  const pageWidth = 842; // A4 landscape
  const pageHeight = 595;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 44;

  const drawText = (text: string, x: number, size = 9, color = rgb(0.06, 0.14, 0.24)) => {
    page.drawText(text, { x, y, size, font, color });
  };

  drawText(`BÁO CÁO HIỆU QUẢ HỢP TÁC — TBU COOPHUB (${scope.toUpperCase()})`, 36, 13, rgb(0.09, 0.32, 0.6));
  y -= 18;
  drawText(
    `Kỳ đánh giá: ${period?.name || "—"} (${formatDateVN(period?.startDate)} - ${formatDateVN(period?.endDate)})`,
    36,
    9
  );
  y -= 14;
  drawText(`Người xuất: ${user.fullName} (${user.roleLabel}) · Tổng ${rows.length} đối tác trong phạm vi quyền`, 36, 9);
  y -= 24;

  const cols = [
    { x: 36, label: "Đối tác", max: 32 },
    { x: 256, label: "Quốc gia", max: 14 },
    { x: 344, label: "Đơn vị", max: 18 },
    { x: 468, label: "TH", max: 6 },
    { x: 512, label: "ĐR", max: 6 },
    { x: 556, label: "TĐ", max: 6 },
    { x: 600, label: "LT", max: 6 },
    { x: 644, label: "Tổng", max: 10 },
    { x: 708, label: "Xếp loại", max: 16 },
  ];

  // Header bar
  page.drawRectangle({
    x: 32,
    y: y - 5,
    width: pageWidth - 64,
    height: 18,
    color: rgb(0.09, 0.32, 0.6),
  });
  for (const c of cols) {
    page.drawText(c.label, { x: c.x, y, size: 8.5, font, color: rgb(1, 1, 1) });
  }
  y -= 20;

  const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

  for (const r of rows) {
    if (y < 40) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - 44;
    }
    const vals = [
      clip(r.partnerName, 32),
      clip(r.country, 14),
      clip(r.unitName, 18),
      r.execution,
      r.output,
      r.impact,
      r.continuity,
      clip(r.totalScore, 10),
      clip(r.classification, 16),
    ];
    vals.forEach((v, i) => {
      page.drawText(v, { x: cols[i].x, y, size: 8.2, font, color: rgb(0.1, 0.19, 0.3) });
    });
    y -= 16;
  }

  return await pdfDoc.save();
}

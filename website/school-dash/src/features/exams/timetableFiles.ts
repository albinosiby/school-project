// An exam timetable as a file: a PDF to hand out (one page per grade, with the school's logo and name, the exam, the
// papers day by day and the date it was generated) and an Excel workbook (one sheet per grade). Both are built in the
// browser from what the timetable page shows; nothing is read from or written to the server.
import type { PDFFont } from "pdf-lib";
import { loadFonts, loadLogo, type InvoiceFonts } from "@/features/fees/invoicePdf";
import { xlsxWorkbook, type XlsxCell } from "./xlsxFile";

export type TimetableRow = { date: string; subject: string; start: string; end: string; marks: string };
export type TimetableSheet = { title: string; divisions: string; rows: TimetableRow[] };
export type TimetableFile = {
  school: { name?: string; city?: string; logoUrl?: string };
  exam: string; term: string; year: string; generated: Date; sheets: TimetableSheet[];
  /** instructions for the students, one per line: printed under the papers of every grade */
  instructions?: string[];
};
/** The lines of an instructions text: trimmed, without blank lines or a bullet typed in front. */
export const instructionLines = (text: string) => text.split("\n").map((l) => l.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, "").trim()).filter(Boolean);

const dayName = (iso: string) => (iso ? new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { weekday: "long", timeZone: "UTC" }) : "");
const longDate = (iso: string) => (iso ? new Date(iso + "T12:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "Day not set");
export const generatedText = (at: Date) => `Generated on ${at.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}, ${at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
const timeText = (r: TimetableRow) => (r.start ? `${r.start} – ${r.end}` : "Time not set");
export const timetableFilename = (file: TimetableFile, ext: "pdf" | "xlsx") => `${`${file.exam} timetable`.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-|-$/g, "") || "timetable"}.${ext}`;

export function downloadBytes(filename: string, bytes: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- PDF -----------------------------------------------------------------------------------------------------------
/** A4, one grade per page (a long grade runs on). A logo that cannot be loaded is left out; the file is still made. */
export async function timetablePdf(file: TimetableFile, suppliedFonts?: InvoiceFonts): Promise<Uint8Array> {
  const [{ PDFDocument, rgb }, fontkit, bytes, logoBytes] = await Promise.all([import("pdf-lib"), import("fontkit"), suppliedFonts ? Promise.resolve(suppliedFonts) : loadFonts(),
    file.school.logoUrl ? loadLogo(file.school.logoUrl).catch(() => undefined) : undefined]);
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  const schoolName = file.school.name?.trim() || "School";
  pdf.setTitle(`${file.exam} timetable`); pdf.setAuthor(schoolName);
  const regular = await pdf.embedFont(bytes.regular), bold = bytes.bold ? await pdf.embedFont(bytes.bold) : regular, malayalam = await pdf.embedFont(bytes.malayalam);
  const logo = logoBytes ? await (logoBytes.kind === "png" ? pdf.embedPng(logoBytes.bytes) : pdf.embedJpg(logoBytes.bytes)).catch(() => undefined) : undefined;
  const supported = new Map<PDFFont, Set<number>>([regular, bold, malayalam].map((font) => [font, new Set(font.getCharacterSet())]));
  // a character the fonts do not have is drawn as "?" so the file is always made
  const runs = (text: string, strong = false) => (String(text).match(/[ഀ-ൿ‌‍]+|[^ഀ-ൿ‌‍]+/gu) ?? []).map((value) => {
    const font = /[ഀ-ൿ]/u.test(value) ? malayalam : strong ? bold : regular;
    return { value: [...value].map((char) => (supported.get(font)!.has(char.codePointAt(0)!) ? char : "?")).join(""), font };
  });
  const width = (text: string, size: number, strong = false) => runs(text, strong).reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.value, size), 0);
  const wrap = (text: string, max: number, size: number) => {
    const lines: string[] = []; let current = "";
    for (const word of text.split(/\s+/)) {
      const next = current ? `${current} ${word}` : word;
      if (!current || width(next, size) <= max) current = next; else { lines.push(current); current = word; }
    }
    if (current) lines.push(current);
    return lines;
  };
  const fit = (text: string, max: number, size: number, strong = false) => { let t = text; while (t.length > 1 && width(t, size, strong) > max) t = t.slice(0, -2).trimEnd() + "…"; return t; };
  const ink = rgb(0.094, 0.192, 0.325), blue = rgb(0.027, 0.333, 0.851), muted = rgb(0.408, 0.467, 0.549), line = rgb(0.859, 0.89, 0.933), soft = rgb(0.949, 0.965, 0.988), white = rgb(1, 1, 1);
  const W = 595.28, H = 841.89, margin = 44, right = W - margin, inner = W - margin * 2;
  // Day | Date | Time | Subject | Marks
  const cols = [margin + 12, margin + 92, margin + 204, margin + 312, right - 12], rowH = 30;
  let page = pdf.addPage([W, H]), y = 0;
  const draw = (text: string, x: number, baseline: number, size = 10, strong = false, fill = ink) => {
    for (const run of runs(text, strong)) { page.drawText(run.value, { x, y: baseline, size, font: run.font, color: fill }); x += run.font.widthOfTextAtSize(run.value, size); }
  };
  const drawRight = (text: string, edge: number, baseline: number, size = 10, strong = false, fill = ink) => draw(text, edge - width(text, size, strong), baseline, size, strong, fill);

  const header = (sheet: TimetableSheet, continued: boolean, table = true) => {
    page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: blue });
    let x = margin;
    if (logo) { const scale = Math.min(52 / logo.width, 52 / logo.height); page.drawImage(logo, { x, y: H - 86 + (52 - logo.height * scale) / 2, width: logo.width * scale, height: logo.height * scale }); x += 64; }
    draw(fit(schoolName, right - x, 17, true), x, H - 54, 17, true);
    draw(fit([file.school.city, file.year ? `Academic year ${file.year}` : ""].filter(Boolean).join("  ·  "), right - x, 10), x, H - 72, 10, false, muted);
    page.drawLine({ start: { x: margin, y: H - 102 }, end: { x: right, y: H - 102 }, thickness: 1, color: line });
    draw("EXAMINATION TIMETABLE", margin, H - 126, 8.5, true, blue);
    draw(fit(file.exam, inner, 20, true), margin, H - 150, 20, true);
    draw(fit([file.term, sheet.divisions].filter(Boolean).join("  ·  "), inner - 150, 10.5), margin, H - 168, 10.5, false, muted);
    const pill = `${sheet.title}${continued ? " (continued)" : ""}`, pillW = width(pill, 11, true) + 24;
    page.drawRectangle({ x: right - pillW, y: H - 174, width: pillW, height: 24, color: blue });
    draw(pill, right - pillW + 12, H - 166, 11, true, white);
    y = H - 200;
    if (!table) return;
    page.drawRectangle({ x: margin, y: y - rowH, width: inner, height: rowH, color: ink });
    ["DAY", "DATE", "TIME", "SUBJECT"].forEach((label, i) => draw(label, cols[i]!, y - 19, 8.5, true, white));
    drawRight("MARKS", cols[4]!, y - 19, 8.5, true, white);
    y -= rowH;
  };

  file.sheets.forEach((sheet, index) => {
    if (index) page = pdf.addPage([W, H]);
    header(sheet, false);
    sheet.rows.forEach((row, n) => {
      if (y - rowH < 70) { page = pdf.addPage([W, H]); header(sheet, true); }
      if (n % 2 === 1) page.drawRectangle({ x: margin, y: y - rowH, width: inner, height: rowH, color: soft });
      page.drawLine({ start: { x: margin, y: y - rowH }, end: { x: right, y: y - rowH }, thickness: 0.6, color: line });
      draw(dayName(row.date) || "—", cols[0]!, y - 19, 10, true);
      draw(longDate(row.date), cols[1]!, y - 19, 10);
      draw(timeText(row), cols[2]!, y - 19, 10, false, muted);
      draw(fit(row.subject, cols[4]! - cols[3]! - width(row.marks, 9) - 10, 10.5, true), cols[3]!, y - 19, 10.5, true);
      drawRight(row.marks, cols[4]!, y - 19, 9, false, muted);
      y -= rowH;
    });
    if (!sheet.rows.length) { draw("No paper is scheduled for this grade.", margin + 12, y - 22, 10, false, muted); y -= 30; }
    if ((file.instructions ?? []).length) {
      // smaller type when that keeps the instructions on the page of the timetable
      const sizes: [number, number][] = [[10, 15], [9, 13.5], [8.5, 12.5]];
      const laid = sizes.map(([size, lead]) => ({ size, lead, notes: file.instructions!.map((text) => wrap(text, inner - 30, size)) }));
      const need = (l: (typeof laid)[number]) => 42 + l.notes.reduce((sum, lines) => sum + 6 + lines.length * l.lead, 0);
      const { size, lead, notes } = laid.find((l) => y - need(l) >= 70) ?? laid[0]!;
      const heading = (again: boolean) => { draw(`INSTRUCTIONS FOR THE STUDENTS${again ? " (CONTINUED)" : ""}`, margin, y, 8.5, true, blue); y -= 8; };
      // on a further page the instructions stand alone, without the headings of the table
      const turn = () => { page = pdf.addPage([W, H]); header(sheet, true, false); y -= 6; heading(true); };
      // the heading never stands alone at the foot of a page
      if (y - 42 - 6 - notes[0]!.length * lead < 70) turn(); else { y -= 34; heading(false); }
      for (const lines of notes) {
        if (y - lines.length * lead - 6 < 70) turn();
        y -= 6;
        page.drawCircle({ x: margin + 10, y: y - lead + size * 0.35, size: 1.8, color: blue });
        for (const text of lines) { y -= lead; draw(text, margin + 22, y, size); }
      }
    }
  });

  const stamp = generatedText(file.generated), pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    page.drawLine({ start: { x: margin, y: 52 }, end: { x: right, y: 52 }, thickness: 0.6, color: line });
    draw(stamp, margin, 36, 8.5, false, muted);
    drawRight(`Page ${i + 1} of ${pages.length}`, right, 36, 8.5, false, muted);
  });
  return pdf.save();
}

// ---- Excel ---------------------------------------------------------------------------------------------------------
/** An .xlsx workbook: one sheet per grade, with the school, the exam and the generated date above and below the papers. */
export function timetableXlsx(file: TimetableFile): Uint8Array {
  const sheets = file.sheets.length ? file.sheets : [{ title: "Timetable", divisions: "", rows: [] }];
  return xlsxWorkbook(sheets.map((s) => ({
    name: s.title, widths: [14, 22, 12, 12, 30, 14],
    rows: [
      [[file.school.name?.trim() || "School", 3]], [[`${file.exam}${file.year ? ` · ${file.year}` : ""}`, 1]], [[[s.title, s.divisions].filter(Boolean).join(" · "), 1]], [[file.term, 0]], [],
      [["Day", 2], ["Date", 2], ["Starts", 2], ["Ends", 2], ["Subject", 2], ["Marks", 2]],
      ...s.rows.map((r): XlsxCell[] => [[dayName(r.date), 0], [longDate(r.date), 0], [r.start, 0], [r.end, 0], [r.subject, 1], [r.marks, 0]]),
      ...(file.instructions?.length ? [[], [["Instructions for the students", 1]], ...file.instructions.map((text): XlsxCell[] => [[`• ${text}`, 0]])] as XlsxCell[][] : []),
      [], [[generatedText(file.generated), 0]],
    ],
  })));
}

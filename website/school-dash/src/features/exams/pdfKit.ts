// What the exam PDFs share (result reports, report cards): an A4 page with the school's logo and name, a title block,
// headings, tables that run on to further pages, and a footer with the date the file was generated and page numbers.
// Text is drawn with the Noto fonts (Latin and Malayalam); a character they do not have is drawn as "?".
import type { PDFFont, PDFPage } from "pdf-lib";
import { loadFonts, loadLogo, type InvoiceFonts } from "@/features/fees/invoicePdf";
import { generatedText } from "./timetableFiles";

export type PdfSchool = { name?: string; city?: string; logoUrl?: string };
export type PdfTitle = { kicker: string; title: string; sub?: string; pill?: string };
export type PdfColumn = { label: string; /** share of the table's width */ w: number; align?: "left" | "right" | "center"; bold?: boolean };

export async function pdfKit(school: PdfSchool, meta: { title: string; year?: string; generated: Date; landscape?: boolean }, suppliedFonts?: InvoiceFonts) {
  const [{ PDFDocument, rgb }, fontkit, bytes, logoBytes] = await Promise.all([import("pdf-lib"), import("fontkit"), suppliedFonts ? Promise.resolve(suppliedFonts) : loadFonts(),
    school.logoUrl ? loadLogo(school.logoUrl).catch(() => undefined) : undefined]);
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  const schoolName = school.name?.trim() || "School";
  pdf.setTitle(meta.title); pdf.setAuthor(schoolName);
  const regular = await pdf.embedFont(bytes.regular), bold = bytes.bold ? await pdf.embedFont(bytes.bold) : regular, malayalam = await pdf.embedFont(bytes.malayalam);
  const logo = logoBytes ? await (logoBytes.kind === "png" ? pdf.embedPng(logoBytes.bytes) : pdf.embedJpg(logoBytes.bytes)).catch(() => undefined) : undefined;
  const supported = new Map<PDFFont, Set<number>>([regular, bold, malayalam].map((font) => [font, new Set(font.getCharacterSet())]));
  const runs = (text: string, strong = false) => (String(text).match(/[ഀ-ൿ‌‍]+|[^ഀ-ൿ‌‍]+/gu) ?? []).map((value) => {
    const font = /[ഀ-ൿ]/u.test(value) ? malayalam : strong ? bold : regular;
    return { value: [...value].map((char) => (supported.get(font)!.has(char.codePointAt(0)!) ? char : "?")).join(""), font };
  });
  const width = (text: string, size: number, strong = false) => runs(text, strong).reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.value, size), 0);
  const fit = (text: string, max: number, size: number, strong = false) => { let t = String(text); while (t.length > 1 && width(t, size, strong) > max) t = t.slice(0, -2).trimEnd() + "…"; return t; };
  const colors = { ink: rgb(0.094, 0.192, 0.325), blue: rgb(0.027, 0.333, 0.851), muted: rgb(0.408, 0.467, 0.549), line: rgb(0.859, 0.89, 0.933), soft: rgb(0.949, 0.965, 0.988), white: rgb(1, 1, 1), green: rgb(0.075, 0.47, 0.35), red: rgb(0.76, 0.15, 0.15) };
  const [W, H] = meta.landscape ? [841.89, 595.28] : [595.28, 841.89];
  const margin = 44, right = W - margin, inner = W - margin * 2, foot = 70;
  let page: PDFPage = pdf.addPage([W, H]), y = H, last: PdfTitle | null = null;
  const draw = (text: string, x: number, baseline: number, size = 10, strong = false, fill = colors.ink) => {
    for (const run of runs(text, strong)) { page.drawText(run.value, { x, y: baseline, size, font: run.font, color: fill }); x += run.font.widthOfTextAtSize(run.value, size); }
  };
  const drawRight = (text: string, edge: number, baseline: number, size = 10, strong = false, fill = colors.ink) => draw(text, edge - width(text, size, strong), baseline, size, strong, fill);

  /** The school and the title block at the top of the current page; `y` is left under it. */
  const header = (t: PdfTitle, continued = false) => {
    last = t;
    page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: colors.blue });
    let x = margin;
    if (logo) { const scale = Math.min(48 / logo.width, 48 / logo.height); page.drawImage(logo, { x, y: H - 80 + (48 - logo.height * scale) / 2, width: logo.width * scale, height: logo.height * scale }); x += 60; }
    draw(fit(schoolName, right - x, 16, true), x, H - 50, 16, true);
    draw(fit([school.city, meta.year ? `Academic year ${meta.year}` : ""].filter(Boolean).join("  ·  "), right - x, 9.5), x, H - 67, 9.5, false, colors.muted);
    page.drawLine({ start: { x: margin, y: H - 94 }, end: { x: right, y: H - 94 }, thickness: 1, color: colors.line });
    draw(t.kicker.toUpperCase(), margin, H - 116, 8.5, true, colors.blue);
    const pill = t.pill ? `${t.pill}${continued ? " (continued)" : ""}` : "", pillW = pill ? width(pill, 10.5, true) + 22 : 0;
    draw(fit(t.title, inner - pillW - 12, 18, true), margin, H - 138, 18, true);
    if (t.sub) draw(fit(t.sub, inner - pillW - 12, 10), margin, H - 154, 10, false, colors.muted);
    if (pill) { page.drawRectangle({ x: right - pillW, y: H - 148, width: pillW, height: 22, color: colors.blue }); draw(pill, right - pillW + 11, H - 141, 10.5, true, colors.white); }
    y = H - 178;
  };
  const newPage = () => { page = pdf.addPage([W, H]); if (last) header(last, true); else y = H - 50; };
  /** Makes room for `height` more points, on a new page when the current one is full. */
  const ensure = (height: number) => { if (y - height < foot) newPage(); };
  const heading = (text: string) => { ensure(60); y -= 12; draw(text.toUpperCase(), margin, y, 8.5, true, colors.blue); y -= 10; };

  /** A table across the page. Its column headings are repeated when it runs on to a new page. */
  const table = (cols: PdfColumn[], rows: string[][], opts: { size?: number; rowH?: number; tone?: (row: string[], col: number) => "green" | "red" | undefined } = {}) => {
    const size = opts.size ?? 9.5, rowH = opts.rowH ?? 22, share = cols.reduce((sum, c) => sum + c.w, 0);
    let at = margin;
    const xs = cols.map((c) => { const x = at, w = (c.w / share) * inner; at += w; return { x, w }; });
    const cell = (text: string, i: number, baseline: number, strong: boolean, fill = colors.ink, s = size) => {
      const { x, w } = xs[i]!, shown = fit(text, w - 12, s, strong), align = cols[i]!.align ?? "left";
      draw(shown, align === "right" ? x + w - 6 - width(shown, s, strong) : align === "center" ? x + (w - width(shown, s, strong)) / 2 : x + 6, baseline, s, strong, fill);
    };
    const head = () => { page.drawRectangle({ x: margin, y: y - rowH, width: inner, height: rowH, color: colors.ink }); cols.forEach((c, i) => cell(c.label.toUpperCase(), i, y - rowH / 2 - 3, true, colors.white, Math.min(8, size))); y -= rowH; };
    ensure(rowH * 2);
    head();
    rows.forEach((row, n) => {
      if (y - rowH < foot) { newPage(); head(); }
      if (n % 2 === 1) page.drawRectangle({ x: margin, y: y - rowH, width: inner, height: rowH, color: colors.soft });
      page.drawLine({ start: { x: margin, y: y - rowH }, end: { x: right, y: y - rowH }, thickness: 0.5, color: colors.line });
      row.forEach((text, i) => { const tone = opts.tone?.(row, i); cell(text, i, y - rowH / 2 - 3.5, !!cols[i]!.bold, tone ? colors[tone] : colors.ink); });
      y -= rowH;
    });
    if (!rows.length) { draw("Nothing to show.", margin + 6, y - 15, size, false, colors.muted); y -= rowH; }
    y -= 8;
  };

  /** A row of boxes, each with a small label and a figure. */
  const figures = (items: { label: string; value: string; sub?: string }[]) => {
    ensure(64);
    const gap = 8, w = (inner - gap * (items.length - 1)) / items.length;
    items.forEach((item, i) => {
      const x = margin + i * (w + gap);
      page.drawRectangle({ x, y: y - 54, width: w, height: 54, color: colors.soft });
      draw(fit(item.label.toUpperCase(), w - 16, 7.5, true), x + 8, y - 15, 7.5, true, colors.muted);
      draw(fit(item.value, w - 16, 15, true), x + 8, y - 34, 15, true);
      if (item.sub) draw(fit(item.sub, w - 16, 8), x + 8, y - 46, 8, false, colors.muted);
    });
    y -= 66;
  };

  const finish = async () => {
    const stamp = generatedText(meta.generated), pages = pdf.getPages();
    pages.forEach((p, i) => {
      page = p;
      page.drawLine({ start: { x: margin, y: 52 }, end: { x: right, y: 52 }, thickness: 0.6, color: colors.line });
      draw(stamp, margin, 36, 8.5, false, colors.muted);
      drawRight(`Page ${i + 1} of ${pages.length}`, right, 36, 8.5, false, colors.muted);
    });
    return pdf.save();
  };

  return {
    W, H, margin, right, inner, colors, draw, drawRight, width, fit, header, newPage, ensure, heading, table, figures, finish,
    /** a fresh page with its own title block (the first call uses the page the file starts with) */
    start: (t: PdfTitle) => { if (last) page = pdf.addPage([W, H]); header(t); },
    line: (from: number, to: number, at: number) => page.drawLine({ start: { x: from, y: at }, end: { x: to, y: at }, thickness: 0.6, color: colors.muted }),
    get y() { return y; }, set y(value: number) { y = value; },
  };
}

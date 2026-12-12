// The Academic Calendar as a PDF to hand out: the school's logo, name and details, the academic year, who the
// calendar is for (the whole school, a set of grades or one grade), then every date in order under a band per term
// (or per month for the whole school, whose sets of grades run different terms): date on the left, what happens on the
// right. Holidays, exams and events are tinted; the footer carries the date of export and the page numbers.
import type { PDFFont, PDFPage } from "pdf-lib";
import { loadFonts, loadLogo, type InvoiceFonts } from "@/features/fees/invoicePdf";
import { compareGrades } from "@/lib/academicStreams";
import { schoolCalendarEntries, spanEnd, type AcademicHierarchy, type Holiday } from "./academicStructure";

export type CalendarScope = { kind: "school" } | { kind: "hierarchy"; id: string } | { kind: "grade"; grade: string };
export type CalendarEventLite = { title: string; start: string; end?: string; grades?: string[] };
export type CalendarLine = { kind: "term" | "exam" | "holiday" | "event"; text: string; /** who it is for, when not everyone on this calendar */ note?: string };
export type CalendarRow = { start: string; end: string; date: string; lines: CalendarLine[] };
export type CalendarSection = { title: string; sub?: string; rows: CalendarRow[] };
export type CalendarDocument = { scope: string; scopeDetail: string; sections: CalendarSection[]; count: number };
export type CalendarSchool = { name?: string; logoUrl?: string; details?: string[] };

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const part = (iso: string) => ({ y: iso.slice(0, 4), m: Number(iso.slice(5, 7)) - 1, d: Number(iso.slice(8, 10)) });
const short = (iso: string) => { const p = part(iso); return `${p.d} ${MON[p.m]}`; };
const full = (iso: string) => `${short(iso)} ${part(iso).y}`;
const weekday = (iso: string) => DAY[new Date(`${iso}T12:00:00Z`).getUTCDay()];
/** "Sat, 14 Nov" or "24 Aug – 1 Sep" */
const dateText = (start: string, end: string) => (end && end !== start ? `${short(start)} – ${short(end)}` : `${weekday(start)}, ${short(start)}`);
const gradesText = (grades: string[]) => `Grade${grades.length === 1 ? "" : "s"} ${[...grades].sort(compareGrades).join(", ")}`;

type Item = CalendarLine & { start: string; end: string };

/** What the calendar of a scope holds, in order and in sections. */
export function calendarDocument(input: {
  scope: CalendarScope; hierarchies: AcademicHierarchy[]; schoolHolidays: Holiday[]; events: CalendarEventLite[]; allGrades: string[];
}): CalendarDocument {
  const { scope, hierarchies, schoolHolidays, events, allGrades } = input;
  const own = scope.kind === "hierarchy" ? hierarchies.find((h) => h.id === scope.id) : scope.kind === "grade" ? hierarchies.find((h) => h.grades.includes(scope.grade)) : undefined;
  const shown = scope.kind === "school" ? hierarchies : own ? [own] : [];
  const grades = scope.kind === "school" ? null : scope.kind === "grade" ? [scope.grade] : own?.grades ?? [];
  const items: Item[] = [];
  for (const e of schoolCalendarEntries(shown, schoolHolidays)) {
    const note = scope.kind === "school" && e.tag && e.tag !== "All grades" ? e.tag : undefined;
    if (e.kind === "term") {
      items.push({ start: e.start, end: e.start, kind: "term", text: `${e.label} begins`, note });
      if (e.end && e.end !== e.start) items.push({ start: e.end, end: e.end, kind: "term", text: `${e.label} ends`, note });
    } else if (e.kind === "exam" || e.kind === "holiday") items.push({ start: e.start, end: spanEnd(e), kind: e.kind, text: e.label, note });
  }
  for (const e of events) {
    const forGrades = e.grades ?? [];
    if (grades && forGrades.length && !forGrades.some((g) => grades.includes(g))) continue;
    // a note when the event is not for everyone on this calendar
    const everyone = !forGrades.length || (grades ? grades.every((g) => forGrades.includes(g)) : allGrades.length > 0 && allGrades.every((g) => forGrades.includes(g)));
    items.push({ start: e.start, end: e.end && e.end > e.start ? e.end : e.start, kind: "event", text: e.title, note: everyone ? undefined : gradesText(grades ? forGrades.filter((g) => grades.includes(g)) : forGrades) });
  }
  const rank = { term: 0, holiday: 1, exam: 2, event: 3 };
  items.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || rank[a.kind] - rank[b.kind] || a.text.localeCompare(b.text));

  const rowsOf = (list: Item[]) => {
    const rows: CalendarRow[] = [];
    for (const it of list) {
      const last = rows[rows.length - 1];
      const line = { kind: it.kind, text: it.text, note: it.note };
      if (last && last.start === it.start && last.end === it.end) last.lines.push(line);
      else rows.push({ start: it.start, end: it.end, date: dateText(it.start, it.end), lines: [line] });
    }
    return rows;
  };
  const terms = (own?.periods ?? []).map((p) => ({ name: p.name, span: own!.calendar?.periods[p.id] })).filter((t) => t.span?.start)
    .map((t) => ({ name: t.name, start: t.span!.start, end: spanEnd(t.span!) })).sort((a, b) => a.start.localeCompare(b.start));
  const sections: CalendarSection[] = [];
  if (terms.length) {
    // a band per term, and one for the dates before, between and after the terms
    const buckets: Item[][] = Array.from({ length: terms.length * 2 + 1 }, () => []);
    for (const it of items) {
      const inside = terms.findIndex((t) => it.start >= t.start && it.start <= t.end);
      const after = terms.filter((t) => it.start > t.end).length;
      buckets[inside >= 0 ? inside * 2 + 1 : after * 2]!.push(it);
    }
    buckets.forEach((list, i) => {
      if (!list.length) return;
      const t = terms[(i - 1) / 2];
      const title = i % 2 ? t!.name : i === 0 ? `Before ${terms[0]!.name}` : i === buckets.length - 1 ? `After ${terms[terms.length - 1]!.name}` : `Between ${terms[i / 2 - 1]!.name} and ${terms[i / 2]!.name}`;
      sections.push({ title, sub: i % 2 ? `${full(t!.start)} – ${full(t!.end)}` : undefined, rows: rowsOf(list) });
    });
  } else {
    for (const it of items) {
      const p = part(it.start), title = `${MONTH[p.m]} ${p.y}`;
      const last = sections[sections.length - 1];
      if (last?.title === title) last.rows.push(...rowsOf([it])); else sections.push({ title, rows: rowsOf([it]) });
    }
    // (rows of one month were built one by one: join those of the same dates)
    for (const s of sections) s.rows = s.rows.reduce<CalendarRow[]>((out, r) => {
      const last = out[out.length - 1];
      if (last && last.start === r.start && last.end === r.end) last.lines.push(...r.lines); else out.push(r);
      return out;
    }, []);
  }
  const scopeText = scope.kind === "school" ? "Whole school" : scope.kind === "grade" ? `Grade ${scope.grade}` : own?.name ?? "Grades";
  const scopeDetail = scope.kind === "school" ? (allGrades.length ? `All grades (${allGrades.length})` : "All grades")
    : scope.kind === "grade" ? (own ? `Follows ${own.name}` : "No academic hierarchy set") : own?.grades.length ? gradesText(own.grades) : "No grades";
  return { scope: scopeText, scopeDetail, sections, count: items.length };
}

export const calendarFilename = (year: string, scope: string) =>
  `${`academic-calendar-${year}-${scope}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.pdf`;
export const exportedText = (at: Date) => `Exported on ${at.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}, ${at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;

/** A4 portrait. A logo that cannot be loaded is left out; the file is still made. */
export async function calendarPdf(file: {
  school: CalendarSchool; year: string; yearDates?: { start: string; end: string } | null; doc: CalendarDocument; exported: Date;
}, suppliedFonts?: InvoiceFonts): Promise<Uint8Array> {
  const [{ PDFDocument, rgb }, fontkit, bytes, logoBytes] = await Promise.all([import("pdf-lib"), import("fontkit"), suppliedFonts ? Promise.resolve(suppliedFonts) : loadFonts(),
    file.school.logoUrl ? loadLogo(file.school.logoUrl).catch(() => undefined) : undefined]);
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  const schoolName = file.school.name?.trim() || "School";
  pdf.setTitle(`Academic Calendar ${file.year} · ${file.doc.scope}`); pdf.setAuthor(schoolName);
  const regular = await pdf.embedFont(bytes.regular), bold = bytes.bold ? await pdf.embedFont(bytes.bold) : regular, malayalam = await pdf.embedFont(bytes.malayalam);
  const logo = logoBytes ? await (logoBytes.kind === "png" ? pdf.embedPng(logoBytes.bytes) : pdf.embedJpg(logoBytes.bytes)).catch(() => undefined) : undefined;
  const supported = new Map<PDFFont, Set<number>>([regular, bold, malayalam].map((font) => [font, new Set(font.getCharacterSet())]));
  const runs = (text: string, strong = false) => (String(text).replace(/[\u0000-\u001f\u007f]+/g, " ").match(/[ഀ-ൿ‌‍]+|[^ഀ-ൿ‌‍]+/gu) ?? []).map((value) => {
    const font = /[ഀ-ൿ]/u.test(value) ? malayalam : strong ? bold : regular;
    return { value: [...value].map((char) => (supported.get(font)!.has(char.codePointAt(0)!) ? char : "?")).join(""), font };
  });
  const width = (text: string, size: number, strong = false) => runs(text, strong).reduce((sum, run) => sum + run.font.widthOfTextAtSize(run.value, size), 0);
  const fit = (text: string, max: number, size: number, strong = false) => { let t = String(text); while (t.length > 1 && width(t, size, strong) > max) t = t.slice(0, -2).trimEnd() + "…"; return t; };
  const c = {
    ink: rgb(0.094, 0.192, 0.325), band: rgb(0.086, 0.243, 0.451), muted: rgb(0.408, 0.467, 0.549), line: rgb(0.82, 0.855, 0.9), soft: rgb(0.949, 0.965, 0.988), white: rgb(1, 1, 1),
    holiday: rgb(0.89, 0.953, 0.898), exam: rgb(1, 0.953, 0.804), event: rgb(0.929, 0.898, 1), holidayInk: rgb(0.075, 0.4, 0.22), examInk: rgb(0.55, 0.36, 0), eventInk: rgb(0.427, 0.247, 0.839),
  };
  const [W, H] = [595.28, 841.89], margin = 40, right = W - margin, inner = W - margin * 2, foot = 62, dateW = 132, lineH = 17;
  let page: PDFPage = pdf.addPage([W, H]), y = H;
  const draw = (text: string, x: number, baseline: number, size = 10, strong = false, fill = c.ink) => {
    for (const run of runs(text, strong)) { page.drawText(run.value, { x, y: baseline, size, font: run.font, color: fill }); x += run.font.widthOfTextAtSize(run.value, size); }
  };
  const drawRight = (text: string, edge: number, baseline: number, size = 10, strong = false, fill = c.ink) => draw(text, edge - width(text, size, strong), baseline, size, strong, fill);
  const drawCentre = (text: string, baseline: number, size = 10, strong = false, fill = c.ink) => draw(text, margin + (inner - width(text, size, strong)) / 2, baseline, size, strong, fill);

  const first = () => {
    let x = margin;
    if (logo) { const scale = Math.min(54 / logo.width, 54 / logo.height); page.drawImage(logo, { x, y: H - 94 + (54 - logo.height * scale) / 2, width: logo.width * scale, height: logo.height * scale }); x += 66; }
    const yearW = Math.max(width(file.year, 22, true), width("Academic Calendar", 10.5)) + 12;
    draw(fit(schoolName, right - x - yearW, 17, true), x, H - 58, 17, true);
    // an address typed on several lines: its line breaks become commas (the fonts have no glyph for them)
    const oneLine = (text: string) => text.split(/\s*[\r\n]+\s*/).map((part) => part.trim().replace(/,$/, "")).filter(Boolean).join(", ").replace(/\s+/g, " ");
    (file.school.details ?? []).map(oneLine).filter(Boolean).slice(0, 2).forEach((line, i) => draw(fit(line, right - x - yearW, 8.5), x, H - 73 - i * 12, 8.5, false, c.muted));
    drawRight(file.year, right, H - 58, 22, true);
    drawRight("Academic Calendar", right, H - 74, 10.5, false, c.muted);
    page.drawLine({ start: { x: margin, y: H - 106 }, end: { x: right, y: H - 106 }, thickness: 1.2, color: c.band });
    // who the calendar is for
    page.drawRectangle({ x: margin, y: H - 150, width: inner, height: 34, color: c.soft });
    draw("CALENDAR FOR", margin + 12, H - 128, 7, true, c.muted);
    draw(fit(file.doc.scope, inner / 2, 12, true), margin + 12, H - 142, 12, true);
    draw(fit(file.doc.scopeDetail, 150, 9), margin + 24 + width(fit(file.doc.scope, inner / 2, 12, true), 12, true), H - 142, 9, false, c.muted);
    if (file.yearDates) { drawRight("ACADEMIC YEAR", right - 12, H - 128, 7, true, c.muted); drawRight(`${full(file.yearDates.start)} – ${full(file.yearDates.end)}`, right - 12, H - 142, 10, true); }
    // legend
    let lx = margin;
    for (const [label, fill] of [["Holiday", c.holiday], ["Exam", c.exam], ["Event", c.event]] as const) {
      page.drawRectangle({ x: lx, y: H - 170, width: 10, height: 10, color: fill, borderColor: c.line, borderWidth: 0.5 });
      draw(label, lx + 15, H - 168, 8.5, false, c.muted); lx += 26 + width(label, 8.5);
    }
    y = H - 184;
  };
  const next = () => {
    page = pdf.addPage([W, H]);
    draw(fit(schoolName, inner / 2, 10, true), margin, H - 40, 10, true);
    drawRight(`Academic Calendar ${file.year} · ${file.doc.scope}`, right, H - 40, 9, false, c.muted);
    page.drawLine({ start: { x: margin, y: H - 50 }, end: { x: right, y: H - 50 }, thickness: 0.8, color: c.band });
    y = H - 64;
  };
  const band = (s: CalendarSection, continued = false) => {
    page.drawRectangle({ x: margin, y: y - 24, width: inner, height: 24, color: c.band });
    const title = `${s.title}${continued ? " (continued)" : ""}`;
    if (s.sub) { draw(title, margin + 12, y - 16, 11.5, true, c.white); drawRight(s.sub, right - 12, y - 16, 9, false, c.white); }
    else drawCentre(title, y - 16, 11.5, true, c.white);
    y -= 24;
  };

  first();
  if (!file.doc.sections.length) { draw("No dates have been set for this calendar yet.", margin, y - 24, 10.5, false, c.muted); y -= 40; }
  for (const s of file.doc.sections) {
    const firstH = (s.rows[0]?.lines.length ?? 1) * lineH;
    if (y - 24 - firstH - 10 < foot) next(); else y -= 10;
    band(s);
    for (const row of s.rows) {
      const h = row.lines.length * lineH;
      if (y - h < foot) { next(); band(s, true); }
      row.lines.forEach((line, i) => {
        const top = y - i * lineH, fill = line.kind === "holiday" ? c.holiday : line.kind === "exam" ? c.exam : line.kind === "event" ? c.event : undefined;
        if (fill) page.drawRectangle({ x: margin + dateW, y: top - lineH, width: inner - dateW, height: lineH, color: fill });
        const ink = line.kind === "holiday" ? c.holidayInk : line.kind === "exam" ? c.examInk : line.kind === "event" ? c.eventInk : c.ink;
        const strong = line.kind === "holiday" || line.kind === "term";
        const noteW = line.note ? width(line.note, 8) + 14 : 0;
        const text = fit(line.text, inner - dateW - 14 - noteW, 9.5, strong);
        draw(text, margin + dateW + 7, top - lineH + 5.5, 9.5, strong, fill ? ink : c.ink);
        if (line.note) drawRight(line.note, right - 7, top - lineH + 5.5, 8, false, c.muted);
        if (i > 0) page.drawLine({ start: { x: margin + dateW, y: top }, end: { x: right, y: top }, thickness: 0.3, color: c.line });
      });
      drawRight(row.date, margin + dateW - 8, y - h / 2 - 3.5, 9.5, true);
      page.drawRectangle({ x: margin, y: y - h, width: inner, height: h, borderColor: c.line, borderWidth: 0.6 });
      page.drawLine({ start: { x: margin + dateW, y }, end: { x: margin + dateW, y: y - h }, thickness: 0.6, color: c.line });
      y -= h;
    }
  }

  const stamp = exportedText(file.exported), pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    page.drawLine({ start: { x: margin, y: 48 }, end: { x: right, y: 48 }, thickness: 0.6, color: c.line });
    draw(stamp, margin, 33, 8.5, false, c.muted);
    drawCentre(fit(`${schoolName} · ${file.doc.scope}`, inner / 2, 8.5), 33, 8.5, false, c.muted);
    drawRight(`Page ${i + 1} of ${pages.length}`, right, 33, 8.5, false, c.muted);
  });
  return pdf.save();
}

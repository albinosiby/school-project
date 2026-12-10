// The result reports of an exam, as files built in the browser:
//   • the overall report of a class (figures, subject-wise results, toppers, every student's marks and rank);
//   • a student's own report (marks in each subject, total, percentage, result and rank), one page per student.
// Each as a PDF (pdfKit) or an Excel workbook (xlsxFile). The figures come from resultsSummary.examResults.
import type { InvoiceFonts } from "@/features/fees/invoicePdf";
import { pdfKit, type PdfColumn, type PdfSchool } from "./pdfKit";
import type { ExamResults, StudentResult, SubjectMark } from "./resultsSummary";
import { generatedText } from "./timetableFiles";
import { xlsxWorkbook, type XlsxCell } from "./xlsxFile";

export type ReportInput = { school: PdfSchool; exam: string; classLabel: string; year: string; generated: Date; results: ExamResults };

const pctText = (v: number | null) => (v === null ? "–" : `${v}%`);
const num = (v: number | null) => (v === null ? "–" : String(v));
/** What a student's mark in a subject reads as: the marks, or AB / EX / – ; the grade for a grade-only paper. */
export const markText = (m: SubjectMark | undefined) => !m ? "" : m.outcome === "Absent" ? (m.eval.grade === "DQ" ? "DQ" : "AB") : m.outcome === "Exempt" ? "EX" : m.outcome === "Not entered" ? "–" : m.max === 0 ? m.eval.grade : String(m.total);
const rankText = (s: StudentResult, of: number) => (s.rank === null ? "–" : `${s.rank} of ${of}`);
const names = (list: { name: string }[]) => list.map((c) => c.name).join(", ") || "–";
export const reportFilename = (parts: string[], ext: "pdf" | "xlsx") => `${parts.join(" ").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-|-$/g, "") || "report"}.${ext}`;
const tone = (text: string) => (text === "Pass" ? "green" as const : text === "Fail" || text === "Absent" ? "red" as const : undefined);

export async function overallReportPdf(input: ReportInput, fonts?: InvoiceFonts): Promise<Uint8Array> {
  const { results: r } = input, st = r.stats, ranked = r.students.filter((s) => s.rank !== null).sort((a, b) => a.rank! - b.rank!);
  const kit = await pdfKit(input.school, { title: `${input.exam} results`, year: input.year, generated: input.generated, landscape: r.subjects.length > 6 }, fonts);
  kit.start({ kicker: "Examination results", title: input.exam, sub: `${st.students} student${st.students === 1 ? "" : "s"} · ${r.subjects.length} subject${r.subjects.length === 1 ? "" : "s"}`, pill: input.classLabel });
  kit.figures([
    { label: "Students", value: String(st.students), sub: st.incomplete ? `${st.incomplete} with marks to enter` : "All marks entered" },
    { label: "Passed", value: String(st.passed), sub: `Pass ${pctText(st.passPct)}` },
    { label: "Failed", value: String(st.failed + st.absent), sub: `Fail ${pctText(st.failPct)}` },
    { label: "Absent", value: String(st.absentees), sub: "for one or more papers" },
    { label: "Class average", value: pctText(st.average), sub: `Highest ${pctText(st.highest)}` },
  ]);
  kit.heading("Top scorers");
  kit.table([{ label: "Rank", w: 1, align: "center", bold: true }, { label: "Student", w: 5, bold: true }, { label: "Class", w: 2 }, { label: "Total", w: 2, align: "right" }, { label: "%", w: 1.5, align: "right" }],
    ranked.slice(0, 5).map((s) => [String(s.rank), s.c.name, s.c.cls, `${s.total} / ${s.max}`, pctText(s.pct)]));
  kit.heading("Subject-wise results");
  kit.table([{ label: "Subject", w: 3.4, bold: true }, { label: "Max", w: 1.2, align: "right" }, { label: "Sat", w: 1.2, align: "right" }, { label: "Absent", w: 1.6, align: "right" }, { label: "Pass %", w: 1.6, align: "right" },
    { label: "Failed", w: 1.6, align: "right" }, { label: "Average", w: 1.8, align: "right" }, { label: "Highest", w: 1.8, align: "right" }, { label: "Topper", w: 3.6 }],
    r.subjects.map((s) => [s.paper.subject, s.max ? String(s.max) : "Grade", String(s.appeared), String(s.absent), pctText(s.passPct), String(s.failed), num(s.average), num(s.highest), names(s.toppers)]), { size: 8.5 });
  kit.heading("Marks of every student");
  const cols: PdfColumn[] = [{ label: "Roll", w: 1.2 }, { label: "Student", w: 4.5, bold: true }, ...r.subjects.map((s): PdfColumn => ({ label: s.paper.subject, w: 1.6, align: "center" })),
    { label: "Total", w: 1.8, align: "right", bold: true }, { label: "%", w: 1.5, align: "right" }, { label: "Rank", w: 1.1, align: "center" }, { label: "Result", w: 1.9 }];
  kit.table(cols, r.students.map((s) => [String(s.c.roll), s.c.name, ...r.subjects.map((sub) => markText(s.marks.find((m) => m.paper.id === sub.paper.id))), s.max ? `${s.total}/${s.max}` : "–", pctText(s.pct), s.rank === null ? "–" : String(s.rank), s.result]),
    { size: 8.5, rowH: 19, tone: (row, i) => (i === cols.length - 1 ? tone(row[i]!) : undefined) });
  kit.ensure(24);
  kit.draw("AB absent · EX exempt · DQ disqualified · – not entered", kit.margin, kit.y - 8, 8, false, kit.colors.muted);
  return kit.finish();
}

/** One page per student: marks in each subject, total, percentage, result and rank. */
export async function studentReportsPdf(input: ReportInput, students: StudentResult[], fonts?: InvoiceFonts): Promise<Uint8Array> {
  const ranked = input.results.students.filter((s) => s.rank !== null).length;
  const kit = await pdfKit(input.school, { title: `${input.exam} report`, year: input.year, generated: input.generated }, fonts);
  for (const s of students) {
    kit.start({ kicker: "Report card", title: input.exam, sub: `${s.c.name} · Roll ${s.c.roll}${s.c.grn ? ` · Admission no. ${s.c.grn}` : ""}`, pill: s.c.cls });
    kit.figures([
      { label: "Total", value: s.max ? `${s.total} / ${s.max}` : "–" }, { label: "Percentage", value: pctText(s.pct) },
      { label: "Result", value: s.result }, { label: "Rank", value: rankText(s, ranked) },
    ]);
    kit.heading("Marks");
    kit.table([{ label: "Subject", w: 5, bold: true }, { label: "Out of", w: 1.5, align: "right" }, { label: "Marks", w: 1.5, align: "right", bold: true }, { label: "%", w: 1.5, align: "right" }, { label: "Grade", w: 1.5, align: "center" }, { label: "Result", w: 2 }],
      s.marks.map((m) => [m.paper.subject, m.max ? String(m.max) : "Grade", markText(m), m.eval.pct === null ? "–" : `${Math.round(m.eval.pct * 10) / 10}%`, m.eval.grade === "--" ? "–" : m.eval.grade, m.outcome]),
      { rowH: 24, tone: (row, i) => (i === 5 ? tone(row[i]!) : undefined) });
    kit.ensure(90);
    const y = kit.y - 70;
    kit.line(kit.margin, kit.margin + 150, y); kit.line(kit.right - 150, kit.right, y);
    kit.draw("Class teacher", kit.margin, y - 13, 9, false, kit.colors.muted);
    kit.drawRight("Principal", kit.right, y - 13, 9, false, kit.colors.muted);
    kit.y = y - 20;
  }
  return kit.finish();
}

const head = (labels: string[]): XlsxCell[] => labels.map((l): XlsxCell => [l, 2]);
const top = (input: ReportInput, line: string): XlsxCell[][] => [[[input.school.name?.trim() || "School", 3]], [[`${input.exam}${input.year ? ` · ${input.year}` : ""}`, 1]], [[line, 1]], []];
const foot = (input: ReportInput): XlsxCell[][] => [[], [[generatedText(input.generated), 0]]];
const numOr = (v: number | null): XlsxCell => [v === null ? "–" : v, 0];
const markCell = (m: SubjectMark | undefined): XlsxCell => (m && m.total !== null && m.max > 0 ? [m.total, 0] : [markText(m), 0]);

export function overallReportXlsx(input: ReportInput): Uint8Array {
  const { results: r } = input, st = r.stats;
  return xlsxWorkbook([
    { name: "Summary", widths: [26, 10, 10, 10, 10, 10, 10, 10, 30], rows: [
      ...top(input, input.classLabel),
      [["Students", 1], [st.students, 0]], [["Passed", 1], [st.passed, 0], [pctText(st.passPct), 0]], [["Failed", 1], [st.failed + st.absent, 0], [pctText(st.failPct), 0]],
      [["Absent for one or more papers", 1], [st.absentees, 0]], [["Marks still to enter", 1], [st.incomplete, 0]], [["Class average", 1], [pctText(st.average), 0]], [["Highest", 1], [pctText(st.highest), 0]], [],
      head(["Subject", "Out of", "Appeared", "Absent", "Passed", "Failed", "Pass %", "Average", "Highest", "Topper"]),
      ...r.subjects.map((s): XlsxCell[] => [[s.paper.subject, 1], [s.max || "Grade", 0], [s.appeared, 0], [s.absent, 0], [s.passed, 0], [s.failed, 0], [pctText(s.passPct), 0], numOr(s.average), numOr(s.highest), [names(s.toppers), 0]]),
      ...foot(input)] },
    { name: "Marks", widths: [8, 28, 10, ...r.subjects.map(() => 12), 10, 10, 10, 8, 12], rows: [
      ...top(input, input.classLabel),
      head(["Roll", "Student", "Class", ...r.subjects.map((s) => `${s.paper.subject}${s.max ? ` (${s.max})` : ""}`), "Total", "Out of", "%", "Rank", "Result"]),
      ...r.students.map((s): XlsxCell[] => [[String(s.c.roll), 0], [s.c.name, 1], [s.c.cls, 0], ...r.subjects.map((sub) => markCell(s.marks.find((m) => m.paper.id === sub.paper.id))), [s.total, 0], [s.max, 0], numOr(s.pct), numOr(s.rank), [s.result, 0]]),
      [], [["AB absent · EX exempt · DQ disqualified · – not entered", 0]], ...foot(input)] },
  ]);
}

/** One sheet per student. */
export function studentReportsXlsx(input: ReportInput, students: StudentResult[]): Uint8Array {
  const ranked = input.results.students.filter((s) => s.rank !== null).length;
  return xlsxWorkbook(students.map((s) => ({ name: `${s.c.roll} ${s.c.name}`, widths: [28, 10, 10, 10, 10, 12], rows: [
    ...top(input, `${s.c.name} · ${s.c.cls} · Roll ${s.c.roll}`),
    head(["Subject", "Out of", "Marks", "%", "Grade", "Result"]),
    ...s.marks.map((m): XlsxCell[] => [[m.paper.subject, 1], [m.max || "Grade", 0], markCell(m), numOr(m.eval.pct === null ? null : Math.round(m.eval.pct * 10) / 10), [m.eval.grade === "--" ? "–" : m.eval.grade, 0], [m.outcome, 0]]),
    [], [["Total", 1], [s.max, 0], [s.total, 0], numOr(s.pct)], [["Result", 1], [s.result, 0]], [["Rank", 1], [rankText(s, ranked), 0]],
    ...foot(input)] })));
}

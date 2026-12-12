import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { calendarDocument, calendarFilename, calendarPdf } from "./calendarPdf";
import type { AcademicHierarchy } from "./academicStructure";

const TE = { key: "term_exam", name: "Term exam", short: "TE", count: 1 };
const kg: AcademicHierarchy = { id: "kg", name: "Kindergarten", periodLabel: "Term", grades: ["LKG", "UKG"], periods: [{ id: "t1", name: "Term 1", exams: [TE] }, { id: "t2", name: "Term 2", exams: [TE] }],
  calendar: { periods: { t1: { start: "2026-06-01", end: "2026-09-30" }, t2: { start: "2026-10-12", end: "2027-03-20" } }, exams: { "term_exam#1": { start: "2026-09-20", end: "2026-09-25" } }, holidays: [{ id: "h2", name: "KG picnic break", start: "2026-10-05", end: "" }] } };
const senior: AcademicHierarchy = { id: "sr", name: "Senior", periodLabel: "Semester", grades: ["11", "12"], periods: [{ id: "s1", name: "Semester 1", exams: [] }],
  calendar: { periods: { s1: { start: "2026-06-08", end: "2026-10-31" } }, exams: {}, holidays: [] } };
const base = { hierarchies: [kg, senior], schoolHolidays: [{ id: "h1", name: "Independence Day", start: "2026-08-15", end: "" }], allGrades: ["LKG", "UKG", "11", "12"],
  events: [{ title: "Sports Day", start: "2026-08-15", end: "2026-08-15", grades: [] }, { title: "Farewell", start: "2026-10-20", grades: ["12"] }] };

describe("Academic calendar PDF", () => {
  it("lists the whole school month by month, saying whose each date is", () => {
    const doc = calendarDocument({ ...base, scope: { kind: "school" } });
    expect(doc.scope).toBe("Whole school");
    expect(doc.sections.map((s) => s.title)).toEqual(["June 2026", "August 2026", "September 2026", "October 2026", "March 2027"]);
    expect(doc.sections[0]!.rows.map((r) => [r.date, r.lines.map((l) => `${l.text}|${l.note ?? ""}`)])).toEqual([["Mon, 1 Jun", ["Term 1 begins|Kindergarten"]], ["Mon, 8 Jun", ["Semester 1 begins|Senior"]]]);
    // things of one day share a row; a holiday and an event for everyone carry no note
    expect(doc.sections[1]!.rows).toEqual([{ start: "2026-08-15", end: "2026-08-15", date: "Sat, 15 Aug", lines: [{ kind: "holiday", text: "Independence Day", note: undefined }, { kind: "event", text: "Sports Day", note: undefined }] }]);
    expect(doc.sections[3]!.rows.find((r) => r.lines[0]!.text === "Farewell")!.lines[0]!.note).toBe("Grade 12");
  });

  it("lists a set of grades term by term, with the dates between the terms, and only its own things", () => {
    const doc = calendarDocument({ ...base, scope: { kind: "hierarchy", id: "kg" } });
    expect([doc.scope, doc.scopeDetail]).toEqual(["Kindergarten", "Grades LKG, UKG"]);
    expect(doc.sections.map((s) => [s.title, s.sub])).toEqual([["Term 1", "1 Jun 2026 – 30 Sep 2026"], ["Between Term 1 and Term 2", undefined], ["Term 2", "12 Oct 2026 – 20 Mar 2027"]]);
    expect(doc.sections[0]!.rows.map((r) => `${r.date}: ${r.lines.map((l) => l.text).join(" + ")}`)).toEqual([
      "Mon, 1 Jun: Term 1 begins", "Sat, 15 Aug: Independence Day + Sports Day", "20 Sep – 25 Sep: Term exam 1", "Wed, 30 Sep: Term 1 ends"]);
    expect(doc.sections[1]!.rows[0]!.lines[0]).toMatchObject({ kind: "holiday", text: "KG picnic break" });
    expect(JSON.stringify(doc)).not.toMatch(/Farewell|Semester/);
  });

  it("lists one grade with its hierarchy's terms and the events of that grade", () => {
    const doc = calendarDocument({ ...base, scope: { kind: "grade", grade: "12" } });
    expect([doc.scope, doc.scopeDetail]).toEqual(["Grade 12", "Follows Senior"]);
    expect(doc.sections[0]!.rows.map((r) => r.lines.map((l) => l.text + (l.note ?? "")).join(" + "))).toEqual(["Semester 1 begins", "Independence Day + Sports Day", "Farewell", "Semester 1 ends"]);
    expect(calendarDocument({ ...base, scope: { kind: "grade", grade: "5" } }).scopeDetail).toBe("No academic hierarchy set");
  });

  it("makes a PDF, running on to more pages for a long calendar", async () => {
    const [regular, malayalam, bold] = await Promise.all(["NotoSans-Regular.ttf", "NotoSansMalayalam-Regular.ttf", "NotoSans-Bold.ttf"].map(async (name) => new Uint8Array(await readFile(`public/fonts/${name}`))));
    const fonts = { regular: regular!, malayalam: malayalam!, bold };
    const make = (events: typeof base.events) => calendarPdf({ school: { name: "Sample School", details: ["Kochi", "0484 000000"] }, year: "2026-27", yearDates: { start: "2026-06-01", end: "2027-03-31" },
      doc: calendarDocument({ ...base, events, scope: { kind: "school" } }), exported: new Date("2026-12-12T10:00:00Z") }, fonts);
    const { PDFDocument } = await import("pdf-lib");
    const one = await make(base.events);
    expect(new TextDecoder().decode(one.slice(0, 5))).toBe("%PDF-");
    expect((await PDFDocument.load(one)).getPageCount()).toBe(1);
    const many = await make(Array.from({ length: 90 }, (_, i) => ({ title: `Event ${i + 1}`, start: `2026-07-${String((i % 28) + 1).padStart(2, "0")}`, grades: [] })));
    expect((await PDFDocument.load(many)).getPageCount()).toBeGreaterThan(1);
    expect(calendarFilename("2026-27", "Grade 12")).toBe("academic-calendar-2026-27-grade-12.pdf");
  });
});

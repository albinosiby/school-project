import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { instructionLines, timetableFilename, timetablePdf, timetableXlsx, type TimetableFile } from "./timetableFiles";

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ date: `2026-12-${String(10 + (i % 15)).padStart(2, "0")}`, subject: i ? `Subject ${i}` : "മലയാളം & <English>", start: "9:00 AM", end: "12:00 PM", marks: "25 marks" }));
const file: TimetableFile = { school: { name: "Sample School", city: "Chemperi" }, exam: "Internal exam 3", term: "Term 2", year: "2026-27", generated: new Date("2026-12-10T04:30:00Z"),
  instructions: ["Wearing correct uniform and ID tag is mandatory to enter school premises.", "Serious offence like plagiarism or cheating will result in expulsion or disqualification for that paper, and the parents are informed on the same day by the class teacher.", "No student may leave the examination hall during the exam unless it is an emergency."],
  sheets: [{ title: "Grade LKG", divisions: "LKG-A", rows: rows(6) }, { title: "Grade UKG", divisions: "UKG-A", rows: rows(30) }] };

describe("exam timetable files", () => {
  it("makes a PDF with a page per grade, running on when a grade is long", async () => {
    const [regular, malayalam, bold] = await Promise.all(["NotoSans-Regular.ttf", "NotoSansMalayalam-Regular.ttf", "NotoSans-Bold.ttf"].map(async (name) => new Uint8Array(await readFile(`public/fonts/${name}`))));
    const bytes = await timetablePdf(file, { regular: regular!, malayalam: malayalam!, bold });
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("%PDF");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3);
    if (process.env.TIMETABLE_QA_PATH) await (await import("node:fs/promises")).writeFile(`${process.env.TIMETABLE_QA_PATH}.pdf`, bytes);
    // many instructions: smaller type first, then a page of their own
    const many = (n: number) => timetablePdf({ ...file, sheets: [file.sheets[0]!], instructions: Array.from({ length: n }, (_, i) => `Instruction ${i + 1}: reach the school at least 15 minutes before the exam starts and bring your own pens.`) }, { regular: regular!, malayalam: malayalam!, bold });
    expect((await PDFDocument.load(await many(16))).getPageCount()).toBe(1);
    const long = await many(40);
    expect((await PDFDocument.load(long)).getPageCount()).toBe(2);
    if (process.env.TIMETABLE_QA_PATH) await (await import("node:fs/promises")).writeFile(`${process.env.TIMETABLE_QA_PATH}-long.pdf`, long);
  });

  it("makes an Excel workbook with a sheet per grade", async () => {
    const bytes = timetableXlsx(file);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith("PK")).toBe(true);
    expect(text).toContain('<sheet name="Grade LKG" sheetId="1" r:id="rId1"/><sheet name="Grade UKG" sheetId="2" r:id="rId2"/>');
    expect(text).toContain("Sample School");
    expect(text).toContain("മലയാളം &amp; &lt;English&gt;");
    expect(text).toContain("Generated on 10 December 2026");
    expect(text).toContain("Instructions for the students");
    expect(text).toContain("• No student may leave the examination hall");
    expect(instructionLines(" - One\n\n2. Two \n• Three")).toEqual(["One", "Two", "Three"]);
    if (process.env.TIMETABLE_QA_PATH) await (await import("node:fs/promises")).writeFile(`${process.env.TIMETABLE_QA_PATH}.xlsx`, bytes);
    expect(timetableFilename(file, "xlsx")).toBe("Internal-exam-3-timetable.xlsx");
  });
});

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { dueReminders, sendCalendarReminders } = require("./calendarReminders");

const calendar = {
  holidays: [{ id: "h1", name: "Independence Day", start: "2026-08-15", end: "2026-08-15" }],
  hierarchies: [{ id: "pat_senior", name: "Senior", grades: ["11", "12"],
    terms: [{ id: "s2", name: "Semester 2", start: "2026-08-15", end: "2027-03-31" }],
    exams: [{ key: "internal_exam#1", name: "Internal exam 1", start: "2026-08-15", end: "2026-08-20" }, { key: "internal_exam#2", name: "Internal exam 2", start: "2026-08-21", end: "2026-08-21" }],
    holidays: [{ id: "h2", name: "Study leave", start: "2026-08-15", end: "2026-08-16" }] }],
};

test("the evening before: school holidays to everyone, a hierarchy's days to its grades; exams also a week ahead", () => {
  const due = dueReminders(calendar, "2026-08-15", "2026-08-21");
  assert.deepEqual(due.map((r) => [r.id, r.grades, r.message.title]), [
    ["holiday:school:h1:2026-08-15", [], "Holiday tomorrow: Independence Day"],
    ["holiday:pat_senior:h2:2026-08-15", ["11", "12"], "Holiday tomorrow: Study leave"],
    ["exam1:pat_senior:internal_exam#1:2026-08-15", ["11", "12"], "Internal exam 1 starts tomorrow"],
    ["exam7:pat_senior:internal_exam#2:2026-08-21", ["11", "12"], "Internal exam 2 starts in a week"],
    ["term:pat_senior:s2:2026-08-15", ["11", "12"], "Semester 2 starts tomorrow"],
  ]);
  assert.equal(due[0].message.body, "School is closed Sat 15 Aug.");
  assert.equal(due[1].message.body, "Senior: no classes Sat 15 Aug – Sun 16 Aug.");
  assert.deepEqual(due[0].message.routes, { parent: "/more/calendar", teacher: "/school-year?tab=calendar" });
  assert.deepEqual(dueReminders(calendar, "2026-08-16", "2026-08-22"), []);
  assert.deepEqual(dueReminders(undefined, "2026-08-15", "2026-08-21"), []);
});

test("sends once in the school's 5 pm hour", async () => {
  const doc = (data) => ({ exists: !!data, data: () => data, get: (k) => data?.[k] });
  const school = { id: "sch1", collection: (name) => ({ doc: () => ({ get: async () => (name === "school" ? doc(calendar) : doc({ timezone: "Asia/Kolkata" })) }) }) };
  const db = { collection: (name) => (name === "schools" ? { listDocuments: async () => [school] } : { doc: () => ({ get: async () => doc({ status: "active" }) }) }) };
  const calls = [];
  const service = { broadcast: async (...args) => { calls.push(args); return 1; } };
  const at = (hhmm) => Date.parse(`2026-08-14T${hhmm}:00+05:30`);
  assert.equal(await sendCalendarReminders(at("09:00"), service, db), 0);
  assert.equal(await sendCalendarReminders(at("17:20"), service, db), 5);
  assert.deepEqual(calls[0].slice(0, 2), ["sch1", "calendar:holiday:school:h1:2026-08-15"]);
  assert.deepEqual([calls[0][3], calls[0][4]], ["All School", []]);
  assert.deepEqual(calls[2][4], ["11", "12"]);
});

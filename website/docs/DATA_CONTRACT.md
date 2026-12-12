# Data contract: Admin Web ↔ Teacher App ↔ Parent App

Single source of truth for how the three apps share one Firestore. If an app and this file disagree, fix the app.
Demo tenant: **Greenfield International School**, AY 2026-27, Term 2.

## 1. Tenancy and accounts

- Every school's data lives at `schools/{schoolId}/{collection}/{id}`. `schoolId` is an opaque id (for the existing demo school it equals the admin's auth uid; new schools may use any id). Multiple schools share one backend.
- `users/{authUid}` maps a login to its school. Its application role is `admin`, `staff`, `teacher`, `parent`, `driver`, or `attendant`. The managed staff title is stored separately in `staffRole`; `staffId` links to the staff directory and `crewId` links transport logins to their crew record.
- Super Admin provisions School Admin logins. Public signup links open the school sign-in page.
- Staff & HR saves a profile through `saveStaffProfile` with `{ requestId, profile, staffId?, photo? }`. It returns `{ staffId, empId }`. A new directory ID is based on the request UUID, and the employee ID can be generated or entered manually. `staff_employee_ids` reserves employee IDs per school. The directory keeps the fields used by the apps. `staff_hr` holds private profile details, and `staff_hr_photos` holds the optional resized photo. `getStaffProfile` reads those records for school admins. `deleteStaffProfile` removes those records and a linked login when the member can be deleted from Staff & HR.
- `setStaffAppLogin` takes `{ staffId, email, role }` to create a login or `{ staffId, replace: true }` to replace its password. It returns `{ email, password }` to the requesting school admin. The dashboard displays the generated password once. Firebase Auth manages the credential, and the directory keeps the login email and linked UID. Teacher and HOD accounts use the Teacher app. Driver accounts use the Driver app. Helper (role `attendant`) and every other non-teaching designation (role `staff`) use the Edvio Staff app (§17).
- The setup wizard and `/staff-access` keep using `createSchoolStaff` to send a password setup link through Nodemailer. `resendSchoolStaffInvite` checks the caller’s school and invitation role before resending. The invitation path uses `stf_{authUid}` and `crw_{authUid}`. Older numeric IDs remain valid.
- An email belongs to exactly one school (Firebase Auth emails are global).

## 2. Ids and conventions

- Ids are stable and never names: `stf_001`, `stu_001`, `cls_10B`, `asg_001`, `per_10B_Mon_3`.
- Student ids are zero-padded to 3+ digits (`stu_001`…); roster students are `stu_101` onward.
- LKG–10 class id = `cls_{grade}{SECTION}` (grade `"10"`, section `"B"` → `cls_10B`). Grades 11–12 use `cls_{grade}_{streamId}_{SECTION}`, e.g. `cls_11_science_A` and `cls_11_commerce_A`. Canonical `streamId` values are `science`, `commerce`, `humanities`; `stream` stores the display name. Section letters restart within each stream. Both `grade` and `section` stay strings.
- Day names `Mon…Sat`; teacher app numbers them 1..6 locally. Period numbers 1..8; teacher app shows `P1..P8`.
- Dates `YYYY-MM-DD`, times `HH:mm`.
- Every doc written by an app carries `updatedAt` (ISO string or server timestamp), `updatedBy` (auth uid). Soft delete with `deleted: true` is allowed; hard delete only by admin.
- School administrators and owners can open retained student records with `deleted: true` from historical links.
  These profiles are labelled Removed student and are read-only: profile, division, transport, parent-account and
  document changes are unavailable, while saved information and document preview/download remain accessible.
  Opening the profile does not restore the student. Removed students stay out of the directory and new concession choices.
- A person is referred to by id plus a denormalized display name (`teacher: "Mrs. Anita Sharma"`, `teacherId: "stf_025"`). Id wins; the name is for display and for old views.

## 3. Shared master collections (admin writes, teacher + parent read)

Senior school setup: `onb_data/s3.values.cfg` stores `{grade, sections, cap, streams:[{id, sections, cap}]}` for
Grades 11–12. Each stream creates its own `set_sections/sec_grade11_science` row, e.g.
`{grade:"Grade 11", streamId:"science", stream:"Science", sections:["11-Science-A"], roster:0, cap:30}`.
Grade-level `cap`/`sections` remain for older setup answers; stream entries are authoritative for new senior setup.
Existing occupied classes are retained when settings change. Unassigned senior students must be explicitly assigned
to a configured stream through Students & Guardians; billing never infers a stream from a section letter.

Fee scope keys are ordinary grades for LKG–10 and `{grade}:{streamId}` for 11–12 (`11:science`). Both
`onb_data/s5.values.grades` and each fee item's `grades` array use these scope keys. A structured
`fee_structure/fs_11_science` has `{grade:"11", streamId:"science", stream:"Science", schemaVersion:2,
academicYear, termsPerYear, items:[{id,name,amount,grades:["11:science"],frequency,dueDate,mandatory,newStudentsOnly}]}`.
`dueDate` can be an empty string. Existing lower-grade document ids remain unchanged. Saving senior fees replaces
the old class-wide senior rate with stream records in the same batch; issued invoices remain unchanged. A saved
class-wide senior fee is expanded to its configured streams for review in the editor. Different rates need distinct
fee items scoped to their class and stream. Payment preferences remain in `set_config/fee_policy`.

Attendance warnings use `set_config/attendance_policy.minimumPercent` (finite number, 0–100 inclusive;
default 75 when absent/invalid) as the school minimum. Optional `byGrade` (`{ "<grade>": percent }`, keyed by the
bare grade of `classes.grade`, e.g. `"10"`, `"LKG"`) overrides it per grade; a grade without a valid entry uses the
school minimum, and `{}` means the same minimum for every grade. Admins configure both in Settings → Leave & Role
Policies → Student Attendance Requirement. Student warning counts and colours, daily attendance colours and
attendance/marks reports use the student's or class's grade. mobileSync publishes them to `school/mobile` as
`minimumAttendance` and `minimumAttendanceByGrade`. Writes retain other fields, include `updatedAt`/`updatedBy`, and
reject overwriting a concurrent change to the minimum or the per-grade values.

Batch billing requires an explicit senior stream and matches the student's linked class, canonical stream metadata,
or stream-bearing class id. Missing assignments are excluded with a visible warning. Invoice records copy
`streamId` and `stream`; the billing-period key deliberately excludes stream to prevent charging a transferred student
twice for the same period. Optional parent payment messages target only newly created invoices in the selected batch.
CSV student import appends `stream` as its sixth column; older five-column files remain valid for LKG–10.
No new API endpoints, indexes, or broader permissions are needed for these school-scoped document writes.

| Collection | Shape (new fields in **bold**) |
|---|---|
| `school` (doc `school`) | `name, short, board, affiliation, city, academicYear, term` (**term** `"Term 2"`) |
| `staff` | `name, empId, department, role, status, phone, **email**, **authUid?**, **designation?**, **subjects?**, **joined?**` |
| `classes` | `id, grade, section, streamId?, stream?, **classTeacherId**, **room**, **wing**, **studentCount?**, divisionAssignmentRevision?` |
| `assignments` | `classId, subject, teacherId, **topic?**, **periodsPerWeek?**` (who teaches what to which class) |
| `students` | `name, grn, grade, section, streamId?, stream?, **classId**, **roll** (int), guardian, **guardianId?**, phone, status, attendance, **photo?** (`data:image/jpeg;base64,…` thumbnail ≤ 192 px written by the dashboard when the photograph is uploaded; the apps draw it in avatars)` (**`perfGrade?`** is the optional letter grade; the teacher app must not store a letter grade in `grade`) |
| `ops_periods` (the timetable) | `classId, grade, section, day:"Mon", period:1..configured bell periodCount (max 12), subject, teacher (name), teacherId, room`. Saved lessons beyond the current count are retained separately for review. |
| `ops_substitutions` (new) | `date, day, period, classId, subject, absentTeacherId, substituteTeacherId, status: "Assigned"|"Accepted"|"Declined", topic?, note?` |
| `exm_cycles`, `exm_papers`, `exm_candidates` | existing; `exm_candidates` become one per student of rostered classes: `id=cand_{studentId}, studentId, name, roll, grn, cls("8-A"), grade, section`; `exm_papers` gain `classIds?: string[]`, `invigilatorId?` |
| `com_notices`, `calendar_events` | existing (admin writes). Teacher app reads them for circulars and calendar |
| `approval_policies`, `set_*` | admin only |

### 3a. Roll numbers (Settings → Classes & Sections → Roll numbers)

- `students.roll` (int 1..999) with `rollAcademicYear`; a number from another year counts as unassigned, and the
  rollover clears both. Every change bumps `classes.rollRevision` so the apps refresh the division.
- `set_config/rolls` `{ auto: bool }` (missing = `true`). While `auto` is on, the `onStudentRollNeeded` trigger
  (`functions/studentRolls.js`) numbers a division whenever a student joins it (admission, division move, rollover)
  or lacks a number: a division with no numbers for the year is numbered 1..n in name order; a numbered division
  gives the newcomer the next number after the highest in use, so nobody else's roll changes mid-year. It skips a
  running rollover (`platform_schools.rolloverJob`) and `auto: false`.
- "Number all classes alphabetically" on the same page renumbers every division 1..n by name in batches; the class
  teacher's `assignStudentRoll` callable and the dashboard's per-class "Assign roll numbers" stay for manual fixes.

### Assessment scheme (Settings → Assessment Scheme)

Yearly academic setup that exams are created from (stage A of `EXAMS_WORKFLOW_PROPOSAL.md`). Admin-only `set_*`
collections; carried forward by rollover like the other settings.

- `set_exam_types/{ext_slug}`: `{name, short, termId ("" = none), weight (percent of the term result), pattern:
  "scheme"|"single", singleMax, shareSubjectWise, countsInTerm, order, active}`. `pattern:"single"` means one theory
  paper of `singleMax` marks per subject (unit tests); `"scheme"` uses the subject scheme's components.
  `shareSubjectWise` is the policy for pushing approved subject marks to parents before the full result.
- `set_subject_schemes/{scheme_{grade}[_{streamId}]}`: `{groupKey ("9:" or "11:science", the exam wizard's class
  key), grade, streamId, scaleId ("default" = `set_grading`), subjects:[{subject, code, mode:"marks"|"grade", theory,
  practical, internal, passMarks, theoryPass, practicalPass, internalPass, weight, gradeOptions, duration (hours),
  enteredBy:"subjectTeacher"|"classTeacher"|"office"}], coScholastic:[string]}`.
- `set_config/academic_calendar`: `{start, end, holidays:[{id, name, start, end ("" = one day)}]}` (YYYY-MM-DD): the
  academic year's dates (Settings → Academic Year) and the holidays of the whole school (Settings → Academic Calendar,
  which shows them with every hierarchy's `calendar` as the school's one academic calendar).
  `weeklyOff: {<weekday "0" Sun … "6" Sat>: "all" | [weeks of the month 1–5]}` are the school's weekly offs (e.g.
  `{"0": "all", "6": [2, 4]}` = every Sunday and the 2nd & 4th Saturday); without it they are read from
  `set_config/regional.workingWeek`, and saving them rewrites that text ("Mon – Sat (2nd & 4th Saturday Off)") so
  attendance and the apps follow. A hierarchy may have its own `weeklyOff` (null = the school's).
- `set_academic_patterns/{pat_slug}` (Settings → Academic Year → Academic hierarchy): `{name (e.g. "Secondary
  classes"), periodLabel: "Term"|"Semester", grades:[bare grade, e.g. "11"], periods:[{id, name, exams:[{key, name,
  short, count (1–20)}]}]}`. How a group of grades runs its year: hierarchy → its terms or semesters (no dates) → the
  exams in each, e.g. `Internal exam ×2, Semester exam ×1`. `key` is the exam name as a slug (`internal_exam`; the end
  exam is `term_exam` / `semester_exam`) and joins the same exam across terms. A grade follows at most one hierarchy;
  every term holds at least one exam. Its terms' exams, joined by `key` with a count per term, are the exams of the
  grade's plan. (A doc without `periods`, saved by an earlier build, takes its terms from `set_terms` with its
  `patternId`.) The dated school terms in `set_terms` (attendance and fee ranges) are separate.
  A hierarchy may hold its academic calendar, for its grades: `calendar:{periods:{<period id>: {start, end}},
  exams:{<sitting key, e.g. "internal_exam#2">: {start, end ("" = one day)}}, holidays:[{id, name, start, end}]}`
  (YYYY-MM-DD). Terms have both dates, in order without overlap, inside `academic_calendar`; an exam falls inside its
  term (or the year when the term is not dated); holidays need a name and fall inside the year. Not yet read by
  attendance, fees, the master calendar (`calendar_events`) or the apps.
- `set_assessment_plans/{plan_{grade}[_{streamId}]}` (Settings → Exams & Assignments, per class group, same keys as
  the subject schemes): `{groupKey, grade, streamId, exams:[{key (one sitting of an exam of the grade's academic
  hierarchy, `<exam key>#<n>`, numbered through the year term by term: "internal_exam#1" … "internal_exam#4"), included
  (false = the grade does not sit it), maxMarks (default out-of), minAttendance, attendanceBasis
  (null = the grade's `examAttendance`), subjects:{<subject>: {included, maxMarks, passMarks, minAttendance (basis
  "subject" only, null = the exam's), paper:[{key, name, questions, marks (per question), attempt (≤
  questions)}]}}}], assignments:{enabled, scope:"term"|"year", count, maxMarks, subjects:{<subject>:
  {enabled, count|null, maxMarks|null}}}, examAttendance:{enabled, percent, basis:"overall"|"subject"}}`. Which exams
  exist and how many per term come only from the grade's hierarchy; the plan never names or counts them. A sitting
  missing from the plan is sat with default settings. A plan saved by an earlier build holds one entry per exam (key
  without `#n`): its sittings start from that entry. Plans carry no weights: older docs may still hold a `weight`,
  which is ignored and dropped on the next save. Students below the attendance needed may not sit the
  exam (basis "overall") or that subject's paper (basis "subject"). Each exam lists every subject of the grade's
  subject scheme: whether it is examined, its out-of marks and its own question paper (Σ attempt × marks must equal
  the subject's `maxMarks` when a paper is set; at least one subject examined). Assignment subject entries hold only
  overrides (null = the grade default). Read by the exam wizard when an exam is created from the academic calendar (below);
  results and the apps do not read plans yet.
- **Exams of the year** (Exams & Results): every hierarchy's sittings with their calendar dates, soonest first. The
  exam is already set up in Settings, so nothing is created by hand: "Make timetable" opens
  `/exams/timetable?hierarchy={set_academic_patterns id}&sitting={sitting key}`, which asks only for the timing, the
  day of each paper (working days only: not the grades' weekly offs or holidays; a first layout puts one paper a day)
  and a room per division. The first save writes the cycle and its papers: the sitting's dates, the hierarchy's
  classes (a grade whose plan does not sit the exam is left out), each subject the plan examines out of its
  `maxMarks` (as `theory`; practical and internal 0) with its `passMarks`. The cycle keeps
  `exm_cycles.hierarchyId` + `sittingKey`; each paper keeps the subject's marking scheme as
  `exm_papers.pattern: [{key, name, questions, marks, attempt}]` (absent when the plan sets none, or for grade-only
  papers). No room is allocated. After publishing, days and times change
  through Reschedule. A one-off exam can still be created with the wizard
  (`/exams/new`), without `hierarchyId`.
- **Question-wise marks**: on a paper with a `pattern`, a mark holds each question's score,
  `exm_marks.questions: {section key: [score | null, …]}` (one entry per question, null = not attempted, whole
  numbers within the section's `marks`), and `theory` is their total: in each section the best `attempt` scores
  count. Teachers may write `questions` (rules: `validQuestionScores`). `par_results.questionWise` carries the
  breakdown for the parent app: `{total, max, attempted, count, sections: [{key, name, marks, attempt, max, scored,
  attempted, questions: [{n, score, counts}]}]}` (null when the paper has no pattern or no question is scored).
- **Calendar and exam timetables for the apps** (`functions/mobileCalendar.js`):
  `school/calendar` = `{weeklyOff, holidays: [{id, name, start, end}], hierarchies: [{id, name, grades, weeklyOff | null,
  terms: [{id, name, start, end}], exams: [{key, name, termName, start, end}], holidays}]}` (undated terms and exams left
  out), rebuilt when a hierarchy, `set_config/academic_calendar` or `regional` changes.
  `par_exam_timetables/{cycleId}__{classId}` = `{cycleId, classId, title, start, end, instructions, updatedAt, papers:
  [{paperId, subject, date, start, end, duration, status}]}` for each division of a published exam (removed when
  it is unpublished). Parents read the timetables of their children's classes. Parent app: More > Exam Timetable
  (`/more/exams`) and Academic Calendar (`/more/calendar`). Teacher app: More > Exams & Calendar (`/school-year`), built
  from `school/calendar`, `exm_cycles` and `exm_papers` of the teacher's classes.
- **Academic calendar reminders** (`sendAcademicCalendarReminders`, hourly, sent in the school's 17:00 hour): the
  evening before a holiday, an exam or a term starts, and a week before an exam. School holidays go to the whole
  school; a hierarchy's days to the parents of its grades and to the staff. Source ids `calendar:{kind}:{…}:{date}`.
- **Assignments of the year** (Exams & Results): the graded assignments a grade's plan sets per subject
  (`set_assessment_plans.assignments`: count per term or per year, marks each is out of). Independent of homework:
  `ops_homework` never counts. A planned assignment is marked in
  `exm_assignments/{classId}__{subject slug}__{periodId | "year"}__{number}` = `{classId, grade, subject, periodId,
  periodName, number, maxMarks, title, date, marks: {studentId: whole marks}}`. Written by the admin web and by the
  subject teacher of the class (teacher app: More > Assignment Marks; rules `validTeacherAssignment` check the slot
  against the plan). `functions/assignmentPlan.js` publishes the plan to the apps as `school/assignment_plan` =
  `{classes: {classId: {periods: [{id, name}], subjects: {subject: {count, maxMarks}}}}}` and copies each student's mark
  to `par_assignments/{studentId}__{assignmentId}` = `{studentId, classId, subject, periodId, periodName, number,
  maxMarks, title, date, marks, updatedAt}` (parent app: More > Assignment Marks).
- **Exam-day reminder** (`sendExamDayReminders`, every 30 minutes): in the school's morning (06:00 – 08:59 local, and
  before the paper starts) each family of a student sitting a published, still-scheduled paper that day gets
  `par_notifications/exam_day_{date}_{paperId}_{studentId}_{uid}`: "Exam today · {subject}", with the student, the
  exam and the time; it opens `/more/exams`.
- The wizard's Exam type picker lists active `set_exam_types` (falling back to a fixed list when none exist) and
  stores `exm_cycles.examTypeId` and `termId` beside the legacy `examType` name. Selecting a class group for the
  first time pre-fills its subjects from the scheme, scaled to the exam type; "Reset to … scheme" re-applies it.

### Mark sheets and class results

Stages C–E of the workflow. Full field lists, transitions and server actions are in `EXAMS_SHEETS_RESULTS_CONTRACT.md`.

- `exm_sheets/{paperId}__{classId}`: the unit of marks work (one subject × division) with `ownerId`, `rosterIds`,
  `components` and `status: NotStarted|InProgress|Submitted|Returned|Approved|Locked`. Created by the
  `manageExamination` action `openEntry`. The owner (teacher) submits by writing `status:"Submitted"` directly;
  admins return, approve, reopen and reassign through `sheetReturn|sheetApprove|sheetReopen|sheetAssign`.
  Approval sets `verified` + `verificationFingerprint` on every rostered `exm_marks` row. Teacher writes to
  `exm_marks` are governed by the sheet when one exists (owner, open status, all components); papers without a
  sheet keep the legacy paper-level rule.
- `exm_results/{cycleId}__{studentId}` and `exm_class_results/{cycleId}__{classId}`: compiled, versioned results
  (`Compiled → Approved → Published → Superseded`, `stale` after a reopen) written only by the server through
  `compile|signOff|publishResults|withdrawResults`. Publishing a class adds it to every paper's `publishedClassIds`,
  so the existing `par_results` projection and parent push keep working; parents may also read their own
  Published `exm_results`.
- `exm_cycles.stage`: `setup|scheduled|entry|tabulation|published|closed`, additive to `status`.

### Examination setup and publication

The school dashboard uses six steps in Exams & Results > Create Exam Cycle. Drafts need only a name and can be
saved from every step. Publishing validates the selected divisions, subject components, pass marks and timetable.
Rooms and invigilators are optional. Course-specific classes retain their actual class IDs throughout the workflow.

- `exm_cycles` stores academic year, exam type, description, selected `classIds`, `excludedStudentIds`, `resultRules`,
  `setupVersion` and `publicationState` (`draft`, `scheduled`, `published`). `publishAt` is UTC and
  `publicationTimezone` records the school timezone used to interpret the date-time picker.
- Each `exm_papers` row stores subject-specific theory/practical/internal maxima and pass marks, grade descriptors,
  result weight, instructions, per-class `evaluatorIds`, and a frozen `studentIds` participant list. `setupPlanned`
  includes scheduled publications in conflict detection. `setupPublished` distinguishes published papers from drafts.
- Candidate synchronization precedes the atomic cycle/paper save. `exm_config/schedule_guard` serializes setup saves
  so a competing publication rechecks the current server timetable. Published exam configuration is read-only.
- `publishScheduledExams` runs every five minutes. It publishes due exams and unlocks their papers atomically.
  `onExamTimetablePublished` sends each participating child's parent their subject timetable through in-app notifications.
- Practical, internal and grade-only entries are managed in the school dashboard. The teacher app handles theory marks
  for its assigned examiner and respects excluded participants and locked papers through Firestore rules.
- Marks use `verificationFingerprint` to invalidate review when reviewed values change. The overall-results view applies
  the chosen calculation, rounding and ranking settings. Exempt and grade-only subjects are excluded from numeric totals.
  Parent-result projections retain practical marks, school grades and calculation settings.

## 4. Collections both sides write (shared records)

These are one collection read by both apps. The teacher app's local collection name is on the right.

| Collection | Writer | Teacher-local name | Shape |
|---|---|---|---|
| `ops_attendance` | teacher | `att_records` | id `{date}_{classId}_{period}`; `date, classId, grade, section, period, total, marks:{studentId:"A"|"L"|"E"}` (only non-present listed; absent key = present), `submitted, teacherId, updatedAt`. Admin views must derive P/A/L counts from `total` and `marks`. |
| `ops_homework` | teacher | `tk_homework` | teacher shape (`classId, title, subject, due, maxMarks, description, status, createdAt, submissions:{studentId:{status,marks,feedback,gradedAt}}`) **plus denormalized**: `teacherId, teacher, grade, section, assigned, submitted (count), total (count)` so existing admin lists keep working |
| `exm_marks` | teacher | `att_marks` | existing admin shape `paperId, candId, theory, internal, medical, verified`, plus `studentId, teacherId, enteredAt`; admin may set `locked` on the cycle/paper |
| `staff_leaves` (new) | teacher | `lm_my` | `staffId, type, from, to, days, reason, status:"Pending"|"Approved"|"Rejected", decidedBy?, decidedAt?` and a mirrored `approvals` row so the admin approvals queue shows it |
| `student_leaves` (new) | parent (later); teacher decides | `lm_student`, `att_slips` | `studentId, classId, from, to, reason, status, decisionNote?` |
| `live_classes` (new) | teacher | `lv_sessions` | `title, classId, subject, teacherId, date, time, mins, medium:"Google Meet", link, status, createdAt` plus `live_classes/{id}/joins/{authUid} = {joinedAt}` |

## 5. Teacher-private collections

Everything else in the teacher app (`tt_*` extras, `tk_*` tasks/duties/syllabus, `cl_*`, `ls_*`, `ts_*`, `hm_*`, `ms_*`, `pm_*`, `ed_*`, `cr_*`, `att_*` leftovers) is stored under the same school with the same name and a `teacherId` field. Admin does not need them yet; rules still scope them to the owning teacher. They move to shared collections when an admin or parent screen needs them (messages, meetings, certificates are next).

- **Lesson plans** (`ls_plans`, teacher-private): a chapter of one subject in one class taught over sessions — `{cls, classId, subject, title, chapter, summary, outcomes: [string], sessions: [{id, date, slot ("P2", the teacher's timetable period), focus, activities: [{title, mins}], homework, status: planned|taught|skipped, note, taughtAt}], attachments: [{name, size, url, path, contentType, bytes}] (Storage `schools/{sid}/lesson-plans/{uid}/…`), draft, review: {state: none|submitted|approved|changes, note, by, at, submittedAt}, copiedFrom, stage, sessionCount, taughtCount}`. The admin web reads every teacher's plans (Lesson Plans page) and writes only `review` (approved / changes with a note). The principal, vice principal and HODs (users.staffRole) review in the staff portal (`/me/lesson-plans`): rules (`planReviewer`) let them read plans whose `review.state` is submitted / approved / changes and change only `review` to approved / changes, never on their own plan; an HOD sees the plans of teachers in their department. `onLessonPlanReview` tells the admin, the principal / vice principal and the teacher's HODs (teacher-app accounts) when a plan is sent, and the teacher when it is reviewed. Plans saved before sessions existed are read with one session per milestone.

- **Class parent-teacher meetings** (`pm_meetings`, teacher-private): `{title, classId, category, format: 'In-Person Meeting'|'Online Meeting', venue, link (Google Meet, online only), date, time, mins, agenda: [{title, mins: 0}], status: draft|upcoming|completed, total}`. `onClassMeetingForParents` notifies the class's parents (`par_notifications`, type `ptm`): the invitation when it becomes `upcoming` ("Meeting invitation: …", date, time and venue or Meet link), an update when date / time / venue / link / format change, and a cancellation when a scheduled meeting is deleted. Drafts and completed meetings send nothing.

## 6. Live classes (Google Meet)

- Two ways to get the link, both validated (`https://meet.google.com/xxx-xxxx-xxx` or `meet.google.com/lookup/…`):
  1. **Create Google Meet** in the schedule form (built, **switched off** until the Google OAuth consent screen is set up;
     teacher app build flag `--dart-define=GOOGLE_MEET=true`): the teacher connects their own Google account (any Google account, separate
     from the app login) and the app calls the **Google Meet REST API** `spaces.create` with `accessType: OPEN`, so students and
     parents join without being admitted. Stored as `meetSpace: "spaces/…"` next to `link`.
  2. Paste a link the teacher made in Google Meet.
- **Google Calendar**: when "Add to my Google Calendar" is on (`calendarSync: true`), scheduling a Google Meet class inserts an
  event on the teacher's primary calendar (Calendar API `events.insert`, India time, 10-minute popup reminder, Meet link in
  location and description) and stores `calendarEventId` / `calendarLink`. Editing the class patches the event; cancelling it
  deletes the event. Drafts do not touch the calendar. A calendar failure never blocks saving the class.
- OAuth scopes requested (incremental, only when the teacher taps the button): `meetings.space.created`, `calendar.events`.
- Teacher can share the link to WhatsApp; parents/students tap Join.
- Join opens the link externally (`url_launcher`, `LaunchMode.externalApplication`); if it fails, show the link with a copy action.
- Join is enabled from 10 min before start until `start + mins`; status is derived from the clock.
- Tapping Join writes `live_classes/{id}/joins/{authUid}`. This records link opens, not proof of presence.
- **Notes**: the schedule form attaches worksheets / notes (PDF, Office, images, ≤ 15 MB each) uploaded to Storage
  `schools/{sid}/live-classes/{teacherUid}/…` (readable by the school's members) and listed on the session as
  `materials: [{name, size, url, path, contentType, bytes}]` (`material` = the first one, for older readers). The parent app
  shows them on the class card and opens the download URL.
- **Parent notifications** (`onLiveClassForParents`): scheduled with `notify` on (drafts excluded) → "Live class: …";
  date / time / link changed → "Live class rescheduled: …"; cancelled or deleted → "Live class cancelled: …".
- Admin web has a read-only **Live classes** list (filter by class, teacher, date).

## 7. Firestore rules by role

- `users/{uid}`: a user reads their own doc; only admin of the same school (or server) writes it.
- `schools/{sid}/**` is accessible only when `users/{request.auth.uid}.schoolId == sid`.
- admin: read/write everything in the school.
- teacher: read master collections; write shared records (§4) only when `teacherId == their staffId`; write teacher-private docs only when `teacherId == their staffId`; no access to `fee_*`, `adm_*`, `set_*`, `exm_cycles` writes, other teachers' private docs.
- parent (later): read only their children's docs.

## 8. Demo fixture

`website/tools/demo_fixture/` generates one JSON fixture (classes, staff additions, students, assignments, periods, substitutions, papers/candidates). The admin seed (`website/school-dash/src/server/seed`) and the teacher seed (`mobile app/teacher/lib/**/_seed.dart`) both consume it, so ids and names are identical in both apps.

- Rostered classes: 8-A (38), 8-B (36), 8-C (40), 9-A (38), 10-A (48), 10-B (42).
- Demo teacher login: **Mrs. Anita Sharma, `stf_025`, `anita.sharma@greenfield.edu`**, Mathematics & Science, class teacher of `cls_10B`, teaches 10-B, 10-A (Mathematics), 9-A (Science), 8-C (Physics). Her timetable is the existing teacher-app week.
- Other teachers in the timetable are existing admin staff (`stf_023`, `stf_008`, `stf_003`, `stf_010`, `stf_002`, `stf_006`), each given an email `firstname.lastname@greenfield.edu`.
- Existing admin students who currently sit in a rostered class are moved to another section so rosters are exactly the counts above.

## 9. Conventions fixed by the admin web (clarifications)

- `approvals` mirror of a staff leave: id `lv_{leaveId}`, `kind:"leave"`, `source:"staff_leaves"`, `sourceId:{leaveId}`, `status:"pending"`. Either app may create it; the admin web also backfills missing ones. Deciding the approval updates the leave (`Approved`/`Rejected`, `decidedBy`, `decidedAt`) and vice versa.
- Admin day-level attendance record: id `{date}_{classId}_0`, `period: 0`, `markedBy:"admin"`, `teacherId:""`. Admin views show, per class and date, the record with the newest `updatedAt` (ties: higher period).
- `ops_substitutions` ids: `sub_{date}_{classId}_{period}` when created by the admin web (fixture uses `sub_1..3`). A substitute teacher may change only `status` to `Accepted`/`Declined`.
- `exm_candidates.roll` stays the admin display string (`#8A-01`); the integer roll lives on `students.roll`.
- Sections are `A`-`D`: grade 8 has all of A-C rostered, so displaced grade-8 students go to section D.
- Every write through the admin web adds `updatedAt` (ISO) and `updatedBy` (auth uid).

## 10. Push notifications (FCM)

- **Device tokens.** After login the teacher app asks for notification permission, then stores this device's FCM token at
  `users/{authUid}/fcm_tokens/{token} = {token, app:"teacher", platform, updatedAt}` and refreshes it when FCM rotates it.
  Logout deletes the doc and the token. Only the owner can read/write their tokens; Cloud Functions use admin access.
- **Senders.** Cloud Functions in `website/functions` (codebase `notify`, region asia-south1) react to admin writes:

  | Trigger | Who is notified | Opens |
  |---|---|---|
  | `com_notices` becomes `Published` with a staff/all audience | every teacher of the school | `/circulars` |
  | `com_notices` `Published` with audience `Selected classes or people` | only its targets: parents of `targetStudentIds` / of children in `targetClassIds`, and `targetStaffIds` (the admin web resolves a class's class teacher and subject teachers into it when saving; `targets` keeps what was picked, `targetSummary` the label). Never `parentVisible`: parents get it in their notification feed only | `/circulars` (teachers), `/notifications` (parents) |
  | `ops_substitutions` gets (or changes) `substituteTeacherId` | the substitute | `/timetable` |
  | `staff_leaves.status` → `Approved` / `Rejected` | the teacher who applied | `/leave-management` |
  | `assignments` created | the assigned teacher | `/classes` |
  | `classes.classTeacherId` changes | the new class teacher | `/classes` |
  | `exm_papers.invigilatorId` set or changed (exam duty) | that teacher | `/exam-duties` |
  | `exm_papers.locked` → true (marks window closed) | teachers of that subject in the paper's classes | `/marks` |
  | `exm_papers.published` gains a class ("10-B") | teachers of that subject in that class | `/marks` |
  | `calendar_events` becomes `published` with `notifyApp` | every teacher of the school | `/notifications` |

- **Admin alerts** (no push; the admin web's notification bell, `schools/{sid}/notifications`, `source:"teacher"`):
  a new `staff_leaves` request (`category:"approvals"`, opens `/approvals`) and a new `live_classes` session
  (`category:"ops"`, opens `/live-classes`).
- Exam papers carry `invigilatorId` (picked from staff in the admin cycle form) and `locked`. A published class
  (`published` lists labels like "10-B") or a locked paper is read-only in the teacher app.

- **Every notification is also a row** in `schools/{sid}/hm_notifications` (`teacherId`, `type`, `category`, `tag`, `title`, `body`,
  `route`, `read:false`, `at`, `ord`), which the teacher app shows in its Notifications screen (local name `notifications`).
- Push payload: `notification {title, body}` + `data {route, type}`. The app opens `route` when the notification is tapped and shows a
  snack bar for messages that arrive while it is open. Tokens FCM reports as dead are deleted by the function.
- Teacher-private remote names must carry a private prefix (`hm_`, `tk_`, `lm_`…); the teacher app's `notifications` and `settings`
  are stored as `hm_notifications` and `hm_settings` (the school's own `notifications` collection belongs to the admin).
- **Teacher notification settings** (teacher app > Settings) are stored per teacher at `schools/{sid}/hm_settings/settings_{staffId}`
  and decide only the push (the in-app row is always written): `classUpdates` (circulars, substitutions, leave, classes, exams,
  calendar), `parentMessages` (messages), `dnd` + `dndFrom`/`dndTo` (India time, no push in quiet hours), `parentMute` (no parent
  messages on weekends). Urgent circulars always push. The Settings page also shows whether the phone allows notifications.
- Parent notifications (absence alerts, homework, messages) will use the same token layout with `app:"parent"`.

## 11. Rules confirmed in the admin ↔ teacher end-to-end check (2026-10-26)

- `exm_marks`: the teacher app writes only `theory`, `status`, `tag`, `note`, ids and `teacherId`. `internal`, `medical` and
  `verified` belong to the admin's exam cell and are never sent (writes merge, so they are never overwritten).
- A paper with `locked: true` is read-only for teachers: the teacher app shows it as "Locked" with no edit, and the Firestore
  rules reject `exm_marks` writes for it (`paperOpen`). Publishing a class's results (`published` gains "10-B") also makes
  that class read-only in the app.
- `ops_homework` created in the admin web (status "Published", no per-student data) shows in the teacher app as status
  "open" with a pending submission for every student of the class; the teacher app's writes then fill `submissions` and
  recompute `submitted`/`total`.
- The teacher Home card's "Present Today / Absent" comes from today's latest submitted `ops_attendance` record of the class
  ("Not marked" when there is none), not from the term average.

## 12. Staff check-in, leave policy, exam duties (admin screens for teacher data)

### 12.1 Staff check-in and regularization
- `staff_attendance/{date}_{staffId}`: `{staffId, teacherId, date, in: "HH:mm"|null, out: "HH:mm"|null, status: "Present"|"Late"|"Leave"|"Irregular", note, source: "app"|"admin"}`.
  The teacher app writes its own day (punch in / punch out; local `att_staff`, id = remote id). The admin web reads all and may
  correct a day (`source: "admin"`). Late = check-in after the school's start time (`set_leave_policy/policy.checkInBy`, default "08:15").
- `staff_regularizations/{id}`: `{staffId, teacherId, date, type, time, reason, note, status: "Pending"|"Approved"|"Rejected", at, decidedBy?, decidedAt?, decisionNote?}`.
  Teacher creates (local `att_regs`), can edit only while Pending; admin decides. Approving also fixes that day's
  `staff_attendance` (in/out from `type`/`time`, status Present, `source: "admin"`).
- Notifications: new request → admin bell (`category: "approvals"`, href `/staff?tab=checkins`); decision → teacher push
  (`type: "attendance"`, route `/attendance`).

### 12.2 Leave policy
- `set_leave_policy/policy`: `{types: [{id: "CL", name: "Casual (CL)", type: "Casual Leave", total: 12}, …], checkInBy: "08:15"}`. Admin edits it in
  Settings > Leave policy. The teacher app's quotas (`att_quota`, `lm_balance`) use it (built-in defaults only when the doc is missing);
  used = approved/completed `staff_leaves` days of that type. Teachers may read it.

### 12.3 Exam duty allocation
- `exm_duties/{id}`: `{paperId, cycleId, staffId, role: "Chief Invigilator"|"Invigilator"|"Reliever", hall, venue, date, start, end, grade, subject, code,
  classIds: [], candidates: int, status: "upcoming"|"completed", reportBy: "HH:mm", note?, createdAt}`.
  The admin allocates per paper in Exams > Exam duties (the paper's chief invigilator, `exm_papers.invigilatorId`, appears as its
  Chief row). Clash check: one staff member, overlapping time on the same date.
- Teacher app `ed_duties` = the teacher's `exm_duties` (plus papers where they are the paper's `invigilatorId` but have no duty row, as Chief);
  `partner` = the other duty holder of the same paper and hall. The teacher's own working state (swap request, checklist, submitted,
  per-candidate attendance / supplementary sheets / malpractice) is private: overlays `ed_duty_state` and `ed_cand_state` (teacherId).
- Teacher app `ed_candidates` for a duty = `exm_candidates` of the paper's classes, seated in roll order (desk D-01…).
- Notifications: a duty row created or moved to a teacher → push (`type: "exam"`, route `/exam-duties`).
- Rules: teachers read `exm_duties`, `staff_attendance` / `staff_regularizations` of their own staffId, `set_leave_policy`; write their own
  `staff_attendance` and Pending `staff_regularizations`; `ed_duty_state` / `ed_cand_state` are teacher-private (`ed_` prefix).

## 13. Parent app (guardian logins, per-child data, two-way flows)

Parents see **only their own children**. Class-wide records (`ops_attendance`, `ops_homework`, `exm_marks`) hold every
student of a class, so parents never read them directly: Cloud Functions copy each child's slice into `par_*` collections
that only that child's guardians can read. Everything a parent writes is either their own request (leave, message,
acknowledgement, consent) or nothing.

### 13.1 Accounts
- In Admissions or Student Details, a school admin calls `setParentAppAccess` with the student's ID and parent login email. It links a same-school parent in `guardianUids` and records the primary login in `emailGuardianUid`. Accounts assigned to a different school or role cannot be linked.
- `onStudentWritten` keeps each parent's `users/{uid}.studentIds / classIds / grns` in sync. Siblings share a parent account when the school uses the same login email.
- `setParentAppAccess` issues a password on first setup and replaces it only on an explicit school-admin request. The private `parent_credentials/{emailDigest}` stores its salted hash, account UID, school, credential version, and throttling state. The response shows the generated password once.
- `signInParent` checks the password and returns a Firebase custom token carrying the credential version. Firestore and Storage require the current version on managed accounts. Changing it invalidates the previous password and session; credentials from accounts awaiting migration are managed by the school once it issues a password for them.
- Classes carry `classTeacher` (name) next to `classTeacherId`; the function keeps it in sync so parents never read `staff`.

### 13.2 What a parent reads (all under `schools/{sid}`)
| Data | Source | Parent query |
|---|---|---|
| child profile | `students/{id}` | get by id (`id in studentIds`) |
| class, class teacher | `classes/{classId}` | get by id (`classId in classIds`) |
| school | `school/school` | get |
| timetable | `ops_periods` | `classId == X` (`X in classIds`) |
| live classes | `live_classes` | `classId == X`; join tap writes `live_classes/{id}/joins/{uid}` (§6) |
| attendance | `par_attendance/{studentId}_{YYYY-MM}` (function) | get by id / `studentId == X` |
| homework | `par_homework/{studentId}_{homeworkId}` (function) | `studentId == X` |
| results | `par_results/{studentId}_{paperId}` (function, only after the class is published) | `studentId == X` |
| fees | `fee_invoices`, `fee_payments` | `grn == G` (`G in grns`) |
| notices | `com_notices` with `parentVisible == true` (function sets it: Published and audience mentions parents/all/school) | `parentVisible == true` |
| calendar | `calendar_events` with `parentVisible == true` (function: published events) | `parentVisible == true` |
| leave requests | `student_leaves` | `studentId == X` |
| messages | `msg_threads`, `msg_messages` | `parentUids array-contains uid` |
| in-app notifications | `par_notifications` | `uid == auth.uid` |
| meeting requests | `ptm_requests` (§13.7a) | `studentId == X` |
| meeting slots / own bookings (old) | `ptm_slots` / `ptm_bookings` (§13.7) | `startMs >= now` / `studentId == X` |
| certificates | `certificates` (§13.7) | `studentId == X` |
| reported fee payments, school account | `fee_claims`, `school/school.bank` (§13.8) | `studentId == X` / get |

Student-profile invoice creation (admin/owner, existing school write authorization):
- `fee_invoices/{sf_SHA256(studentId, academicYear, normalizedBillingPeriod)}` has the existing invoice shape plus
  `academicYear`, `grossAmount`, `concessionAmount`, `concessionAllocations: [{concessionId,type,amount}]`,
  and `generationFingerprint`. Positive lines may carry `feeItemId`, `quantity`, `unitAmount`; concessions are
  negative lines, so the sum of all lines equals `amount`. Existing mobile invoice readers remain compatible.
- `fee_invoice_sequences/student_{academicYear}`: `{id,last,updatedAt,updatedBy}` allocates the separate
  `INV-ST-{academicYear}-{six-digit-sequence}` namespace. Legacy invoice numbering remains unchanged.
- `fee_student_billing/{studentId}_{academicYear}`: `{id,studentId,academicYear,quantities:{feeItemId:count},updatedAt,updatedBy}`
  serializes new profile-generated collections for a student/year and prevents rebilling exhausted quantities.
- `fee_concessions/{id}.invoiceApplications`: `[{invoiceId,academicYear,amount}]`. Allocation uses the approved
  amount minus all prior applications. Invoice, sequence, billed quantities and applications commit atomically.
  Identical retries return the original invoice. Changed previews/configuration, removed/inactive students,
  duplicate periods and quantities exceeding remaining collections are rejected. The existing general invoice and
  batch routes retain their behavior; they do not use this new collection ledger.
- Annual payable is a display calculation from current grade/stream fees, admission eligibility, transport policy,
  configured term dates, approved current-year concessions and that year's invoice payments. It does not create
  an invoice or alter recorded balances. Existing historical invoices and receipts remain readable/exportable.
- `/fees` uses that same calculation for the student dues directory, joining `students`, `adm_student_details`
  (admission-date fallback), `fee_structure`, `set_terms`, `school/school`, `student_transport_fees`,
  `set_config/fee_policy`, invoices, payments and concessions. These remain admin/owner school-scoped reads;
  no new collection or public sharing URL is introduced. Removed identities still disambiguate legacy GRNs.
  `/fees/students/{studentId}` reuses the profile's invoice-generation transaction and payment history. PDF sharing
  exports a local file, with the recipient chosen in the device's share menu; fallback download makes no database write.

Student fee collection and invoice status (2026-11-17):
- **Collect payment** calls `recordFeePayment` with `{requestId, invoiceId, amount, mode, date, reference}`. Receipt,
  invoice paid/balance/status, unique transaction reference and replay marker commit atomically. The UI retains an
  uncertain request across retries/reloads of the same tab and does not let edits silently submit it again.
- **Change status** calls `changeFeeInvoiceStatus` with `{requestId, invoiceId, status, reason, expectedRevision,
  expectedAmount, expectedPaid, expectedDue}`. Callable status is Automatic/Pending/Overdue; Partial/Paid use collection.
  MFA-verified school admin/owner authorization, school lock checks, reason length and the reviewed financial snapshot
  are rechecked in the transaction. Stale edits, settled-to-unpaid transitions and removed student mutations fail.
- `fee_invoices.statusOverride` is null or `{status:"Pending"|"Overdue", amount, paid, due}`; `statusRevision` defaults
  to 0 for old invoices. Overrides only apply while the reviewed amount, paid total and due date still match.
  Recording a payment clears it and increments the revision. Parent-readable invoices contain no private status reason.
- `fee_invoice_status_history/{requestId|pay_requestId}` is server-only written, school-admin/owner readable:
  `{invoiceId,invoiceNo,from,to,mode:"Manual"|"Automatic"|"Payment",reason,at,by,byUid,_o}`. The reason/editor stay here.
  `fee_invoice_status_requests/{requestId}` stores fingerprint/result for idempotent status retries. Client writes to
  both collections and updates to invoice status/override/revision/paid/balance are denied. Retain audit and replay
  records with financial history; existing school backup/retention policies apply. No new indexes are required.

Projection shapes (written only by functions):
- `par_attendance/{studentId}_{YYYY-MM}`: `{studentId, classId, month, days: {"YYYY-MM-DD": "P"|"A"|"L"|"E"}, updatedAt}`. A day's
  status is the student's mark in that class's newest record of the day (§9: newest `updatedAt`, ties higher period); no mark = `P`.
- `par_homework/{studentId}_{homeworkId}`: `{studentId, homeworkId, classId, title, subject, description, teacher, teacherId, assigned,
  due, maxMarks, status, attachments?, submission: {status, marks?, feedback?, gradedAt?}, updatedAt}`; removed when the homework is.
- `par_hw_submissions/{studentId}_{homeworkId}` (parent app hand-in): `{studentId, homeworkId, uid, files[{name, url, path, type, size}], note, submittedAt, updatedAt}`.
  Written by the child's guardian while the homework is open and not graded (1–10 images/PDFs uploaded first to Storage
  `schools/{sid}/homework/{homeworkId}/{studentId}/{millis}_{name}`, 15 MB each). `onHomeworkHandin` checks it and copies it to
  `ops_homework.handins.{studentId}` = `{files, note, submittedAt, uid, late}` (server-only; the teacher app reads it and never writes
  `handins`), notifies the teacher, and `par_homework.submission` then carries `files, note, submittedAt, late` with the grade.
  Deleting the doc withdraws the hand-in. Teacher attachments on a homework (`attachments[]`) live in `homework-materials/{uid}/`.
- `par_results/{studentId}_{paperId}`: `{studentId, paperId, cycleId, exam (cycle title), subject, code, date, theory, internal,
  theoryMax, internalMax, obtained, max, medical, updatedAt}`; written when `exm_papers.published` gains the child's class label and
  updated if marks change after that.

### 13.3 What a parent writes
- `student_leaves/{id}`: create with `{studentId (in studentIds), classId (the child's class), from, to, reason, status:"Pending",
  parentUid: auth.uid, name}` plus the teacher app's display fields `roll, days, daysLabel ("2 Days"), dateText ("Oct 28 – Oct 29"),
  type ("Personal Leave"|"Medical Leave"), cat ("leave"|"medical"), by ("Mr. X (Father)"), appliedOn`; edit or withdraw (delete) only while Pending. The class teacher decides (teacher app, §4) →
  `status` Approved/Rejected + `decisionNote`.
  - Slip / supporting document (optional): the parent app uploads a photo or PDF (≤ 10 MB) to Storage
    `schools/{sid}/leave-slips/{classId}/{studentId}/{millis}_{name}` (guardians write; the guardians, the class teacher and the
    admin read) and stores `attachment: {name, url (download URL), path, type ("image/jpeg|png|heic|heif|webp"|"application/pdf"), size}`
    plus `attachmentName` (older readers). Rules (`leaveSlipOk`) check the map keys, the path (own child and class), type and size.
    Older requests carry only `attachmentName` (no file).
  - Approved → excused attendance (function `onStudentLeaveExcusal`, functions/leaveExcuse.js): when any request (medical or not)
    becomes Approved, the student's `A` marks in the class's `ops_attendance` registers on its dates (from..to, ≤ 93 days) become `E`;
    `onAttendanceForParents` then refreshes `par_attendance`. Back to Pending / Rejected, or deleted → exactly those marks return to
    `A` (unless changed since). Changed dates / class move the excusal. The server-only record `leave_excusals/{leaveId}` =
    `{leaveId, studentId, classId, from, to, state: "applied"|"reverted", changes: [{id, date, period, studentId, prev}], updatedAt}`
    (no client writes; admin reads); the request gets `excusedMarks` (count) and `excusedAt` (parents may not write either).
- Messages: `msg_threads/thr_{studentId}_{staffId}` = `{studentId, classId, studentName, parentUids, guardian, teacherId, teacher,
  role, lastMessage, lastAt, lastFrom:"parent"|"teacher", unreadParent, unreadTeacher}` and `msg_messages/{id}` = `{threadId,
  studentId, teacherId, parentUids, from:"parent"|"teacher", uid, name, text, at}`. Either side creates the thread and adds
  messages; only the function updates `last*` and the unread counters (on message create). Reading resets your own counter.
  The teacher app shows them in Messages (local `ms_messages`), the parent app in Messages.
- `com_notices/{id}/acks/{uid}` = `{at, studentIds}`; `onNoticeAck` records it as a receipt (below).
- **Read receipts** `com_notices/{id}/receipts/{uid}` = `{uid, role, name, readAt, ackAt?}` — written only by functions (`functions/noticeReceipts.js`), one per person, so `read` / `acked` on the notice go up once per person. Teachers: opening / acknowledging in the app writes their `att_circulars/{noticeId}` overlay (`read` / `ack`, `updatedBy` = auth uid) and `onCircularStateForReceipts` records it. Parents: opening the notice marks their `par_notifications` row read (the row carries `noticeId`; `onParentNoticeRead`), and acknowledging writes `acks/{uid}`. Acknowledging counts as read when nothing was read before. The admin web lists readers from `receipts` and "not read yet" from `push_deliveries` (`source == "notice:{id}"`, with `name` and `role`).
- `consents/{uid}` = `{uid, studentIds, version, acceptedAt, items: {dataProcessing, photos, notifications}}`, written at
  first sign-in; the admin web shows each student's consent state.
- `par_notifications/{id}`: parent may only set `read`.
- `users/{uid}/fcm_tokens/{token}` with `app:"parent"` (§10 layout).

### 13.3a Chat attachments, meetings and presence (2026-11-23)
- A `msg_messages` row may carry `attachment: {kind: image|file|audio, name, bytes, url, path, contentType, durationMs?}`
  (a photo, document or voice note uploaded by the sender) and/or `meeting: {id, date, time, link, note, status}` (a card
  for a chat meeting). `text` may be empty for such rows. Files live in Storage at `schools/{sid}/chat/{threadId}/{id}`
  (read/create: the thread's teacher and guardians, 15 MB, images / audio / PDF / Office / text) or, for files picked while
  composing a new message, `schools/{sid}/chat/outbox/{id}` (any member of the school may read).
- `msg_meetings/{id}` = `{threadId, studentId, studentName, parentUids, teacherId, teacher, guardian, date (yyyy-MM-dd),
  time (HH:mm, India time), startsAt (UTC ISO), link (https://meet.google.com/…), note, status: scheduled|cancelled,
  createdAt, createdBy, reminders}`. The teacher creates, reschedules and cancels (never deletes); `reminders` belongs to the
  function `sendChatMeetingReminders` (every 5 min): it pushes both sides on the morning of the meeting (07:00 IST), one hour
  before and ten minutes before (`type: "meeting"`, teacher route `/messages/{threadId}`, parent route
  `/messages/thread/{threadId}`); a changed date/time resets the flags. Parents read their own threads' meetings.
- `msg_presence/{uid}` = `{uid, threadId, at}`: which conversation a login is reading right now (both apps write their
  own doc on open / leave / background). `onMessageCreated` skips the push (and the in-app row for parents) for a
  recipient whose presence names that thread within the last 90 seconds. The push body shows "📷 Photo", "🎤 Voice note",
  "📎 name" or "📅 Meeting …" for non-text messages.

### 13.4 Parent notifications (push + `par_notifications` row: `{uid, studentId, type, title, body, route, read, at}`)
| Trigger | Message | Route |
|---|---|---|
| child marked A/L in a submitted `ops_attendance` (once per child per day) | "{name} was marked absent today" | `/academics?section=attendance` |
| homework created for the class / submission graded | "New homework: {title}" / "{title} reviewed" | `/academics/homework/{homeworkId}` |
| class published in `exm_papers.published` | "{exam} results: {subject}" | `/academics` |
| notice becomes parent-visible | notice title | `/notifications` |
| `student_leaves` decided | "Leave approved/rejected" | `/more/leave` |
| teacher message | teacher name + text | `/messages/thread/{threadId}` |
| live class scheduled for the class (`notify` on) / rescheduled / cancelled | title + time | `/more/live` |
| `fee_invoices` created / `fee_payments` created | invoice due / receipt | `/fees` |
| admin Remind (`fee_reminders` created) | "Fee reminder" | `/fees` |
| daily 09:00 IST (`feeDueReminders`): unpaid invoice due in 3 days / today / 1 and 7 days late | "Fee due in 3 days" / "Fee due today" / "Fee overdue" | `/fees` |
Teachers get a push for a new parent message (setting `parentMessages`, §10) and for a new leave request of their class.

### 13.5 Audit
Functions append to `set_audit` (`{at, actor, action, detail, kind}`) when a parent login is linked/unlinked, a consent is
recorded or withdrawn, and a student record is created/deleted, so children's data changes are traceable in Settings > Audit.

### 13.7 Parent-teacher meetings and certificates (2026-10-27)

Certificate Management v2 (student and staff formats, frozen PDF/snapshots, server numbering, template versions, revocation and private history) is specified in [CERTIFICATES.md](CERTIFICATES.md). Existing certificate fields below remain supported for legacy records. New student request types also include `study`, `dob` and `conduct`; staff certificate records use `recipientKind:"staff"`, `staffId`, and an empty `studentId`, so they never enter a parent's child query.
**Meetings.** The school office publishes bookable time slots per teacher in the admin web (Students > Meetings); parents
book one from the parent app (More > Parent-Teacher Meeting).
- `ptm_slots/{id}` (admin writes; id `pts_{staffId}_{YYYYMMDDHHmm}`): `{teacherId, teacher, start (ISO, UTC), startMs, mins,
  modes: ["In-Person"|"Virtual"], room, link?, booked}`. `booked` is kept by the function from the slot's booking. Every parent
  login of the school may read slots (no student data on them); the app asks for `startMs >= now` and keeps its child's teachers.
- `ptm_bookings/{slotId}` (the slot id is the doc id, so a slot holds one booking): `{slotId, teacherId, teacher, studentId,
  classId, studentName, parentUid, parentName, mode, agenda, start, startMs, mins, room, link, status, bookedAt}` with
  `status` "Scheduled" | "Cancelled" | "Attended" | "Missed"; later `cancelledBy` ("parent"|"teacher"|"school"), `cancelReason`,
  `cancelledAt`, `minutes` (notes shared with the parent), `joinedAt`.
  - Parent create (or re-book a slot whose booking is "Cancelled"): own child, own uid, the child's class, a future slot,
    `teacherId / start / startMs / mins / room / link` equal to the slot's, `mode` in `slot.modes`, `status:"Scheduled"`.
  - Parent update: cancel (`status` "Cancelled", `cancelledBy:"parent"`, `cancelledAt`) while Scheduled, or `joinedAt`.
    Reschedule = cancel the old booking and book the new slot in one batch.
  - Admin: everything (mark Attended / Missed, add `minutes`, set the Meet `link`, cancel with `cancelledBy:"school"`).
  - Teacher (staff portal /me/meetings): publish own slots (`teacherSlotOk`: id `pts_{own staffId}_{stamp}`, the slot shape above
    plus `id, updatedAt, updatedBy, _o`, `booked: false`, future `startMs`, 5–120 `mins`, modes ⊆ In-Person/Virtual); withdraw an own
    slot unless its booking is Scheduled; cancel a Scheduled booking on an own slot: only `status:"Cancelled"`, `cancelledBy:"teacher"`,
    `cancelReason` (1–500 chars), `cancelledAt`, `updatedAt`, `updatedBy`. A cancellation frees the slot (bookable again).
  - Function `onPtmBookingWritten`: sets `ptm_slots.booked`; pushes the teacher on a new booking or a parent cancellation
    (route `/notifications`), the child's guardians on a teacher cancellation ("Meeting cancelled by {teacher}", time, reason,
    "Book another time in the app"), a school cancellation and when minutes are shared (route `/more/ptm`).
    `onPtmSlotDeleted` cancels a Scheduled booking of a withdrawn slot (`cancelReason` "The slot was withdrawn").
- **Certificates.** `certificates/{id}`: `{studentId, classId, studentName, grn, type ("bonafide"|"character"|"transfer"|
  "feeReceipt"|"other"), title, category ("bonafide"|"academic"|"sports"), purpose, status ("Requested"|"Issued"|"Rejected"),
  requestedBy, requestedAt, parentUid?}`; on issue `refNo` (`CERT/{year}/{0001}`), `issuedOn` (YYYY-MM-DD), `validTill?`,
  `issuer`, `note?`, and when the office uploads the signed copy `fileUrl` (download URL), `filePath`
  (`schools/{sid}/certificates/{id}/{file}` in Cloud Storage, `storage.rules`: admins write PDF/PNG/JPG up to 10 MB, the
  student's guardians may read once Issued), `fileName`; on rejection `rejectReason`.
  - Parent create: own child and class, own uid, `status:"Requested"`, no issue fields. Parent update: only `downloadedAt` of an
    Issued one. Parent delete: withdraw while Requested. Parents read `studentId == X`.
  - Admin issues (from a request or directly), rejects, and prints the certificate from the admin web (Students > Certificates).
  - Function `onCertificateWritten`: pushes the child's guardians when a certificate is issued or a request rejected
    (route `/more/certificates`).

### 13.7a Meeting requests: parent asks, teacher schedules (2026-12-02)
Replaces slot booking (13.7 `ptm_slots` / `ptm_bookings`, kept only for old records). The parent sends a request to one of
the child's teachers; the teacher sets the date and time, and a room (in person) or a Google Meet link (online), from the
teacher app (Meetings) or the staff portal (/me/meetings). The teacher pastes the Meet link (no Google API).
- `ptm_requests/{id}`, id `ptr_{parentUid}_{epochMs}`.
  - Parent create: `{id, studentId, classId, studentName, teacherId, teacher, parentUid, parentName, mode, agenda, preferred?,
    status:"Requested", requestedAt, updatedAt, updatedBy}` and nothing else. Own child, the child's class, own uid,
    `mode` "In-Person" | "Virtual" (what the parent prefers; the teacher may change it), `agenda` 1–1000 chars,
    `preferred` (free text, e.g. "Weekday after 3 pm") 0–200 chars.
  - Teacher (`teacherId` == own staffId) reads own requests and may:
    - **schedule / reschedule** (Requested or Scheduled → `status:"Scheduled"`), changing only `status, mode, start, startMs,
      mins, room, link, note, scheduledAt, updatedAt, updatedBy`: `start` ISO (UTC) string, `startMs` int in the future,
      `mins` 5–120; Virtual needs `link` starting `https://meet.google.com/` (≤ 500 chars); In-Person needs `room`
      (the place, 1–120 chars); `note` 0–500 chars (shown to the parent).
    - **decline** (Requested → `"Declined"`): only `status, declineReason (1–500), declinedAt, updatedAt, updatedBy`.
    - **cancel** (Scheduled → `"Cancelled"`): only `status, cancelledBy:"teacher", cancelReason (1–500), cancelledAt, updatedAt, updatedBy`.
    - **complete** (Scheduled → `"Completed"`): only `status, minutes? (0–2000, notes shared with the parent), completedAt, updatedAt, updatedBy`.
  - Teacher **create** (Meetings > +, no request first): id `ptr_{staffId}_{epochMs}`, a student of a class the teacher
    teaches (`teachesClass`), `{id, studentId, classId, studentName, teacherId, teacher, parentUid:"", parentName:"", mode,
    agenda (1–1000), status:"Scheduled", start, startMs, mins, room, link, note, requestedBy:"teacher", requestedAt,
    scheduledAt, updatedAt, updatedBy}` with the same time / place checks as scheduling. Guardians are notified like a
    scheduled request ("Meeting scheduled with {teacher}").
  - Parent (guardian of `studentId`) reads `studentId == X` and may **cancel** (Requested or Scheduled → `"Cancelled"`: only
    `status, cancelledBy:"parent", cancelledAt, updatedAt, updatedBy`) or record **joinedAt** (only `joinedAt, updatedAt, updatedBy`).
  - Admin: everything. No deletes by parents or teachers.
  - Statuses: "Requested" | "Scheduled" | "Declined" | "Cancelled" | "Completed". Clients show a Scheduled meeting whose
    `startMs + mins` has passed as past.
- Function `onPtmRequestWritten` (functions/ptmRequests.js helpers):
  - new request → teacher: "Meeting request: {student} ({class})", body mode · preferred · agenda (route `/meetings`);
  - Requested → Scheduled → guardians: "Meeting scheduled with {teacher}", body "{IST time} · In person · {room}" or
    "{IST time} · Google Meet" (route `/more/ptm`);
  - Scheduled with a new time / mode / room / link → guardians "Meeting rescheduled" (same body);
  - Declined → guardians "Meeting request declined" ({teacher} · reason); Cancelled by the teacher → guardians
    "Meeting cancelled by {teacher}" (time · reason); Cancelled by the parent → teacher "Meeting cancelled: {student}";
  - Completed with `minutes` → guardians "Meeting notes from {teacher}".

### 13.8 Fee payments to the school account (2026-10-27)
There is no payment gateway. Parents pay into the school's bank account (UPI / NEFT / IMPS / RTGS / cheque / cash deposit)
and report it in the parent app; the office checks it against the bank statement in the admin web (Fees > Payment
verification) and only then records the payment.
- `school/school.bank` (admin writes, parents read): `{accountName, accountNo, ifsc, bank, branch, upiId, note}`. The parent
  app's Pay Now shows it; without it Pay Now says to pay at the office.
- `fee_claims/{id}` (parent creates): `{studentId, grn (the child's), studentName, classId, invoiceId, invoiceNo, amount, mode
  ("UPI"|"NEFT / IMPS / RTGS"|"Cheque"|"Cash deposit at bank"), reference (UTR / cheque / slip no., upper case), paidOn
  (YYYY-MM-DD), note, status:"Pending", parentUid, parentName, submittedAt}`. Parents read `studentId == X` and may withdraw
  (delete) their own while Pending; they never write the verification fields.
- Admin **Verify**: creates the `fee_payments` receipt exactly like the fee counter (`mode` "{mode} · {reference}", `by` the
  admin), updates the invoice's `paid` / `balance` / `status`, and sets the claim `{status:"Verified", receiptNo, paymentId,
  verifiedBy, verifiedAt}` (amount may be corrected to what reached the bank). **Reject**: `{status:"Rejected", rejectReason}`.
  The admin web warns when the reference was already used by another claim or payment.
- Pushes: the receipt push of `onFeePaymentCreated` (§13.4) covers a verified claim; `onFeeClaimWritten` tells the guardians
  when a claim is rejected (route `/fees`).

### 13.6 Implementation notes (functions/parent.js, firestore.rules)
Where the backend had to pick a detail the sections above leave open:
- **Attendance**: records with `submitted: false` (drafts) and `deleted: true` are ignored by the day rule. The absence alert is sent
  only when the record's `date` is today (India time), so back-filled days update `par_attendance` without a "today" push.
  Dedupe id `att_{date}_{studentId}_{uid}`; `E` (excused) updates the projection but sends no alert.
- **Homework**: a homework with `deleted: true` or a draft `status` has no `par_homework` copies; publishing it later counts as "new".
- **Results**: `par_results` also carries `classId`. A reasoned administrator reopening withdraws the paper's subject publications
  before corrections. Removed publication labels/exact class IDs delete those classes' `par_results` until they are published again;
  marks are matched by `exm_marks.studentId`, else `candId` = `cand_{studentId}`. Students without a mark get no row.
- **Notices**: parent-visible = `status == "Published"` and `audience` matches `parent|guardian|all school|whole school|everyone`
  ("Staff & Teachers" and "Transport Routes" are not); the flag is always written, `true` or `false`, and only when it changes. The push goes to all parent logins of the school, narrowed by the notice's
  `grades` labels ("Grade 8-A", "Grade 9") when present. Calendar: `status == "published"`. No calendar push.
- **Messages**: a new thread must have `lastMessage == ""` and both unread counters 0 (`lastAt` / `lastFrom` may be set for
  sorting). The function marks each counted message `counted: true` (clients cannot set it), so retries never double-count.
  Parents query messages with `parentUids array-contains uid` **and** `threadId == X` (a `threadId`-only query is denied);
  composite indexes for both thread and message queries are in `firestore.indexes.json`.
- **Leave decisions**: the teacher may change only `status` (Pending/Approved/Rejected), `decisionNote`, `decidedBy`, `decidedAt`,
  `updatedAt`, `updatedBy` of a `student_leaves` doc.
- **Class teacher name**: kept by a separate trigger `onClassTeacherNameSync` (a deployed `onDocumentUpdated` function such as
  `onClassTeacherChanged` cannot change its event type), plus `onStaffRenamed` for staff renames.
- **Audit**: `set_audit` rows written by functions carry `kind: "parent"`, `source: "functions"`; `actor` is the user named by the
  student's `updatedBy` (else "System"), or the parent for consents. A consent doc with `withdrawn: true` (or deleted) logs "Consent withdrawn".
- **Accounts**: `onStudentWritten` updates only `users` docs with `role == "parent"` in the same school; it never creates them.

### 13.10 Online tests (2026-11-30, functions/onlineTests.js)
- `ts_tests/{testId}` stays teacher-private (it holds the answer key `questions[].correct`). New fields: `classId` (`cls_10B`, written by the teacher app and portal; older tests fall back to the `cls` label) and `startedAt` (ISO, set by "Start"; the server stamps it if a live test lacks it). `results` `{submitted, avg (% of marks), high, low (marks)}` is now computed from the real answer sheets (by the client on "End", kept current by the server while marking).
- `par_tests/{studentId}_{testId}` (server-written, parent-read): every test with status upcoming / live / completed is copied for each active student of the class, WITHOUT `correct`: `{testId, studentId, classId, title, subject, type, code, status, date, time, duration, cutoff, grace, nq, totalMarks, questions[{id, section, type, prompt, marks, options}], questionIds, startedAt, opensAtMs, endsAtMs (opensAt + duration), closesAtMs (endsAt + 1 min, + 5 min with grace), resultsPublished, submission?{submittedAt}, result?{score, total, percent, pending, marks{qid}}, updatedAt}`. `result` appears only once the test is completed. Drafts / deleted tests remove the copies; deleting a test also removes its results and answer sheets.
- `par_test_submissions/{studentId}_{testId}` (parent-written, create only): `{studentId, testId, uid, answers{questionId: optionIndex | text}, startedAt, submittedAt}`. Rules (`parentTestOk`): own child, doc id matches, `uid` = the signed-in parent, the copy is `live` and `request.time < closesAtMs`, answer keys only from `questionIds`; no update or delete (one submission).
- `ts_test_results/{testId}_{studentId}` (server-written, `teacherId` = the test's teacher, so the teacher reads it like any `ts_` collection): `{testId, studentId, classId, name, roll, answers, manual{qid: marks}, marks{qid}, score, total, pending, percent, startedAt, submittedAt, gradedAt}`. Multiple choice and true / false are marked against the key; short answers stay `pending` until the teacher writes `manual.{qid}` (the server recomputes and clamps).
- Parent pushes (`type: "test"`, route `/more/tests/{testId}`, when `notify` is set): published (`tsn_`), live (`tsl_`), result on End (`tsr_`), and a child's marking finished after the results were out (`tsm_`).

### 13.12 Behaviour logs and document requests shared with parents (2026-11-30, functions/classShare.js)
- `cl_behaviour/{logId}` stays teacher-private. `notify: true` ("Notify parent" in the teacher app and portal) shares it: the server copies it to `par_behaviour/{logId}` (server-written, parent-read by `studentId`): `{logId, studentId, classId, teacherId, teacher, kind (praise | flag | note), badge, context, note, merits (praise only), nominated, at, evidence?{name, url, path, type}, updatedAt}`, and pushes the guardians once per log (`type: "behaviour"`, id `bhv_{logId}_{uid}`, route `/home/behaviour`), then stamps the log with `deliveredTo` / `deliveredAt`. `notify: false`, `deleted` or deleting the log removes the copy. Only logs of an active student of a class the teacher teaches (class teacher or `teaching_access`) are shared.
- Behaviour evidence: Storage `schools/{sid}/behaviour/{staffId}/{logId}/{ms}_{name}` (PNG / JPG / PDF, 10 MB): written by that teacher, read by the school's teachers / staff / admin, and by the student's guardians only while `par_behaviour/{logId}` exists (same teacher). Only evidence at that path reaches the parents' copy (older `class-resources/{uid}/bhv_*` uploads stay teacher-side).
- `cl_doc_requests/{requestId}` stays teacher-private; new fields `submission{files[{name, url, path, type, size}], note, submittedAt, uid}` and `submittedAt` (server-written), `reuploadNote`, `askedAgainAt`, `receivedAt`; `status` pending | submitted | reupload | received. Every request is copied to `par_doc_requests/{requestId}` (server-written, parent-read by `studentId`): `{requestId, studentId, classId, teacherId, teacher, doc, due, priority, note, status, reuploadNote, submission?{files, note, submittedAt}, receivedAt, createdAt, updatedAt}`. Pushes (`type: "documents"`, route `/more/documents`): new request (`doc_requested_*`, unless `notify: false`), asked again (`doc_reupload_{id}_{askedAgainAt ms}_*`), received (`doc_received_*`). Cancelling (deleting) a request removes the copy and `par_doc_submissions/{requestId}`.
- Upload: the guardian puts photos / PDFs in Storage `schools/{sid}/doc-requests/{requestId}/{ms}_{name}` (15 MB; read by the guardians, the requesting teacher, the class teacher and the office; no uploads once received), then writes `par_doc_submissions/{requestId}` `{studentId, requestId, uid, files (1-5), note (≤ 300), submittedAt, updatedAt}` (rules `parentDocUploadOk`: own child, id = request id, the copy exists for that child and is not received; create / update only). `onDocSubmission` keeps files of that folder only, copies them to the request (`status: "submitted"`) and notifies the teacher (route `/students/{studentId}/documents`).

### 13.13 Admission documents for parents (2026-12-02)
The office uploads a student's documents on the dashboard (`adm_documents/{studentId}.uploads`, Storage
`schools/{sid}/admission-documents/{studentId}/{type}/{uuid}`). `onAdmissionDocsForParents` copies the visible part to
`par_documents/{studentId}` `{studentId, docs: [{type, label, name, path, uploadedAt, status: "verified"|"pending"}], updatedAt}`:
every upload except the **caste certificate** (never shown to parents) and rejected files; the copy is deleted when nothing is
visible. Parents read `par_documents/{own child}` by id and may `get` those Storage files (storage.rules: guardian of the
student, any type but `caste`). The parent app's Student Profile > Details > Documents lists them and opens a file through its
download URL.

## 14. Transport: buses, drivers, bus staff, student bus attendance (2026-10-31)

Two crew roles: the **driver** (Driver app, `mobile app/driver`) and the **attendant** (the bus helper who rides with the driver;
since 2026-12-02 in the Edvio Staff app, `mobile app/staff`, §17; the Driver app refuses attendant logins). Both apps write the
same transport records below. The admin web manages both, allots them to buses, puts students on buses and reads every
transport record. Everything is under `schools/{sid}`; ids and stamps follow §2.

### 14.1 Accounts and crew
- `tr_crew/{id}` (id `crw_001`…): `{name, role: "driver"|"attendant", empId ("TR-1001"), phone, email, authUid?, status:
  "Active"|"On leave"|"Inactive", busId?: string, bus?: string (display "Bus 14", kept by the admin web), licenseNo?,
  licenseExpiry? (YYYY-MM-DD), joined?, address?, emergencyName?, emergencyPhone?, photoUrl?, leaveFrom?, leaveTo?, leaveReason?}, coverFor?, coverUntil?}` (`coverFor`/`coverUntil`: only while covering another bus, written by functions, §14.12).
- Admin web > Transport > Drivers / Bus staff adds a crew member with a required unique email → the admin web creates the
  Auth login exactly like a staff login (§1: secondary app, random password, password-reset invite), writes
  `users/{uid} = {schoolId, role: "driver"|"attendant", crewId, email, name, createdAt}` and stores `authUid` on the crew doc.
  Crew sign in to the driver app with that email and the password set from the invite (no mobile OTP).
- A crew member belongs to at most one bus (`tr_crew.busId`); a bus has one `driverId` and one `attendantId`. The admin web
  keeps both sides in sync in one batch (allotting a crew member to a bus clears them from their previous bus).
- Rules helpers: `isCrew(sid)` = users doc of that school with `role in ['driver','attendant']` and a non-empty `crewId`;
  `myCrewId()`; `myBusId(sid)` = `tr_crew/{myCrewId}.busId` (read from Firestore, never from the client).

### 14.2 Buses and stops
- `tr_buses/{id}` (id `bus_01`…): `{number ("14"), regNo ("DL-01-AB-4092"), capacity (int), model? ("42-seater AC"),
  routeName ("Route 4B"), driverId?, driver? (name), attendantId?, attendant? (name), stops: [{id: "stp_01", name,
  pickupTime: "06:45", dropTime: "15:40", landmark?, timingPending?}] (in route order; the school is not a stop), pickupStart "06:45",
  dropStart "15:30", status: "Active"|"Maintenance"|"Inactive", studentCount (int, kept by the admin web), note?,
  monthlyFee? (deprecated legacy bus-wide amount; retained but ignored by current fee settings)}`.
- `student_transport_fees/{studentId}` stores `{studentId, busId, amount: number|null, busAssignmentRevision,
  revision, updatedAt, updatedBy}`. This school-scoped collection is admin/owner-only under the existing generic
  rules; it is not embedded in the student document read by crew or parents. Amounts are INR per configured collection, from 0 to
  10,000,000 with at most two decimals; 0 is free and null/missing is not configured. Each student has their own
  agreed amount, editable during bus assignment or in Student details > Transport and displayed read-only
  in Bus details > Students. Legacy `monthlyAmount` values remain readable; new saves write `amount` instead. Bus-wide legacy rates are not copied or used as defaults.
  The fee transaction re-reads the student, bus and current fee, checks assignment/fee revisions, and writes only
  the fee setting for amount-only edits; assignment, new stop, occupancy and an entered amount share one
  transaction when edited together. School-wide `set_config/fee_policy.transportFrequency` stores the chosen
  collection cycle (empty, Monthly, Quarterly, Half-yearly, Term-wise, Annual or One-time), configured only in
  Settings > Payments. Totals use integer paise and exclude deleted or reassigned students. Existing invoices,
  payments and grade fee plans are unchanged; configuring fees does not generate a bill.
- Add Bus records the route as `endPoint` and initializes `routeName` with that value for existing consumers. Stops and their
  order can be configured later in Edit bus. `capacity` is the number of seats available to students, and `totalSeats`
  is total vehicle seating. Vehicle identity, safety equipment, compliance dates and maintenance are edited through
  Transport > Buses > bus > Edit vehicle details.
- The bus expiry reminder recipient is stored as the designated school administrator's UID in
  `tr_settings/expiry_notifications.recipientUid`. The `transportExpiryReminders` function runs daily at 09:00 India
  time. It writes an in-app notification for each registration, fitness, insurance, permit, PUC or road tax date within
  30 days. A receipt in `tr_expiry_receipts` prevents repeat delivery for the same bus, document and expiry date.
- `students` gain `busId?`, `bus?` (display "Bus 14"), `busStopId?`, `busStop?` (stop name), `busAssignmentRevision?`. The admin web assigns students to a
  bus and stop in Transport > Buses > bus > Students (and clears them on removal). `tr_buses.studentCount` = students with
  that `busId`. Changing/removing the bus increments the student assignment revision; its fee is replaced with the entered
  amount or deleted when no amount is supplied, in the same transaction. A stop-only change preserves the fee.
- Student details can select an existing stop or add a name while assigning a bus. School-scoped suggestions
  prioritize the selected bus and deduplicate names ignoring case and repeated whitespace. Stop creation,
  the student's `busStopId`/`busStop`, and bus occupancy updates share one transaction, which re-reads the
  route and reuses a matching stop. Other buses' stop names can be reused without copying their IDs or times.
  New stops append to `tr_buses.stops` with empty legacy time strings and no `timingPending` flag.
  Admin stop configuration only requires unique names; array position determines route order. Pickup/drop
  timing inputs, readouts and pending-time warnings are omitted. Editing preserves legacy time strings
  for compatibility and removes the obsolete pending flag.
- Crew read `tr_buses/{myBusId}`, and `students` where `busId == myBusId` (the roster: name, class, roll, stop, guardian,
  phone, photo). They never read other buses' students.

### 14.3 Trips (one per bus, per day, per direction)
- `tr_trips/{date}_{busId}_{kind}` with `kind` `"pickup"` (morning, home → school) or `"drop"` (afternoon, school → home):
  `{busId, bus, routeName, date, kind, status: "scheduled"|"active"|"completed", driverId, driver, attendantId, attendant,
  total (students on the bus that day), boarded, dropped, absent (counts, recomputed on every mark), startedAt?, startedBy?
  (crewId), endedAt?, endedBy?, checklist?: {brakes, lights, tyres, fuel, firstAid, cleanliness: bool}, checklistAt?,
  odometerStart?, odometerEnd?, note?, currentStopId?}`.
- The driver app creates the day's two trip docs the first time a crew member of that bus opens the app that day
  (`status: "scheduled"`); the admin web shows them in Transport > Trips. Starting a pickup trip requires every checklist
  item true. Either crew member may start or end a trip. Ending a pickup trip marks every `boarded` student `dropped`
  (arrived at school); ending a drop trip leaves unmarked boarded students as `boarded` for the office to follow up.
- Crew write `tr_trips` only for `busId == myBusId()` and never change `busId`, `date`, `kind`.

### 14.4 Student bus attendance
- `tr_attendance/{date}_{busId}_{kind}` (same id as the trip): `{tripId, busId, bus, date, kind, total, marks:
  {studentId: {status: "boarded"|"absent"|"dropped", at (ISO), by (crewId), byName, stopId?}}, boarded, dropped, absent
  (counts), updatedAt, updatedBy}`. Students without a key are not marked yet.
- The attendant (or the driver) marks each student from the trip's student list: **Boarded** / **Absent** at the stop, **Dropped**
  when the child leaves the bus. One tap writes `marks.{studentId}` with a merge, so both crew members may mark at once.
  Undo sets the key back to the previous status (or deletes it).
- The student list shows the guardian name and phone; **Call** opens the dialer (`tel:`) with the parent's number.
- Admin web > Transport > Attendance shows per date and bus the trip, the marks (with time and who marked) and the counts;
  per student the history across days. Admin may correct a mark (`by: "admin"`).
- Function `onTransportAttendanceWritten`: for every mark whose status changed to `boarded` or `dropped` today, push the
  child's guardians (`par_notifications` row, `type: "transport"`, "{name} boarded Bus 14 at 06:52" / "{name} got off at
  {stop}", route `/home/track`); `absent` pushes "{name} was not at the bus stop". Dedupe id `trp_{tripId}_{studentId}_{status}_{uid}` (one row per guardian login, like every other parent alert).

### 14.5 Crew attendance (driver / staff check-in) and leave
- `tr_crew_attendance/{date}_{crewId}`: `{crewId, name, role, busId, date, in: "HH:mm"|null, out: "HH:mm"|null, status:
  "Present"|"Late"|"Absent"|"Leave", source: "app"|"admin", note?}`. The crew member punches in / out in the driver app (Home);
  Late = check-in after `set_leave_policy/policy.checkInBy` (default "08:15") minus nothing: transport uses its own
  `tr_settings/policy.checkInBy` (default "06:30") when present. Admin web > Transport > Crew attendance lists every day per
  crew member and may correct a day (`source: "admin"`).
- `tr_crew_leaves/{id}`: `{crewId, name, role, busId, type ("Casual"|"Sick"|"Emergency"|"Other"), from, to, days, reason,
  status: "Pending"|"Approved"|"Rejected", appliedAt, decidedBy?, decidedAt?, decisionNote?}`. Crew create and edit/withdraw
  while Pending; admin decides in Transport > Leaves, Staff & HR > Leave requests or the Approvals inbox (all three read
  `tr_crew_leaves` directly and share one decision function, §14.12). Function `onCrewLeaveRequested` adds an admin bell row
  (`category: "approvals"`, href `/transport?tab=leaves`).

### 14.6 Notices
- Crew read `com_notices` with `status == "Published"`; the app shows those whose `audience` mentions transport, staff, drivers,
  all or everyone.

### 14.7 Rules summary (role driver / attendant)
- read: `school`, own `users` doc, `tr_crew` (all crew of the school: the partner card), `tr_buses/{myBusId}`, `students`
  where `busId == myBusId`, `tr_trips` / `tr_attendance` where `busId == myBusId`, `tr_live/{myBusId}` (§14.10), own `tr_crew_attendance`
  (`crewId == myCrewId`, also by id `{date}_{crewId}` before it exists), own `tr_crew_leaves`, `tr_settings`, published `com_notices`.
- create/update: `tr_trips` and `tr_attendance` of own bus (ids `{date}_{myBusId}_{pickup|drop}`, `busId` fixed);
  `tr_live/{myBusId}` while the named trip is active, `active: false` any time (§14.10);
  own `tr_crew_attendance` day (`crewId`, docId `{date}_{crewId}`); own `tr_crew_leaves` only while Pending, never
  deciding fields; `tr_crew/{myCrewId}` only `phone`, `address`, `emergencyName`, `emergencyPhone`, `photoUrl`.
- delete: own Pending `tr_crew_leaves`. Everything else admin only.
- Composite indexes: `students (busId, roll)`, `tr_trips (busId, date)`, `tr_attendance (busId, date)`,
  `tr_crew_attendance (crewId, date)`, `tr_crew_leaves (crewId, appliedAt)`.

### 14.8 Demo data
- Emulator seed (`tools/e2e/seed.mjs`) adds bus `bus_01` (Bus 14, Route 4B, 3 stops), driver `crw_001` (`driver@e2e.test`),
  attendant `crw_002` (`attendant@e2e.test`), puts the five seeded students on the bus and writes `.accounts.json` entries
  `driver` and `attendant`. The driver app's local backend (default build) ships the same shapes as in-memory demo data.

### Bus compliance update history
The admin web's Registration and compliance card has Update and History actions. Future changes through either
Update or Edit vehicle details write `tr_bus_compliance_history/{autoId}` with `{busId, changes: [{field, before,
after}], editor, updatedAt, updatedBy}` in the same transaction as the bus update. Unchanged saves create no
history. Stale edits to the same compliance field are rejected; unrelated renewals are preserved. This collection
uses the existing school-scoped admin/owner access rules. Earlier changes are not reconstructed.

### Bus maintenance update history
The Maintenance card's Update editor saves service dates, odometer, service interval and notes. Future changes
through either Update or Edit vehicle details write `tr_bus_maintenance_history/{autoId}` with `{id, busId,
changes: [{field, before, after}], editor, updatedAt, updatedBy}` in the same transaction as the bus. Numeric zero
is preserved and clearing a numeric field saves null. Unchanged saves add no history. Concurrent edits to the
same maintenance field are rejected, and untouched maintenance fields never overwrite another window's changes.
The existing school-scoped admin/owner rules apply to this collection; earlier changes are not reconstructed.

### 14.9 Parent view of transport (2026-11-03)
Parents never read `tr_*` (they hold every pupil of a bus), except the pupil-free `tr_live` (§14.10). A function keeps one projection per child that rides a bus:
- `par_transport/{studentId}` (written only by functions): `{studentId, busId, bus ("Bus 14"), regNo, routeName, model?,
  stopId, stop, pickupTime, dropTime, stops: [{id, name, pickupTime, dropTime}], driver: {name, phone}, attendant: {name, phone},
  today: {date (YYYY-MM-DD, India), pickup: {status: "scheduled"|"active"|"completed"|null, startedAt?, endedAt?, mark: "boarded"|"absent"|"dropped"|null, markAt?},
  drop: {same}}, updatedAt}`. A child without `busId` has no doc (it is deleted when the child is taken off the bus).
- Recomputed by `onTransportProjection*` triggers on `students` (bus / stop change), `tr_buses` (stops, crew, number), `tr_crew`
  (name / phone of the bus's crew), `tr_trips` (status of today's trips) and `tr_attendance` (today's marks).
- Parent rule: read `par_transport/{id}` when `id in myStudents()` (also before it exists) or `resource.data.studentId in myStudents()`.
  Live GPS of the bus is separate (`tr_live/{busId}`, §14.10).
- Parent app: Home bus card and Track Live read recorded trip status and child marks. Legacy pickup/drop
  timing fields are ignored: no scheduled stop times, clock-based ETA, inferred passed stops or simulated bus
  position are shown for school data. Student profile > Transport shows bus, route, stop, driver and attendant
  with Call. Actual departure and boarding/drop event timestamps remain available. The push rows of 14.4
  (`type: "transport"`) open `/home/track`.
- Driver app: Home, trip route previews, route stops and student sheets omit planned pickup/drop times.
  Existing saved timing strings remain compatibility data; actual trip and attendance timestamps are retained.

### 14.10 Live bus location (2026-12-02)
The crew's phone shares the bus's GPS while a trip runs; guardians see it on Track Live.
- `tr_live/{busId}` (one doc per bus, overwritten): `{busId, bus ("Bus 14"), tripId ("{date}_{busId}_{kind}", §14.3),
  kind: "pickup"|"drop", active: bool, lat, lng (WGS84 degrees), heading? (degrees from north), speed? (m/s), accuracy?
  (metres), at (ISO time of the fix), atMs (epoch ms of the fix), crewId (who shared it), by? (crew name)}`. Optional numbers
  are omitted when the phone does not know them (never null).
- Driver app: while a trip of the crew member's bus is `active`, the app asks for location permission (with an explanation
  first) and writes a fix about every 12 s, or sooner after ~30 m of movement (merge write, at most one every 3 s). When the
  trip ends (either crew member, `tr_trips.status` → `completed`), on sign-out and (best effort) when the app is closed, the
  phone that shared writes `{busId, bus, tripId, kind, active: false, at, atMs, crewId, by}` (merge; the last position stays).
  Foreground only: the app must stay open during a trip; if it is killed without the final write, readers treat a fix older
  than 2 minutes as stale. Both crew members may share (the newest write wins).
- Rules: crew create/update `tr_live/{myBusId}` only (`busId` = doc id, `crewId == myCrewId()`, only the keys above,
  `kind` pickup|drop, `tripId` of that bus and kind, numeric coordinates in range, `atMs` int not more than 2 min ahead of the
  server). `active: true` additionally needs `lat`/`lng` and `tr_trips/{tripId}` of that bus with `status == "active"`;
  `active: false` is always allowed for the own bus. Crew read their own bus's doc. Delete: admin only.
- Parents read `tr_live/{busId}` only for their children's buses: `docId in users/{uid}.busIds` (also before the doc exists).
  This is the one `tr_*` collection parents read; it holds no pupil data. `busIds` sits next to `studentIds / classIds /
  grns` (§13.1) and is kept by the same `onStudentWritten` function from `students.busId` of every linked, non-deleted
  child (helper `functions/parentLinks.js`); a change of a child's `busId` re-syncs its guardians. `setParentAppAccess`
  writes it too when it links or unlinks a login. Admin web never writes `busIds`.
- Parent app Track Live: an OpenStreetMap map (`flutter_map`, tiles `https://tile.openstreetmap.org/{z}/{x}/{y}.png`,
  user agent `tatos.tech.parent_app`, "© OpenStreetMap contributors") with the bus marker from a live `tr_live` snapshot
  listener, recentred as it moves, and "Last updated X ago". With no doc, `active: false` or a fix older than 2 minutes it
  shows "Live location appears when the bus trip starts". Below the map: today's pickup / drop status and the child's
  marks (`par_transport.today`), bus details (number, reg no, model, route, child's stop), the driver and helper
  (attendant) with name, phone and Call, and the route stops. Neither app shows a simulated position for school data.

- Function `onTripStarted` (2026-12-03): when a trip goes from scheduled to `active` on its own day, every guardian of a
  non-deleted student with that `busId` gets one `par_notifications` row + push (`type: "transport"`, route `/home/track`):
  pickup "Bus is on its way" / "{Bus} has started the morning pickup. Track it live.", drop "Bus has left school" /
  "{Bus} has left school for the afternoon drop. Track it live.". Dedupe id `trs_{tripId}_{uid}` (one per guardian login,
  siblings on the same bus included). Text: `functions/crewNotices.js tripStartedNotice`.

### 14.11 Crew push notifications (2026-12-02)
Drivers (Driver app, token `app: "driver"`) and bus helpers (Edvio Staff app, `app: "staff"`, also an `stf_notifications` row, §17)
get a push for: a published notice whose audience passes the crew test of §14.6 (route `/notices/{id}`); a `tr_crew_leaves`
decision (`onCrewLeaveDecided`; driver `/profile/leave`, helper `/leave`); being allotted to, moved between or taken off a bus
(`onCrewBusChanged` on `tr_crew.busId`; driver `/home`, helper `/bus`; "Covering BUS-10 until 5 Dec" while `coverFor` is set, nothing
when a cover ends); being assigned as a replacement (§14.12); and a check-in reminder in the 15 minutes before
`tr_settings/policy.checkInBy` (default 06:30) for Active crew on a bus who have not checked in and are not on leave
(`crewCheckInReminders`, every 15 minutes 04:00–11:45 IST, Monday–Saturday, one per crew member per day). Texts and routes:
`functions/crewNotices.js` and `functions/staffInbox.js`; delivery: `appMessaging().direct()`.

### 14.12 Crew leave everywhere the office decides leave; replacement (cover) crew (2026-12-03)
**Where crew leave shows.** `tr_crew_leaves` (§14.5) is listed, Pending and decided, in Transport > Leaves, Staff & HR > Leave
requests (labelled Transport, "Driver · BUS-10" / "Bus helper · BUS-10") and the Approvals inbox (row id `crl_{leaveId}`, `kind:
"leave"`, `dept: "Transport"`, `source: "tr_crew_leaves"`, `sourceId`). The admin web reads `tr_crew_leaves` on the client; no
`approvals` mirror is stored, so a withdrawn (deleted) request simply disappears and needs no cleanup. Pending crew leave counts in
every pending-approval counter (Approvals chip, dashboard KPI, Staff & HR tab). Approve, Reject and Reopen from any of the three
places run the same function (`school-dash/src/features/transport/crewLeaves.ts decideCrewLeave`), so each writes exactly what
Transport > Leaves writes: `status`, `decidedBy`, `decidedAt`, `decisionNote` (removed, never "", when empty or reopened),
`tr_crew.status = "On leave"` + `leaveFrom/leaveTo/leaveReason` when the approved leave includes today (undone on reject / reopen),
and the replacement below. A rejection needs a reason of 5+ characters.

**Replacement.** `tr_covers/{id}`, id `cov_{leaveId}`:
`{leaveId, busId, bus (label, "BUS-10" kept as is, else "Bus 14"), role: "driver"|"attendant", absentCrewId, absentName, coverCrewId,
coverName, coverPrevBusId ("" if the cover had no bus), from, to (YYYY-MM-DD, the leave's dates), status:
"scheduled"|"active"|"ended"|"cancelled", createdAt, createdBy, updatedAt, updatedBy, activatedAt?, endedAt?}`.
- Admin web: approving a crew leave (any of the three places) offers an optional "Replacement driver" / "Replacement helper";
  an approved leave whose dates are not over has Assign / Change / Remove replacement. Candidates: Active crew of the same role,
  not the absent person, not on Approved leave overlapping the dates, not covering overlapping dates; each shows their own bus
  or "Spare", and choosing one with a bus warns "BUS-7 will have no driver on these days." Assign / Change writes the whole doc
  with `status: "scheduled"` (`createdAt/createdBy` kept); Remove, Reject and Reopen set `status: "cancelled"` (the doc stays).
  The leave row shows "Replacement: X"; Buses and Bus details show an active cover as "X, covering for Y until 5 Dec".
- Rules: the generic school rules (admin, product owner) only; crew, staff, teachers and parents neither read nor write it
  (`tools/rules_test/busCovers.mjs`). No rule change.
- Functions (`functions/busCovers.js`, pure planners unit tested in `busCovers.test.js`):
  - **Activate** when today (IST) is within from..to: the cover's `tr_crew` gets `busId` = busId, `bus` = label, `coverFor` =
    absentCrewId, `coverUntil` = to; `tr_buses/{busId}.{driverId,driver}` (or `{attendantId,attendant}`) = the cover; if the cover
    came from another bus, that bus's seat is cleared for the period (`coverPrevBusId` is refreshed from the cover's own busId at
    first activation); `status: "active"`, `activatedAt`. The absent person's `tr_crew.busId` never changes.
  - **End** (today > to, or cancelled / changed / deleted while active): the cover's `busId`/`bus` go back to `coverPrevBusId` when
    that bus's seat is still free (else no bus), `coverFor`/`coverUntil` are removed; the bus's seat goes back to the absent
    person if their `busId` is still that bus (else it is cleared); the previous bus gets the cover back; `status: "ended"`
    (or stays `"cancelled"`), `endedAt`. A scheduled cover whose dates passed without running becomes `"ended"`.
  - `onBusCoverWritten` (`onDocumentWritten` on `tr_covers`) applies a write at once; `busCoversDaily` (00:10 Asia/Kolkata) activates
    and ends covers for the day (query `status in [scheduled, active]`, single-field index). Both run in transactions, write only
    changed fields (stamped `updatedBy: "functions"`) and are safe to re-run.
  - Push: the cover gets one notice when assigned (new doc, another person, or re-assigned after a cancel; not when it activates):
    "Cover duty" / "You're covering BUS-10 · 4–5 Dec · for Test Driver", driver route `/home`, helper `/bus`, dedupe source
    `cover:{coverId}:{coverCrewId}`. `onCrewBusChanged` then says "Covering BUS-10 until 5 Dec" when the bus changes with
    `coverFor` set, and nothing when a cover ends.
- Driver and Staff apps: no change. Their rules derive the bus from `tr_crew.busId` (§14.7), so the cover gets that bus's trips,
  students, check-in and live location for the period, and their own bus back afterwards.

## 15. Scheduled circulars (2026-11-04)
- `com_notices` with `status: "Scheduled"` and `sentAt` (ISO publish time) are published by the function
  `publishScheduledNotices` every 5 minutes: `status: "Published"`, `delivered = recipients`, `read = acked = 0`, plus a
  `com_log` row `{noticeId, action: "Sent (scheduled)", audience, channels, recipients, at, by: "functions"}`. The admin web
  does the same while its Notices page is open; both run in a transaction-safe way (status checked first). The Published
  write then runs the usual teacher / parent notice functions. Needs the `com_notices.status` collection-group index
  (`firestore.indexes.json` fieldOverrides).

## 16. Platform owner console (super admin, 2026-11-04)
The product owner (Tatos) manages every school from a separate site: the owner console at `/owner`, served by its own
Firebase Hosting site (`edvio-owner.web.app`, target `owner`) from the independent Next.js app in `superadmin`.
The public landing app is in `landing` (target `landing`), and school admin remains in `school-dash/src`.
Local ports are admin 3000, landing 3001, superadmin 3002; common source is in `shared`. The admin site redirects `/owner/**` to the owner site; the
owner site has no landing page or self sign-up and turns school admins away.
- **Owners**: `platform_admins/{uid}` = `{email, grantedAt, grantedBy}`, written only with admin credentials
  (`tools/owner/grant-owner.mjs`, which also creates the login and sets its password). Clients cannot write it. On sign-in
  the web checks this doc first: an owner has `role: "owner"` and no school.
- **What an owner may do (rules)**: read and write everything under every `schools/{sid}/**` (also while suspended), read
  every `users` doc and create / update / delete them, keep `platform_schools`, and read / update / delete `leads`.
  Storage: an owner counts as the admin of every school.
- **`platform_schools/{schoolId}`** = `{name, status: "active"|"suspended", plan, note, reason, adminEmail, adminName, city,
  board, phone, leadId, createdAt, createdBy, updatedAt, updatedBy}` (keys fixed by the rules; `updatedBy` = the owner's
  uid). A suspended school is locked for all of its members (admin, staff, parents, crew); the admin web signs a
  signed-in admin out with a message. Members read their own school's doc. Schools that signed up by themselves have no
  doc until the owner saves their plan; the console lists them from their admin `users` docs. The rules test `exists()`
  before `get()` on this doc: most schools have none, and `get()` of a missing doc fails the whole rule.
- **Add school**: the console creates the admin's Auth login with the email and password the owner chose on a secondary
  Firebase app, bootstraps the school with the owner session (school id = the admin's uid), then writes `platform_schools/{uid}`. From a demo request it also sets the lead to `converted` with
  `schoolId`. More admin logins for a school: `users/{newUid} = {schoolId, role: "admin", email, name}` written by the owner.
- **Inside a school**: "Open school console" links to the admin app with `?school=<schoolId>`. The admin app independently
  authenticates the account and verifies owner membership before storing the selection in
  `sessionStorage["edvio.owner.actAs"]`. Its console and setup wizard then work on that school with a banner linking
  back to superadmin. Sessions are scoped to each browser origin; an owner may need to sign in once on each app.
  No credentials are transferred in URLs.
- **Callable functions** (`functions/owner.js`; the caller must have a `platform_admins` doc):
  `ownerSetPassword {uid, password}` (8–128 characters; any school login, never an owner) and
  `ownerDeleteSchool {schoolId, confirm: schoolId}` (deletes every Auth login with that `schoolId` except owners, their
  `users` docs, `schools/{sid}` recursively, `platform_schools/{sid}`, Storage files under `schools/{sid}/`, and clears
  `schoolId` on leads that pointed at it).
- **Demo requests** `leads/{id}`: the landing page creates them as before. The owner moves `status` through
  `new → contacted → demo → converted | closed` and keeps `notes` (≤ 2000); only `status`, `notes`, `schoolId`,
  `updatedAt` and `updatedBy` may change.
- **Admins change their own password** in My Profile (re-authenticate with the current password, then update). My
  Profile stays reachable during the setup wizard.

## Examination operations and consolidated report cards

The additive operational contract, API actions, immutable history/snapshots, tenant permissions, class-level locks, parent PDF access and deployment steps are documented in [EXAMS_ENHANCEMENT.md](EXAMS_ENHANCEMENT.md). Existing `exm_*` setup/marks/duty records and `par_results` subject projections remain in use. `publishedClassIds` and `lockedClassIds` preserve exact division identity alongside legacy publication labels. New report-card records never replace subject-publication controls. Parent queries read only their child's `Published` report snapshots; drafts, approval batches, history and audit records remain administrator-only.

## 17. Edvio Staff app: non-teaching staff and bus helpers (2026-12-02)

`mobile app/staff` ("Edvio Staff", Android `tatos.tech.staff_app`). Teachers keep the Teacher app and drivers the Driver app;
everyone else signs in here with the email and password from Staff & HR (`setStaffAppLogin`) or the staff invite.

- **Who:** `users.role == "staff"` (office: principal, vice principal, accountant, office administrator, office staff, general
  staff; has `staffId`) and `users.role == "attendant"` (bus helper; `staffId` + `crewId`). Other roles are refused with a pointer
  to their app.
- **Office staff** use the `isStaffMember` records exactly like the web staff portal (STAFF_PORTAL_CONTRACT §3) with
  `source: "app"`: `staff_attendance/{date}_{staffId}` check-in/out (Late after `set_leave_policy/policy.checkInBy`),
  `staff_regularizations`, `staff_leaves` + `approvals` mirror, `set_leave_policy` balances, own `staff/{staffId}` record.
- **Bus helpers** use the crew records of §14 for their own bus: trips (§14.3), student marks (§14.4), roster and stops,
  `tr_crew_attendance` check-in and `tr_crew_leaves` (§14.5). No live location (the driver shares it, §14.10).
- **Notices:** published `com_notices`; office staff see audiences matching `staff|all school|whole school|everyone`, helpers the
  crew test of §14.6.
- **Inbox** `stf_notifications/{id}`: `{uid, type: "leave"|"attendance"|"notice"|"transport"|"general", title, body, route,
  read, at (ISO), ord, noticeId?}`. Written only by Cloud Functions (`functions/appMessaging.js` feed rows for notice broadcasts;
  `direct()` for decisions: `onStaffLeaveDecided` / `onRegularizationDecided` for role `staff`, `onCrewLeaveDecided` for
  attendants, builders in `functions/staffInbox.js`). The owner (role staff, or attendant of the school) reads rows where
  `uid == auth uid` and may only set `read: true` (+ `updatedAt`, `updatedBy`). Rules tests: `tools/rules_test/staffApp.mjs`.
- **Push:** device tokens at `users/{uid}/fcm_tokens/{token}` with `app: "staff"`; pushes for roles staff and attendant go only to
  `app == "staff"` tokens (`appFor` in appMessaging.js). Data `{type, route}`; routes `/home`, `/attendance`, `/leave`, `/notices`,
  `/notices/{id}`, `/notifications`, `/bus`, `/bus/trips/{id}`.


## 18. Staff tasks (2026-12-03)

Jobs the office gives non-teaching staff (electrician, plumber, cleaner, housekeeping…): assigned on the web, done in the
Edvio Staff app (§17).

- **Doc** `schools/{sid}/stf_tasks/{id}`, id `tsk_{ms}_{rand}`:
  `{title (1–120), details (≤1000), location (≤120), priority: "Low"|"Normal"|"High"|"Urgent", dueDate: "YYYY-MM-DD",
  dueTime?: "HH:mm" (absent or "" = no time; overdue then means after the end of dueDate), assigneeStaffId, assigneeName,
  assigneeDesignation, status: "Open"|"In progress"|"Done"|"Cancelled", createdAt, createdBy (uid), createdByName,
  startedAt?, doneAt?, doneNote? (≤500), cancelledAt?, cancelReason? (≤500), updatedAt, updatedBy}`. Timestamps are ISO
  strings (§2). Overdue = Open / In progress past dueDate (+dueTime), judged on the school clock.
- **Assigners:** school admins on the dashboard (`/tasks`, nav "Staff Tasks"; `?id=` opens a task) and staff with
  `users.role == "staff"` and `staffRole` in `principal | vice_principal | office_administrator` in the staff portal
  (`/me/tasks`). They read every task, create (status `Open`, `createdBy == auth uid`, no progress fields), and while the
  task is Open / In progress edit, reassign or cancel it (`Cancelled` needs `cancelReason`); `createdAt` / `createdBy` never
  change. Only admins delete.
- **Assignees:** active non-teaching staff with a Staff app login: the staff record has `authUid` and a `staffRole` of
  `principal | vice_principal | accountant | office_administrator | office_staff | general_staff | helper` (users.role `staff`
  or `attendant`); never teachers / HODs / drivers. The picker shows the designation and filters by it
  (`staffProfileOptions.json` `nonTeachingDesignations`). The assignee reads tasks where `assigneeStaffId == users.staffId`
  (Staff app, and `/me/tasks` for role staff) and may change only `status`, `startedAt`, `doneAt`, `doneNote`, `updatedAt`,
  `updatedBy` (`updatedBy == auth uid`):
  Start `Open → In progress` `{status, startedAt}`; Mark done `Open | In progress → Done` `{status, doneAt, doneNote?}`.
  They never reassign, edit the text or cancel.
- **Notifications** (`functions/staffTasks.js`, trigger `onStaffTaskWritten`): a new active task, or one reassigned to a new
  person, pushes the assignee's Staff app login(s) (users where `schoolId == sid && staffId == assigneeStaffId`, role
  staff / attendant) through `appMessaging().direct()` (also writes their `stf_notifications` row):
  `{type: "general", title: "New task: <title>", body: "<location> · due <5 Dec 4:30 PM> · <priority>", route: "/tasks/<id>"}`.
  Moving to Done adds an admin bell row (`notifications`, category `ops`): "Task done: <title>", body "by <name> · <location>
  · “<note>”", href `/tasks?id=<id>`.
- **Staff app routes:** `/tasks` (my tasks: Open / In progress first by due date, overdue marked) and `/tasks/{id}` (detail
  with Start / Mark done); `/tasks/{id}` is accepted as a push route.
- **Indexes:** `stf_tasks (assigneeStaffId ASC, dueDate ASC|DESC)`. Rules tests: `tools/rules_test/staffTasks.mjs`.

## 19. Role policies and salary (2026-12-03)

A **role** is a staff member's designation as stored on the staff profile (`staff.designation`, legacy fallback `staff.role`;
e.g. "Electrician", "Teacher", "Driver", "Bus Attendant"). Its doc id is the **slug**: lower case, every run of
non-letters/digits → `-`, trimmed (`"Bus Attendant"` → `bus-attendant`). Same function in `functions/rolePolicies.js`
(`roleSlug`) and `school-dash/src/features/settings/rolePolicies.ts`.

- **`schools/{sid}/set_role_policies/{slug}`** = `{designation, checkIn: "HH:mm"|"", checkOut: "HH:mm"|"",
  leaveQuota: {[leaveTypeId]: 0–365}, updatedAt, updatedBy}`. Written by admins (Settings → Role Policies); rules check the
  shape (`rolePolicyOk`). **Not readable by staff, teachers or crew.** Leave type ids: office/teaching roles use
  `set_leave_policy/policy.types[].id` (`CL`, `ML`…); crew roles (Driver, Bus Attendant) use the crew leave types
  `Casual`, `Sick`, `Emergency`, `Other` (`tr_crew_leaves.type`).
- **`staff_payroll/{sid}/roles/{slug}`** = `{designation, baseSalaryPaise, updatedAt, updatedBy}`: monthly base salary in
  integer paise (the payroll area already uses paise). Server only, through `manageStaffPayroll`
  (`listRoleSalaries`, `saveRoleSalaries` with `roles: [{designation, baseSalary: "15000"|""}]`; "" removes the base).
- **`staff_payroll/{sid}/employees/{staffId}`** gains `increments: [{id, amountPaise, effectiveFrom: "YYYY-MM-DD", note, by,
  byName, at, cancelled?, cancelledBy?, cancelledByName?, cancelledAt?}]` and `nextIncrementOn` (earliest future, not
  cancelled `effectiveFrom`, or absent). Only from the staff details page (Staff & HR → staff → Salary) through
  `manageStaffPayroll` actions `salary`, `addIncrement {amount, effectiveFrom, note, requestId}` (amount in rupees, may be
  negative for a correction) and `cancelIncrement {incrementId}`. History is never deleted: an increment can be cancelled
  only while its `effectiveFrom` is after today (IST); otherwise a correcting entry is added.
- **Current monthly salary** = role `baseSalaryPaise` + Σ `amountPaise` of the person's non-cancelled increments with
  `effectiveFrom` ≤ today. Raising a role base raises everyone in the role; each keeps their own increments on top. No
  salary is shown while the role has no base.
- **`staff_self/{staffId}`** (version 3) gains, for that person only:
  `timing: {checkIn, checkOut}` (their role's times, "" when unset), `leaveQuota` (their role's quota map, `{}` when unset),
  `salary: null | {monthlyPaise, asOf, lastIncrement: null | {amountPaise, effectiveFrom}}` (last increment in effect).
  Never the role base table, future increments, or anyone else's data. Rebuilt when the HR record, the employee payroll doc
  (bank account, increments) or the role's policy / base salary changes (`onRolePolicyWritten`, `onRoleSalaryWritten`
  refresh every staff doc of that designation), and daily at 00:20 IST (`applySalaryIncrements`: employees with
  `nextIncrementOn` ≤ today get it moved on, which rebuilds their card).
- **Apps:** Late = check-in after `timing.checkIn`, else `set_leave_policy/policy.checkInBy` (teachers, office staff) or
  `tr_settings/policy.checkInBy` (crew). Status stays `Present` / `Late`. On check-out before `timing.checkOut` the day doc
  (`staff_attendance` / `tr_crew_attendance`) gets `earlyOut: true` (no fallback check-out time). Leave balances use
  `leaveQuota[typeId]` when present, else the policy total. The profile shows the person's own monthly salary and last
  increment.
- **Crew check-in reminder** (`crewCheckInReminders`): 15 minutes before the crew member's role check-in time
  (`set_role_policies/driver` or `/bus-attendant` `.checkIn`), else `tr_settings/policy.checkInBy`.
- **Dashboard:** Settings → Role Policies (timings, quotas, base salary — salary column only via the admin callable);
  Staff → Check-ins and Transport → Crew attendance judge Late / Left early with the role timing when one exists.
  Rules tests: `tools/rules_test/rolePolicies.mjs`.

## 20. Requests decided in the Approvals inbox: marks entry unlock and gate passes (2026-12-12)

Two kinds of request are read by the admin Approvals inbox straight from their own collections. No `approvals`
mirror row is written for them (the same way as transport crew leave, section 14.12).

### 20.1 The last date for marks entry, and unlock requests

- **Last date.** An exam may carry a last date for marks entry: `exm_cycles/{id}.entryCloseDate` (`"YYYY-MM-DD"`,
  `""` = none). The admin sets it on the exam (the `manageExamination` action `entryDeadline {date}`), which also
  writes `entryClosesAt` (a Firestore timestamp: the end of that day, IST) on every `exm_papers` row of the exam.
- **Lock.** After `entryClosesAt` a teacher's `exm_marks` write for that paper is rejected by the rules, for
  legacy papers and for mark sheets alike. A paper is "closed for the teacher" when
  `entryClosesAt` exists and is in the past, and `entryUnlocks[staffId]` is missing or in the past.
- **Unlock.** `exm_papers/{id}.entryUnlocks` is a map `{ [staffId]: timestamp }`: until that time the teacher may
  write marks for the paper again (this also opens a paper the office locked by hand, `locked: true`; it does not
  reopen a sheet that is Submitted, Approved or Locked, nor a published class). Only the server writes it.
- **Request.** A teacher asks with `exm_unlock_requests/{id}`, id `ul_{paperId}_{classId}_{staffId}` (cut to 120
  characters), so asking again replaces the earlier request:

  ```
  { id, staffId, teacherId (= staffId), cycleId, paperId, classId,
    classLabel ("10-A"), subject, examTitle,          // shown in the inbox
    reason (5 to 500 characters), status: "Pending", at (ISO time),
    updatedAt, updatedBy }
  ```

  Rules: the teacher creates it (always `Pending`, no decision keys), replaces the own request for the same paper
  and class, reads the own requests, and deletes the own request while `Pending`.
- **Decision.** The admin decides in Approvals. Approve = `manageExamination` action
  `entryUnlock {unlockId, hours (1 to 336, default 48), note}`: sets `entryUnlocks[staffId]` on the paper and, on
  the request, `status: "Approved"`, `decidedBy`, `decidedAt`, `decisionNote`, `unlockUntil` (ISO time).
  `entryUnlock {unlockId, grant: false}` takes an approval back (request returns to `Pending`). Reject = the admin
  writes `status: "Rejected"`, `decisionNote`, `decidedBy`, `decidedAt` on the request.
- **Notifications.** New request: admin bell (`category: "approvals"`, opens `/approvals`). Decision: teacher push
  and `hm_notifications` row, `type: "exam"`, route `/marks` ("Marks entry unlocked" / "Unlock request rejected").

### 20.2 Gate passes

- **Switch.** `school/school.gatePass` (boolean, default off). The apps show the gate pass screens only when it is
  `true`. The admin turns it on in Settings → School Settings.
- **Request.** `gate_passes/{id}` (any id; the apps use `gp_{time in base 36}`):

  ```
  { id, kind: "student" | "staff",
    // kind "student" (a parent asks for an own child):
    studentId, classId, classLabel ("10-A"), parentUid (= the signed-in parent),
    pickup (who collects the child, optional), pickupPhone (optional),
    // kind "staff" (a teacher or office staff member asks for themself):
    staffId, teacherId (= staffId),
    name (the student's or the staff member's name),
    date ("YYYY-MM-DD"), time ("HH:mm", leaving), returnTime ("HH:mm" or "", coming back),
    reason (3 to 500 characters), status: "Pending", at (ISO time), updatedAt, updatedBy }
  ```

  Rules: a parent creates one for an own child (`studentId in studentIds`, `parentUid == uid`), reads the passes
  of the own children, and edits or deletes the own pass while `Pending`. A teacher or a staff member does the
  same for the own pass (`staffId`). Nobody but the admin can set a decision.
- **Decision.** The admin writes `status: "Approved" | "Rejected"`, `decisionNote`, `decidedBy`, `decidedAt`.
- **Notifications.** New request: admin bell (`category: "approvals"`, opens `/approvals`). Decision: for a
  student, every guardian gets a `par_notifications` row and a push (`type: "gatepass"`, route `/more/gate-pass`);
  for a staff member, the Staff app (`stf_notifications`, route `/gate-pass`) and the Teacher app
  (`hm_notifications`, `type: "gatepass"`, route `/gate-pass`).

Functions: `requests.js` (`onUnlockRequested`, `onUnlockDecided`, `onGatePassRequested`, `onGatePassDecided`) and
`examManagement.js` (`entryDeadline`, `entryUnlock`). Rules tests: `tools/rules_test/requests.mjs`.

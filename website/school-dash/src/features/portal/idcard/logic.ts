// Pure logic of the Faculty ID (/me/id-card), the web form of the teacher app's faculty_id_screen.dart. No React, no Firebase.
// The card is built only from what the staff member may see: their `staff` record, the server-written `staff_self` HR card
// (department, blood group, joined — never the payroll account), the office's photo (`staff_hr_photos/{staffId}.image`)
// and the school's header (`school/school`). It never reads `staff_hr` (app password, login lock) or any bank detail.
import { qrMatrix } from "@/features/admissions/qr";

export type StaffLike = { id?: string; name?: string; empId?: string; designation?: string; department?: string; role?: string; staffRole?: string; phone?: string; email?: string; photoUrl?: string; subjects?: string; subjectNames?: string[]; status?: string; joined?: string };
/** Only the staff_self fields the card shows (functions/staffSelf.js staffSelfCard). */
export type StaffSelf = { empId?: string; name?: string; designation?: string; department?: string; bloodGroup?: string; phone?: string; joined?: string; status?: string };
export type SchoolDoc = { id: string; name?: string; logoUrl?: string; board?: string; affiliation?: string; city?: string; academicYear?: string; term?: string };
export type ClassLike = { id: string; grade?: string; section?: string; classTeacherId?: string; deleted?: boolean };

export type FacultyCard = {
  school: string; schoolLine: string; logo: string; name: string; designation: string; subjects: string; classTeacher: string;
  empId: string; token: string; department: string; bloodGroup: string; mobile: string; validThrough: string; status: string; photo: string; joined: string;
};

/** "CBSE • Affiliation 134563 • Chemperi" (ProfileAdapter.schoolLine), else the academic year and term. */
export function schoolLineOf(s?: SchoolDoc) {
  const affiliation = String(s?.affiliation ?? "").replace(/^#/, "");
  const line = [s?.board ?? "", affiliation ? `Affiliation ${affiliation}` : "", s?.city ?? ""].filter((v) => v.trim()).join(" • ");
  return line || [s?.academicYear ? `AY ${s.academicYear}` : "", s?.term ?? ""].filter(Boolean).join(" • ");
}
/** The card's stable token: FAC-{empId}-{last 6 of the staff id} (ProfileAdapter `token`). */
export function facultyToken(empId: string, staffId: string) {
  if (!empId) return "";
  const tail = staffId.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return `FAC-${empId}-${tail.slice(Math.max(0, tail.length - 6))}`;
}
/** A JPEG/PNG data URL or an https URL; anything else is dropped. */
export const safePhoto = (v: unknown) => (typeof v === "string" && (/^data:image\/(jpeg|png|webp);base64,/.test(v) || /^https:\/\//.test(v)) ? v : "");

export function facultyCard(input: { staffId: string; record?: StaffLike; self?: StaffSelf; school?: SchoolDoc; classes?: ClassLike[]; photo?: string; fallbackName?: string; fallbackDesignation?: string }): FacultyCard {
  const { staffId, record, self, school } = input;
  const empId = String(record?.empId || self?.empId || "");
  const incharge = (input.classes ?? []).find((c) => c.classTeacherId === staffId && c.deleted !== true && c.grade);
  const subjects = record?.subjectNames?.length ? record.subjectNames.join(", ") : record?.subjects || "";
  return {
    school: school?.name ?? "", schoolLine: schoolLineOf(school), logo: safePhoto(school?.logoUrl),
    name: record?.name || self?.name || input.fallbackName || "",
    designation: record?.designation || self?.designation || record?.staffRole || input.fallbackDesignation || "Faculty",
    subjects, classTeacher: incharge ? `Class Teacher, ${incharge.grade}–${incharge.section ?? ""}` : "",
    empId, token: facultyToken(empId, staffId), department: self?.department || record?.department || "", bloodGroup: self?.bloodGroup || "",
    mobile: record?.phone || self?.phone || "", validThrough: school?.academicYear ? `AY ${school.academicYear}` : "",
    status: record?.status || self?.status || "Active", photo: safePhoto(input.photo) || safePhoto(record?.photoUrl), joined: self?.joined || record?.joined || "",
  };
}

/** One line for the clipboard (Copy ID in the app). */
export const copyText = (c: FacultyCard) => [c.name, c.empId, c.designation, c.school].filter(Boolean).join(" • ");
/** faculty-id-{empId or name}.png */
export const fileBase = (c: FacultyCard) => `faculty-id-${(c.empId || c.name || "staff").replace(/[^A-Za-z0-9-]+/g, "-")}`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * The card as a standalone SVG (portrait CR80 proportions, 640 × 1010) for Download. The school logo is left out (a
 * remote image would block the PNG export); the photo is embedded only when it is a data URL.
 */
export function cardSvg(c: FacultyCard) {
  const W = 640, H = 1010;
  const photo = c.photo.startsWith("data:") ? c.photo : "";
  const cell = (x: number, y: number, label: string, value: string, color = "#0f172a") =>
    `<text x="${x}" y="${y}" font-size="18" fill="#64748b">${esc(label)}</text><text x="${x}" y="${y + 30}" font-size="24" font-weight="700" fill="${color}">${esc(clip(value || "—", 22))}</text>`;
  let qr = "";
  if (c.empId) {
    const m = qrMatrix(c.empId), n = m.length, size = 150, s = size / n;
    let d = "";
    m.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${(x * s).toFixed(2)} ${(y * s).toFixed(2)}h${s.toFixed(2)}v${s.toFixed(2)}h-${s.toFixed(2)}z`; }));
    qr = `<g transform="translate(48 ${H - 210})"><rect x="-10" y="-10" width="${size + 20}" height="${size + 20}" rx="12" fill="#fff" stroke="#e2e8f0"/><path d="${d}" fill="#0f172a"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Segoe UI, Arial, sans-serif">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e3a8a"/><stop offset="1" stop-color="#0f172a"/></linearGradient>
<clipPath id="p"><circle cx="${W / 2}" cy="330" r="110"/></clipPath></defs>
<rect width="${W}" height="${H}" rx="36" fill="#fff"/>
<path d="M0 36a36 36 0 0 1 36-36h${W - 72}a36 36 0 0 1 36 36v200H0z" fill="url(#g)"/>
<text x="48" y="80" font-size="28" font-weight="800" fill="#fff">${esc(clip((c.school || "School").toUpperCase(), 34))}</text>
<text x="48" y="114" font-size="18" fill="#cbd5e1">${esc(clip(c.schoolLine, 52))}</text>
<rect x="48" y="146" width="170" height="40" rx="20" fill="#fff"/><text x="133" y="173" font-size="17" font-weight="800" fill="#1e3a8a" text-anchor="middle">FACULTY PASS</text>
<circle cx="${W / 2}" cy="330" r="118" fill="#fff"/><circle cx="${W / 2}" cy="330" r="110" fill="#dbeafe"/>
${photo ? `<image href="${esc(photo)}" xlink:href="${esc(photo)}" x="${W / 2 - 110}" y="220" width="220" height="220" preserveAspectRatio="xMidYMid slice" clip-path="url(#p)"/>`
    : `<text x="${W / 2}" y="356" font-size="72" font-weight="800" fill="#1e3a8a" text-anchor="middle">${esc(initials(c.name))}</text>`}
<text x="${W / 2}" y="500" font-size="36" font-weight="800" fill="#0f172a" text-anchor="middle">${esc(clip(c.name, 28))}</text>
<text x="${W / 2}" y="538" font-size="22" font-weight="600" fill="#1d4ed8" text-anchor="middle">${esc(clip([c.designation, c.subjects].filter(Boolean).join(" — "), 44))}</text>
${c.classTeacher ? `<text x="${W / 2}" y="570" font-size="19" fill="#475569" text-anchor="middle">${esc(c.classTeacher)}</text>` : ""}
<line x1="48" y1="600" x2="${W - 48}" y2="600" stroke="#e2e8f0" stroke-width="2"/>
${cell(48, 640, "Department", c.department)}${cell(340, 640, "Blood group", c.bloodGroup, "#b91c1c")}
${cell(48, 720, "Mobile", c.mobile)}${cell(340, 720, "Valid through", c.validThrough, "#1d4ed8")}
${qr}
<text x="${c.empId ? 240 : 48}" y="${H - 170}" font-size="17" font-weight="700" fill="#64748b" letter-spacing="2">EMPLOYEE ID</text>
<text x="${c.empId ? 240 : 48}" y="${H - 128}" font-size="38" font-weight="800" fill="#0f172a">${esc(clip(c.empId || "—", 16))}</text>
<text x="${c.empId ? 240 : 48}" y="${H - 96}" font-size="16" fill="#64748b">${esc(clip(c.empId ? c.token : "Employee ID not assigned yet", 34))}</text>
<text x="${c.empId ? 240 : 48}" y="${H - 66}" font-size="16" fill="#64748b">${esc(clip(`Issued by ${c.school || "the school"}`, 40))}</text>
</svg>`;
}

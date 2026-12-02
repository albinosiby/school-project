"use client";
// /me/id-card: the digital Faculty ID (teacher app faculty_id_screen.dart, route /profile/faculty-id) — the school
// header, photo, name, designation and subjects, class-teacher charge, department, blood group, mobile, validity and a
// QR code of the employee ID. Print (or save as PDF from the print dialog), download it as an image, or copy the ID line.
import { useEffect, useMemo, useState } from "react";
import { Building2, CalendarCheck, Copy, Download, Droplet, IdCard, Info, Phone, Printer, QrCode, ShieldCheck } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { Callout, IconTile, Panel, PortalHeader, Surface } from "@/components/portal/kit";
import { Badge, Button, EmptyState, LoadingSkeleton, useToast } from "@/components/ui";
import { db } from "@/lib/firebase";
import { currentSchoolId, useCollection } from "@/lib/useCollection";
import { useStaffProfile } from "@/lib/portal/useStaffProfile";
import { qrSvg } from "@/features/admissions/qr";
import { cardSvg, copyText, facultyCard, fileBase, type ClassLike, type SchoolDoc, type StaffSelf } from "./logic";

// Print only the card, at its real size.
const PRINT_CSS = `@media print {
  @page { size: auto; margin: 12mm; }
  body * { visibility: hidden !important; }
  #faculty-id-card, #faculty-id-card * { visibility: visible !important; }
  #faculty-id-card { position: fixed; left: 0; top: 0; width: 54mm !important; max-width: none !important; box-shadow: none !important; font-size: 7pt;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;

/** One own document (staff_self / staff_hr_photos) by id; the rules let a staff member read only their own. */
function useOwnDoc<T>(collection: string, id: string) {
  const [state, setState] = useState<{ key: string; data?: T; ready: boolean }>({ key: "", ready: false });
  const sid = currentSchoolId();
  const key = sid && id ? `${sid}/${collection}/${id}` : "";
  useEffect(() => {
    if (!sid || !id) return;
    return onSnapshot(doc(db, "schools", sid, collection, id),
      (snap) => setState({ key: `${sid}/${collection}/${id}`, data: (snap.data() as T | undefined) ?? undefined, ready: true }),
      () => setState({ key: `${sid}/${collection}/${id}`, ready: true }));
  }, [sid, collection, id]);
  return state.key === key ? state : { key, data: undefined, ready: !key };
}

export function IdCardView() {
  const toast = useToast();
  const { staffId, record, name, designation, ready, crew, user } = useStaffProfile();
  const enabled = !!user && !crew;
  const school = useCollection<SchoolDoc>("school", enabled).rows.find((s) => s.id === "school");
  const classes = useCollection<ClassLike>("classes", enabled);
  const self = useOwnDoc<StaffSelf>("staff_self", enabled ? staffId : "");
  const photo = useOwnDoc<{ image?: string }>("staff_hr_photos", enabled ? staffId : "");
  const card = useMemo(() => facultyCard({
    staffId, record, school, classes: classes.rows, photo: photo.data?.image, fallbackName: name, fallbackDesignation: designation,
    // only the fields the card shows: staff_self also carries addresses and the payroll account, which never reach the page
    self: self.data ? { empId: self.data.empId, name: self.data.name, designation: self.data.designation, department: self.data.department, bloodGroup: self.data.bloodGroup, phone: self.data.phone, joined: self.data.joined, status: self.data.status } : undefined,
  }), [staffId, record, school, classes.rows, photo.data?.image, self.data, name, designation]);
  const qr = useMemo(() => { try { return card.empId ? qrSvg(card.empId, { margin: 0 }) : ""; } catch { return ""; } }, [card.empId]);

  if (crew) return <Surface className="mx-auto max-w-3xl p-6"><EmptyState title="No faculty ID" hint="The faculty ID is for school staff. Bus crew passes come from the transport office." /></Surface>;
  if (!ready) return <LoadingSkeleton variant="card" label="Loading your ID…" />;
  if (!record) return <Surface className="mx-auto max-w-3xl p-6"><EmptyState title="No staff record" hint={staffId ? "Your staff record could not be found. Contact the school office." : "Your login is not linked to a staff record."} /></Surface>;

  const copy = async () => {
    try { await navigator.clipboard.writeText(copyText(card)); toast("ID details copied"); } catch { toast("Could not copy", "error"); }
  };
  const download = async () => {
    const svg = cardSvg(card);
    const save = (blob: Blob, ext: string) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${fileBase(card)}.${ext}`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const svgBlob = new Blob([svg], { type: "image/svg+xml" });
    try {
      const png = await svgToPng(svg, 2);
      save(png, "png");
    } catch {
      save(svgBlob, "svg"); // the browser could not rasterize it: the vector card still opens and prints anywhere
    }
    toast("ID card downloaded");
  };

  const initials = card.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return <div className="mx-auto max-w-5xl space-y-6">
    <style>{PRINT_CSS}</style>
    <PortalHeader title="Faculty ID" icon={IdCard} eyebrow="My account" subtitle="Your digital staff pass, from the record the school office keeps." actions={<>
      <Button variant="outline" onClick={() => window.print()} className="max-sm:flex-1"><Printer size={16} />Print</Button>
      <Button variant="outline" onClick={download} className="max-sm:flex-1"><Download size={16} />Download</Button>
      <Button variant="ghost" onClick={copy} aria-label="Copy ID details"><Copy size={16} /></Button>
    </>} />

    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="rounded-xl bg-[radial-gradient(circle_at_50%_0%,rgb(47_79_216/0.10),transparent_70%)] px-2 py-4 sm:px-6 sm:py-6">
        {/* the lanyard clip */}
        <div aria-hidden className="mx-auto mb-[-10px] h-7 w-16 rounded-t-xl border-x-4 border-t-4 border-slate-300" />
        <article id="faculty-id-card" aria-label="Faculty ID card" className="relative mx-auto w-full max-w-sm overflow-hidden rounded-[28px] border border-slate-200 bg-white text-slate-900 shadow-[0_30px_60px_-28px_rgb(15_23_42/0.45),0_8px_20px_-12px_rgb(47_79_216/0.35)]">
          <header className="relative isolate overflow-hidden bg-linear-to-br from-[#3B5BEA] via-[#2F4FD8] to-[#1B2F8F] px-5 pt-6 pb-16 text-white">
            <div aria-hidden className="pointer-events-none absolute -top-20 -right-14 -z-10 size-52 rounded-full bg-white/10" />
            <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-10 -z-10 size-48 rounded-full bg-white/[0.07]" />
            <span aria-hidden className="absolute top-3 left-1/2 h-1.5 w-12 -translate-x-1/2 rounded-full bg-white/35" />
            <div className="flex items-start gap-3">
              {card.logo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={card.logo} alt="" className="size-12 shrink-0 rounded-2xl bg-white object-contain p-1.5 shadow-sm" />
                : <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15 text-lg font-extrabold ring-1 ring-white/25" aria-hidden>{(card.school || "S").slice(0, 1)}</span>}
              <div className="min-w-0 pt-0.5">
                <p className="text-[15px] leading-tight font-extrabold tracking-wide uppercase">{card.school || "School"}</p>
                {card.schoolLine && <p className="mt-1 text-[11px] leading-snug text-white/75">{card.schoolLine}</p>}
              </div>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold tracking-[0.14em] text-[#2F4FD8] shadow-sm">FACULTY PASS</span>
          </header>

          <div className="relative z-10 -mt-12 flex flex-col items-center px-5 text-center">
            <div className="grid size-28 place-items-center overflow-hidden rounded-[30%] bg-[#E0E7FF] shadow-[0_10px_24px_-10px_rgb(15_23_42/0.45)] ring-4 ring-white">
              {card.photo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={card.photo} alt={`Photo of ${card.name}`} className="size-full object-cover" />
                : <span className="text-4xl font-extrabold text-[#2F4FD8]" aria-hidden>{initials}</span>}
            </div>
            <h2 className="mt-3 text-[22px] leading-7 font-extrabold tracking-tight">{card.name}</h2>
            <p className="mt-0.5 text-sm font-semibold text-[#2F4FD8]">{[card.designation, card.subjects].filter(Boolean).join(" — ")}</p>
            {card.classTeacher && <p className="mt-1.5 inline-flex rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-xs font-semibold text-[#3730A3]">{card.classTeacher}</p>}
          </div>

          <dl className="mx-5 mt-5 grid grid-cols-2 gap-2 text-left">
            {([["Department", card.department, "text-slate-900", Building2], ["Blood group", card.bloodGroup, "text-red-600", Droplet], ["Mobile", card.mobile, "text-slate-900", Phone], ["Valid through", card.validThrough, "text-[#2F4FD8]", CalendarCheck]] as const).map(([k, v, tone, Icon]) =>
              <div key={k} className="min-w-0 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
                <dt className="flex items-center gap-1 text-[10.5px] font-semibold tracking-wide text-slate-500 uppercase"><Icon size={11} aria-hidden className="shrink-0" />{k}</dt>
                <dd className={`mt-0.5 truncate text-sm font-bold ${tone}`}>{v || "—"}</dd>
              </div>)}
          </dl>

          <div className="mx-5 mt-4 mb-5 flex items-center gap-3.5 rounded-2xl border border-dashed border-slate-300 bg-white p-3">
            <div className="grid size-24 shrink-0 place-items-center rounded-xl bg-white p-1.5 ring-1 ring-slate-200">
              {qr ? <span role="img" aria-label={`QR code for employee ID ${card.empId}`} className="block size-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qr }} />
                : <QrCode size={40} className="text-slate-300" aria-hidden />}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <div className="flex items-center justify-between gap-2"><p className="text-[10.5px] font-bold tracking-[0.14em] text-slate-500">EMPLOYEE ID</p>
                <Badge tone={card.status === "Active" ? "success" : "neutral"}>{card.status}</Badge></div>
              <p className="truncate text-2xl font-extrabold tracking-tight tabular-nums">{card.empId || "—"}</p>
              <p className="truncate font-mono text-[11px] text-slate-500">{card.empId ? card.token : <span className="font-sans whitespace-normal">The code appears once the office assigns an employee ID</span>}</p>
            </div>
          </div>
          <div aria-hidden className="h-2 bg-linear-to-r from-[#3B5BEA] via-[#7C3AED] to-[#1B2F8F]" />
        </article>
      </div>

      <div className="space-y-5">
        <Surface className="flex items-center gap-3 p-4">
          <IconTile icon={ShieldCheck} tone="success" size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">Digital credential • Verified by {card.school || "the school"}</p>
            <p className="text-xs text-on-surface-variant">From the record the school office keeps</p>
          </div>
          <Badge tone="brand">{card.empId || "FACULTY"}</Badge>
        </Surface>
        <Panel title="Using your ID" icon={IdCard} subtitle="Keep a copy on your phone or print it">
          <ul className="space-y-1">
            {([[Printer, "brand", "Print or save as PDF", "Prints just the card at its real size (54 mm wide)."], [Download, "success", "Download as an image", "A PNG of the card you can keep on your phone."],
              [Copy, "purple", "Copy the ID line", "Your name, employee ID, designation and school as text."]] as const).map(([Icon, tone, title, sub]) =>
              <li key={title} className="flex items-center gap-3 rounded-md px-1 py-2">
                <IconTile icon={Icon} tone={tone} size={36} />
                <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-on-surface-variant">{sub}</span></span>
              </li>)}
          </ul>
        </Panel>
        <Callout tone="neutral" icon={Info}>Issued by {card.school || "the school"}. This digital ID reflects the staff record kept by the school office. For corrections or a lost card, contact the school office.</Callout>
      </div>
    </div>
  </div>;
}

/** Rasterizes the card SVG to a PNG blob at `scale`. Throws when the browser cannot. */
function svgToPng(svg: string, scale: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => reject(new Error("timed out")), 5000);
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = (img.naturalWidth || 640) * scale; canvas.height = (img.naturalHeight || 1010) * scale;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no canvas");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((b) => { clearTimeout(timer); if (b) resolve(b); else reject(new Error("no image")); }, "image/png");
      } catch (e) { clearTimeout(timer); reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); reject(new Error("could not load")); };
    img.src = url;
  });
}

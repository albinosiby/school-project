"use client";
// Settings > Leave & Role Policies > Student attendance: set_config/attendance_policy. One school-wide minimum %, or
// optionally a minimum per grade (byGrade, keyed by the bare grade of `classes.grade`); a grade left empty uses the
// school minimum. mobileSync publishes both to school/mobile for the teacher and parent apps.
import { useMemo, useState } from "react";
import { runTransaction } from "firebase/firestore";
import { LoadingSkeleton, Button, Field, Input, useToast } from "@/components/ui";
import { db } from "@/lib/firebase";
import { compareGrades } from "@/lib/academicStreams";
import { attendanceByGrade, attendanceGradeKey, attendanceThresholdInput, minimumAttendance, type AttendancePolicy } from "@/lib/attendancePolicy";
import { useCollection } from "@/lib/useCollection";
import { schoolDoc, stamp } from "@/features/transport/shared";

type ClassRow = { id: string; grade?: string; deleted?: boolean };

export function AttendancePolicySettings() {
  const settings = useCollection<AttendancePolicy>("set_config");
  const classes = useCollection<ClassRow>("classes");
  if (settings.error) return <div role="alert"><p>Could not load attendance settings.</p><Button variant="outline" onClick={settings.reload}>Retry</Button></div>;
  if (!settings.ready || !classes.ready) return <LoadingSkeleton variant="form" label="Loading attendance settings…" />;
  return <AttendancePolicyForm policy={settings.rows.find((row) => row.id === "attendance_policy")} classes={classes.rows} />;
}

/** what the saved doc holds, in the form the conflict check compares */
const savedOf = (policy?: AttendancePolicy) => ({ minimumPercent: policy?.minimumPercent ?? null, byGrade: attendanceByGrade(policy?.byGrade) });
const sameByGrade = (a: Record<string, number>, b: Record<string, number>) =>
  JSON.stringify(Object.entries(a).sort(([x], [y]) => x.localeCompare(y))) === JSON.stringify(Object.entries(b).sort(([x], [y]) => x.localeCompare(y)));
const inputsOf = (byGrade: Record<string, number>) => Object.fromEntries(Object.entries(byGrade).map(([g, v]) => [g, String(v)]));

function AttendancePolicyForm({ policy, classes }: { policy?: AttendancePolicy; classes: ClassRow[] }) {
  const toast = useToast();
  const [original, setOriginal] = useState(() => savedOf(policy));
  const [input, setInput] = useState(String(minimumAttendance(original.minimumPercent)));
  const [perGrade, setPerGrade] = useState(Object.keys(original.byGrade).length > 0);
  const [gradeInputs, setGradeInputs] = useState<Record<string, string>>(() => inputsOf(original.byGrade));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);

  const grades = useMemo(() => {
    const set = new Set(classes.filter((c) => c.deleted !== true).map((c) => attendanceGradeKey(c.grade)).filter(Boolean));
    for (const g of Object.keys(original.byGrade)) set.add(g);
    return [...set].sort(compareGrades);
  }, [classes, original.byGrade]);

  const defaultValue = attendanceThresholdInput(input);
  /** the byGrade to save, or a message naming the first bad grade */
  const draftByGrade = (): Record<string, number> | string => {
    if (!perGrade) return {};
    const out: Record<string, number> = {};
    for (const g of grades) {
      const text = (gradeInputs[g] ?? "").trim();
      if (!text) continue;
      const value = attendanceThresholdInput(text);
      if (value === undefined) return `Grade ${g}: enter a percentage from 0 to 100.`;
      out[g] = value;
    }
    return out;
  };
  const draft = draftByGrade();
  const dirty = defaultValue !== original.minimumPercent || typeof draft === "string" || !sameByGrade(draft, original.byGrade);

  async function save() {
    if (saving) return;
    if (defaultValue === undefined) { setError("Enter a percentage from 0 to 100."); return; }
    if (typeof draft === "string") { setError(draft); return; }
    setSaving(true); setError(""); setConflict(false);
    try {
      const ref = schoolDoc("set_config", "attendance_policy");
      await runTransaction(db, async (tx) => {
        const current = await tx.get(ref);
        const now = savedOf(current.exists() ? (current.data() as AttendancePolicy) : undefined);
        if (now.minimumPercent !== original.minimumPercent || !sameByGrade(now.byGrade, original.byGrade)) {
          const cause = new Error("Attendance settings changed in another window. Reload the saved value before saving.");
          cause.name = "AttendancePolicyConflict";
          throw cause;
        }
        const patch = { minimumPercent: defaultValue, byGrade: draft, ...stamp() };
        if (current.exists()) tx.update(ref, patch); else tx.set(ref, { id: "attendance_policy", ...patch });
      });
      setOriginal({ minimumPercent: defaultValue, byGrade: draft });
      setInput(String(defaultValue)); setGradeInputs(inputsOf(draft)); setPerGrade(Object.keys(draft).length > 0);
      toast("Attendance settings saved");
    } catch (cause) {
      setConflict(cause instanceof Error && cause.name === "AttendancePolicyConflict");
      setError(cause instanceof Error ? cause.message : "Could not save attendance settings.");
    }
    finally { setSaving(false); }
  }

  const reload = () => {
    const saved = savedOf(policy);
    setOriginal(saved); setInput(String(minimumAttendance(saved.minimumPercent)));
    setGradeInputs(inputsOf(saved.byGrade)); setPerGrade(Object.keys(saved.byGrade).length > 0);
    setConflict(false); setError("");
  };

  return <div>
    <p className="text-sm text-on-surface-variant">Students below the minimum are flagged for follow-up in attendance warnings, report checks and the teacher and parent apps.</p>
    <div className="mt-4 max-w-sm"><Field label={perGrade ? "School minimum attendance (%)" : "Minimum attendance (%)"} error={error}
      hint={perGrade ? "Used by every grade left empty below." : "Enter 0–100. Applies to every grade."}>
      <Input type="number" min="0" max="100" step="any" inputMode="decimal" value={input} disabled={saving}
        onChange={(event) => { setInput(event.target.value); setError(""); }} />
    </Field></div>
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">Grades</legend>
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="radio" name="attendance-scope" checked={!perGrade} disabled={saving}
          onChange={() => { setPerGrade(false); setError(""); }} />Same for all grades</label>
        <label className="flex items-center gap-2"><input type="radio" name="attendance-scope" checked={perGrade} disabled={saving}
          onChange={() => { setPerGrade(true); setError(""); }} />Set for each grade</label>
      </div>
    </fieldset>
    {perGrade && (grades.length === 0
      ? <p className="mt-3 text-sm text-on-surface-variant">No grades yet. Add grades in Classes &amp; Sections first.</p>
      : <div className="mt-3 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
        {grades.map((g) => <Field key={g} label={`Grade ${g} (%)`}>
          <Input aria-label={`Grade ${g} minimum attendance (%)`} type="number" min="0" max="100" step="any" inputMode="decimal" disabled={saving}
            value={gradeInputs[g] ?? ""} placeholder={defaultValue === undefined ? "" : String(defaultValue)}
            onChange={(event) => { setGradeInputs({ ...gradeInputs, [g]: event.target.value }); setError(""); }} />
        </Field>)}
      </div>)}
    <div className="mt-4 flex flex-wrap gap-2">
      <Button disabled={saving || (original.minimumPercent !== null && !dirty && input.trim() !== "")} onClick={save}>{saving ? "Saving…" : "Save attendance settings"}</Button>
      {conflict && <Button variant="outline" disabled={saving} onClick={reload}>Reload saved value</Button>}
    </div>
  </div>;
}

"use client";
// Evidence for a conduct record: uploaded into the teacher's own behaviour folder, one folder per log
// (`schools/{sid}/behaviour/{staffId}/{logId}/…`, PNG / JPG / PDF up to 10 MB). The school's staff read it; the
// student's guardians only while the log is shared with them (storage.rules). The log keeps the name, URL and path.
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "@/lib/firebase";
import { currentSchoolId } from "@/lib/useCollection";
import { evidencePath, type Evidence } from "./logic";

const typeOf = (f: File) => f.type || (/\.pdf$/i.test(f.name) ? "application/pdf" : /\.png$/i.test(f.name) ? "image/png" : "image/jpeg");

export async function uploadEvidence(file: File, { staffId, logId }: { staffId: string; logId: string }): Promise<Evidence> {
  const sid = currentSchoolId();
  if (!sid || !staffId) throw new Error("Sign in to attach files.");
  const contentType = typeOf(file);
  const path = evidencePath(sid, staffId, logId, file.name);
  const r = ref(storage, path);
  await uploadBytes(r, file, { contentType });
  return { name: file.name, url: await getDownloadURL(r), path, contentType };
}

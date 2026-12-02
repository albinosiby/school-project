"use client";
// Lesson plan attachments (lesson_plans_bloc.dart → ChatMediaRepository.uploadMaterial(folder: 'lesson-plans')):
// Storage `schools/{sid}/lesson-plans/{uid}/mat_…` (storage.rules: the teacher's own folder, ≤ 15 MB, image/*,
// application/* or text/plain) and the FileRef the app stores in `ls_plans.attachments` ({name, size: "", kind: "file",
// url, path, contentType, bytes}).
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, storage } from "@/lib/firebase";
import { currentSchoolId } from "@/lib/useCollection";
import { contentTypeOf } from "../assignments/logic";
import type { FileRef } from "./logic";

const matId = () => `mat_${Date.now().toString(36)}${Math.floor(Math.random() * (1 << 20)).toString(36)}`;

export async function uploadPlanFile(file: File, fallbackUid = ""): Promise<FileRef> {
  const sid = currentSchoolId();
  const uid = auth.currentUser?.uid || fallbackUid;
  if (!sid || !uid) throw new Error("Sign in to attach files.");
  const contentType = contentTypeOf(file.name, file.type);
  const path = `schools/${sid}/lesson-plans/${uid}/${matId()}`;
  const r = ref(storage, path);
  await uploadBytes(r, file, { contentType });
  const url = await getDownloadURL(r);
  return { name: file.name, size: "", kind: "file", url, path, contentType, bytes: file.size };
}

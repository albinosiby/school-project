"use client";
// Uploads a chat attachment the way the teacher app's FirebaseChatMediaRepository.upload does: Storage
// `schools/{sid}/chat/{threadId}/att_…` (storage.rules: the thread's teacher or guardians, ≤ 15 MB, images, audio, PDF,
// Office, plain text) and returns the `attachment` map the message carries ({kind, name, bytes, url, path, contentType}).
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, storage } from "@/lib/firebase";
import { currentSchoolId } from "@/lib/useCollection";
import { attachmentId, attachmentKind, chatContentType, chatFileProblem, chatStoragePath, type ChatAttachment } from "./logic";

export async function uploadChatFile(threadId: string, file: File): Promise<ChatAttachment> {
  const sid = currentSchoolId();
  if (!sid || !auth.currentUser?.uid) throw new Error("Sign in to share files.");
  const problem = chatFileProblem(file);
  if (problem) throw new Error(problem);
  const contentType = chatContentType(file.name, file.type);
  const path = chatStoragePath(sid, threadId, attachmentId());
  const r = ref(storage, path);
  await uploadBytes(r, file, { contentType });
  const url = await getDownloadURL(r);
  return { kind: attachmentKind(contentType), name: file.name, bytes: file.size, url, path, contentType };
}

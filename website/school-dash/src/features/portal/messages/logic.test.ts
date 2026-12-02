import { describe, expect, it } from "vitest";
import {
  attachmentOf, chatContentType, chatFileProblem, chatMeetingDoc, chatMeetingErrors, chatMeetingReschedule, chatMessageDoc, chatStoragePath, meetingCard,
  messagePreview, normalizeMeetLink, outgoingMessages, sizeLabel, type ChatAttachment,
} from "./logic";
import type { ThreadDoc } from "../exams";

const thread: ThreadDoc = { id: "thr_s1_stf_1", studentId: "s1", classId: "cls_10B", studentName: "Aarav", parentUids: ["uid_p1"], guardian: "Rahul", teacherId: "stf_1", teacher: "Anita" };
const photo: ChatAttachment = { kind: "image", name: "board.jpg", bytes: 2048, url: "https://f/x", path: "schools/s/chat/t/att_1", contentType: "image/jpeg" };
const pdf: ChatAttachment = { kind: "file", name: "plan.pdf", bytes: 3 * 1024 * 1024, url: "https://f/y", path: "schools/s/chat/t/att_2", contentType: "application/pdf" };

describe("chat attachments", () => {
  it("types files by extension like the app and checks them against storage.rules", () => {
    expect(chatContentType("Report.PDF")).toBe("application/pdf");
    expect(chatContentType("photo.heic")).toBe("image/heic");
    expect(chatContentType("notes.docx")).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(chatContentType("clip", "image/png")).toBe("image/png");
    expect(chatFileProblem({ name: "a.pdf", size: 10 })).toBe("");
    expect(chatFileProblem({ name: "a.pdf", size: 0 })).toBe("a.pdf is empty.");
    expect(chatFileProblem({ name: "big.jpg", size: 16 * 1024 * 1024 })).toBe("big.jpg is larger than 15 MB.");
    expect(chatFileProblem({ name: "run.exe", size: 10, type: "application/x-msdownload" })).toMatch(/only photos, PDFs/);
    expect(chatFileProblem({ name: "movie.mp4", size: 10, type: "video/mp4" })).toMatch(/only photos/);
    expect(chatStoragePath("sch", "thr_1", "att_9")).toBe("schools/sch/chat/thr_1/att_9");
    expect(sizeLabel(0)).toBe("");
    expect(sizeLabel(1500)).toBe("2 KB");
    expect(sizeLabel(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("sends the text with the first file and one message per further file", () => {
    expect(outgoingMessages("  ", [])).toEqual([]);
    expect(outgoingMessages("Hi", [])).toEqual([{ text: "Hi" }]);
    expect(outgoingMessages("See these", [photo, pdf])).toEqual([{ text: "See these", attachment: photo }, { text: "", attachment: pdf }]);
  });

  it("builds a teacher message with the thread's ids and only the extras given", () => {
    expect(chatMessageDoc(thread, "uid_t", "Anita", " Hello ", "2026-11-27T10:00:00.000Z")).toEqual({
      threadId: "thr_s1_stf_1", studentId: "s1", teacherId: "stf_1", parentUids: ["uid_p1"], from: "teacher", uid: "uid_t", name: "Anita", text: "Hello", at: "2026-11-27T10:00:00.000Z",
    });
    expect(chatMessageDoc(thread, "uid_t", "Anita", "", "t", { attachment: pdf })).toMatchObject({ text: "", attachment: pdf });
  });

  it("previews messages like the push body and reads only uploaded attachments", () => {
    expect(messagePreview({ text: "Hi  there" })).toBe("Hi there");
    expect(messagePreview({ text: "", attachment: photo })).toBe("📷 Photo");
    expect(messagePreview({ text: "Look", attachment: pdf })).toBe("📎 plan.pdf · Look");
    expect(messagePreview({ text: "📅 Meeting scheduled", meeting: {} as never })).toBe("📅 Meeting scheduled");
    expect(attachmentOf({ attachment: { name: "x", kind: "file" } })).toBeUndefined();
    expect(attachmentOf({ attachment: { name: "v.m4a", url: "https://a", contentType: "audio/mp4" } })).toMatchObject({ kind: "audio", bytes: 0 });
  });
});

describe("chat meetings", () => {
  const now = new Date(2026, 10, 27, 12, 0);
  it("normalizes Google Meet links", () => {
    expect(normalizeMeetLink("meet.google.com/ABC-defg-HIJ?authuser=0")).toBe("https://meet.google.com/abc-defg-hij");
    expect(normalizeMeetLink("https://meet.google.com/lookup/xyz_1")).toBe("https://meet.google.com/lookup/xyz_1");
    expect(normalizeMeetLink("https://zoom.us/j/1")).toBeNull();
  });

  it("validates the schedule form", () => {
    expect(chatMeetingErrors({ threadId: "", date: "", time: "", link: "", note: "" }, now)).toEqual({
      threadId: "Choose a conversation", date: "Choose a date", time: "Choose a time", link: "Paste the Google Meet link",
    });
    expect(chatMeetingErrors({ threadId: "t", date: "2026-11-27", time: "11:00", link: "https://zoom.us/x", note: "" }, now)).toEqual({
      time: "Choose a time in the future", link: "Use a Google Meet link like https://meet.google.com/abc-defg-hij",
    });
    expect(chatMeetingErrors({ threadId: "t", date: "2026-11-28", time: "16:00", link: "meet.google.com/abc-defg-hij", note: "" }, now)).toEqual({});
  });

  it("builds the msg_meetings doc from the thread (meetingMatchesThread) and restarts reminders on a new time", () => {
    const doc = chatMeetingDoc(thread, { date: "2026-11-28", time: "16:00", link: "meet.google.com/abc-defg-hij", note: " Marks " }, { uid: "uid_t", now: "N" });
    expect(doc).toEqual({
      threadId: "thr_s1_stf_1", studentId: "s1", studentName: "Aarav", parentUids: ["uid_p1"], teacher: "Anita", guardian: "Rahul", teacherId: "stf_1",
      date: "2026-11-28", time: "16:00", startsAt: new Date(2026, 10, 28, 16, 0).toISOString(), link: "https://meet.google.com/abc-defg-hij", note: "Marks",
      status: "scheduled", createdAt: "N", createdBy: "uid_t", reminders: {},
    });
    const saved = { ...doc, id: "msm_1" };
    expect(chatMeetingReschedule(saved, { date: "2026-11-28", time: "16:00", link: doc.link, note: "x" })).not.toHaveProperty("reminders");
    expect(chatMeetingReschedule(saved, { date: "2026-11-29", time: "16:00", link: doc.link, note: "" })).toMatchObject({ date: "2026-11-29", reminders: {}, status: "scheduled" });
    expect(meetingCard("msm_1", { ...saved, status: "cancelled" }, "U")).toEqual({
      id: "msm_1", threadId: "thr_s1_stf_1", date: "2026-11-28", time: "16:00", link: doc.link, note: "Marks", status: "cancelled", createdAt: "N", updatedAt: "U",
    });
  });
});

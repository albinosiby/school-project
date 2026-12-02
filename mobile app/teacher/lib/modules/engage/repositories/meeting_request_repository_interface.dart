import '../models/meeting_request_models.dart';

/// Parent meeting requests addressed to the signed-in teacher (`ptm_requests`, contract §13.7a).
abstract class IMeetingRequestRepository {
  /// Stale-while-revalidate: the cached requests right away, then the list again after every change
  /// (the Firestore listener refreshing the cache, or the teacher's own writes).
  Stream<List<MeetingRequest>> watchAll();

  /// Schedules a Requested meeting or reschedules a Scheduled one. Throws [AppException] when [draft] is invalid.
  Future<void> schedule(String id, ScheduleDraft draft);

  /// Declines a Requested meeting with a reason for the parent (1–500 characters).
  Future<void> decline(String id, String reason);

  /// Cancels a Scheduled meeting with a reason for the parent (1–500 characters).
  Future<void> cancel(String id, String reason);

  /// Marks a Scheduled meeting done, with optional notes shared with the parent (≤ 2000 characters).
  Future<void> complete(String id, {String minutes = ''});

  /// Sets up a meeting with a student's parents without a request (created already Scheduled; the server tells the
  /// guardians). Throws [AppException] when [draft] is invalid or the student is not in one of the teacher's classes.
  Future<void> create(NewMeetingDraft draft);
}

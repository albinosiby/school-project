import '../models/ptm_models.dart';

/// Parent-teacher meeting requests of a child (data contract §13.7a, `ptm_requests`).
abstract class IPtmRepository {
  /// Cache-first: the child's meetings (every status) and the teachers a request can go to. Writes push fresh data
  /// through this stream.
  Stream<PtmData> watchMeetings(String childId);

  /// Sends a request (status Requested) to one of the child's teachers. [mode] is the parent's preference;
  /// [preferred] is optional free text ("Weekday after 3 pm").
  Future<Meeting> request({
    required String childId,
    required String teacherId,
    required MeetingMode mode,
    required String agenda,
    String? preferred,
  });

  /// Cancels a Requested or Scheduled meeting (`cancelledBy: "parent"`).
  Future<void> cancel({required String childId, required String meetingId});

  /// Records the "Join Google Meet" tap (`joinedAt`). Never throws.
  Future<void> recordJoin({required String childId, required String meetingId});
}

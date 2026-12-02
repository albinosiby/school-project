import 'package:equatable/equatable.dart';
import '../models/meeting_request_models.dart';

sealed class MeetingRequestsEvent extends Equatable {
  const MeetingRequestsEvent();
  @override
  List<Object?> get props => [];
}

/// Starts listening: cached requests first, then every refresh.
class MeetingRequestsStarted extends MeetingRequestsEvent {
  const MeetingRequestsStarted();
}

/// Schedule a new request or reschedule a scheduled meeting.
class MeetingRequestScheduled extends MeetingRequestsEvent {
  const MeetingRequestScheduled(this.id, this.draft);
  final String id;
  final ScheduleDraft draft;
  @override
  List<Object?> get props => [id, draft];
}

class MeetingRequestDeclined extends MeetingRequestsEvent {
  const MeetingRequestDeclined(this.id, this.reason);
  final String id, reason;
  @override
  List<Object?> get props => [id, reason];
}

class MeetingRequestCancelled extends MeetingRequestsEvent {
  const MeetingRequestCancelled(this.id, this.reason);
  final String id, reason;
  @override
  List<Object?> get props => [id, reason];
}

/// Mark a scheduled meeting done, with optional notes for the parent.
class MeetingRequestCompleted extends MeetingRequestsEvent {
  const MeetingRequestCompleted(this.id, {this.minutes = ''});
  final String id, minutes;
  @override
  List<Object?> get props => [id, minutes];
}

/// Set up a meeting with a student's parents without a request (the Meetings FAB).
class MeetingCreated extends MeetingRequestsEvent {
  const MeetingCreated(this.draft);
  final NewMeetingDraft draft;
  @override
  List<Object?> get props => [draft];
}

import 'package:equatable/equatable.dart';
import '../models/meeting_request_models.dart';
import 'engage_notice.dart';

class MeetingRequestsState extends Equatable implements NoticeState {
  const MeetingRequestsState({this.status = EngageStatus.initial, this.requests = const [], this.notice, this.error});
  final EngageStatus status;
  final List<MeetingRequest> requests;
  @override
  final Notice? notice;
  final String? error;

  List<MeetingRequest> _in(MeetingSection s, DateTime now) => [
    for (final r in requests)
      if (r.sectionAt(now) == s) r,
  ];

  /// New requests, oldest first (the parent who has waited longest on top).
  List<MeetingRequest> pending([DateTime? now]) =>
      _in(MeetingSection.requests, now ?? DateTime.now())
        ..sort((a, b) => (a.requestedAt ?? DateTime(0)).compareTo(b.requestedAt ?? DateTime(0)));

  /// Scheduled meetings that have not ended, soonest first.
  List<MeetingRequest> upcoming([DateTime? now]) =>
      _in(MeetingSection.upcoming, now ?? DateTime.now())..sort((a, b) => a.startAt!.compareTo(b.startAt!));

  /// Done, declined, cancelled and scheduled meetings whose time has passed, latest first.
  List<MeetingRequest> past([DateTime? now]) {
    DateTime key(MeetingRequest r) => r.startAt ?? r.requestedAt ?? DateTime(0);
    return _in(MeetingSection.past, now ?? DateTime.now())..sort((a, b) => key(b).compareTo(key(a)));
  }

  MeetingRequest? byId(String id) => requests.where((r) => r.id == id).firstOrNull;

  MeetingRequestsState copyWith({
    EngageStatus? status,
    List<MeetingRequest>? requests,
    Notice? notice,
    String? error,
  }) => MeetingRequestsState(
    status: status ?? this.status,
    requests: requests ?? this.requests,
    notice: notice ?? this.notice,
    error: error,
  );

  @override
  List<Object?> get props => [status, requests, notice, error];
}

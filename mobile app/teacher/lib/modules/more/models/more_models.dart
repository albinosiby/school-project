import 'package:equatable/equatable.dart';

/// Read-only counts shown on the More hub (Teaching Pulse + module badges).
class MoreSummary extends Equatable {
  const MoreSummary({this.activePlans = 0, this.draftPlans = 0, this.upcomingTests = 0, this.openTasks = 0, this.unreadMessages = 0,
      this.todayClasses = 0, this.nextClass = '', this.leaveBadge = '', this.meetingBadge = '', this.dutyBadge = '', this.nextLive = '',
      this.meetingRequests = 0, this.studentLeaves = 0});
  final int activePlans, draftPlans, upcomingTests, openTasks, unreadMessages, todayClasses;
  /// New parent meeting requests waiting for the teacher (`ptm_requests` with status Requested).
  final int meetingRequests;
  /// Students' leave requests waiting for the class teacher's decision.
  final int studentLeaves;
  final String nextClass, leaveBadge, meetingBadge, dutyBadge, nextLive;

  factory MoreSummary.fromJson(Map<String, dynamic> j) {
    int i(String k) => (j[k] as num?)?.toInt() ?? 0;
    return MoreSummary(
      activePlans: i('activePlans'), draftPlans: i('draftPlans'), upcomingTests: i('upcomingTests'),
      openTasks: i('openTasks'), unreadMessages: i('unreadMessages'),
      todayClasses: i('todayClasses'), nextClass: '${j['nextClass'] ?? ''}', leaveBadge: '${j['leaveBadge'] ?? ''}',
      meetingBadge: '${j['meetingBadge'] ?? ''}', dutyBadge: '${j['dutyBadge'] ?? ''}', nextLive: '${j['nextLive'] ?? ''}',
      meetingRequests: i('meetingRequests'),
      studentLeaves: i('studentLeaves'),
    );
  }
  Map<String, dynamic> toJson() => {
        'activePlans': activePlans, 'draftPlans': draftPlans, 'upcomingTests': upcomingTests,
        'openTasks': openTasks, 'unreadMessages': unreadMessages,
        'todayClasses': todayClasses, 'nextClass': nextClass, 'leaveBadge': leaveBadge, 'meetingBadge': meetingBadge, 'dutyBadge': dutyBadge, 'nextLive': nextLive,
        'meetingRequests': meetingRequests,
        'studentLeaves': studentLeaves,
      };
  MoreSummary copyWith({int? openTasks, int? unreadMessages}) =>
      MoreSummary.fromJson({...toJson(), 'openTasks': ?openTasks, 'unreadMessages': ?unreadMessages});

  @override
  List<Object?> get props => [activePlans, draftPlans, upcomingTests, openTasks, unreadMessages, todayClasses, nextClass, leaveBadge, meetingBadge, dutyBadge, nextLive, meetingRequests, studentLeaves];
}

import 'package:equatable/equatable.dart';

/// Filter group of a notification (the chips of the notification centre).
enum NotificationCategory { academic, attendance, fees, messages, transport, school }

extension NotificationCategoryX on NotificationCategory {
  String get label => switch (this) {
    NotificationCategory.academic => 'Academic',
    NotificationCategory.attendance => 'Attendance',
    NotificationCategory.fees => 'Fees',
    NotificationCategory.messages => 'Messages',
    NotificationCategory.transport => 'Transport',
    NotificationCategory.school => 'School',
  };
}

/// Category and the coloured label of a `par_notifications` row's `type` (every type the Cloud Functions send to
/// parents: parent.js, appMessaging.js, classShare.js, classReminders.js, chatMeetings.js, onlineTests.js,
/// homeworkSchedule.js, examPublication.js, examEvents.js, eventReminders.js, transport.js). [title] refines a few
/// (an urgent circular, a payment received).
({NotificationCategory category, String label}) notificationKind(String type, {String title = ''}) {
  final t = title.toLowerCase();
  return switch (type) {
    'homework' => (category: NotificationCategory.academic, label: 'Homework'),
    'exam' => (category: NotificationCategory.academic, label: 'Exam'),
    'results' => (category: NotificationCategory.academic, label: 'Results'),
    'test' => (category: NotificationCategory.academic, label: 'Online Test'),
    'resource' => (category: NotificationCategory.academic, label: 'Class Resource'),
    'live' => (category: NotificationCategory.academic, label: 'Live Class'),
    'lesson' => (category: NotificationCategory.academic, label: 'Lesson'),
    'assignment' => (category: NotificationCategory.academic, label: 'Assignment'),
    'behaviour' => (category: NotificationCategory.academic, label: 'Behaviour'),
    'attendance' => (
      category: NotificationCategory.attendance,
      label: t.contains('late') ? 'Late Arrival' : (t.contains('absen') ? 'Absence Alert' : 'Attendance'),
    ),
    'leave' => (category: NotificationCategory.attendance, label: 'Leave'),
    'fees' => (
      category: NotificationCategory.fees,
      label: t.contains('received') ? 'Payment' : (t.contains('reminder') || t.contains('due') ? 'Fee Reminder' : 'Fees'),
    ),
    'message' || 'chat' => (category: NotificationCategory.messages, label: 'Teacher Message'),
    'meeting' => (category: NotificationCategory.messages, label: 'Teacher Meeting'),
    'transport' => (category: NotificationCategory.transport, label: 'School Bus'),
    'notice' || 'circular' => (
      category: NotificationCategory.school,
      label: t.startsWith('urgent') ? 'Urgent Circular' : 'Circular',
    ),
    'ptm' => (category: NotificationCategory.school, label: 'Parent-Teacher Meeting'),
    'event' => (category: NotificationCategory.school, label: 'School Event'),
    'documents' => (category: NotificationCategory.school, label: 'Document Request'),
    'certificate' => (category: NotificationCategory.school, label: 'Certificate'),
    _ => (category: NotificationCategory.school, label: 'School Update'),
  };
}

/// Filter chips of the notification centre: All, New (unread), then the categories.
enum NotificationFilter { all, unread, academic, attendance, fees, messages, transport, school }

extension NotificationFilterX on NotificationFilter {
  String get label => switch (this) {
    NotificationFilter.all => 'All',
    NotificationFilter.unread => 'New',
    NotificationFilter.academic => 'Academic',
    NotificationFilter.attendance => 'Attendance',
    NotificationFilter.fees => 'Fees',
    NotificationFilter.messages => 'Messages',
    NotificationFilter.transport => 'Transport',
    NotificationFilter.school => 'School',
  };

  /// The category of a category chip (null for All / New).
  NotificationCategory? get category => switch (this) {
    NotificationFilter.all || NotificationFilter.unread => null,
    NotificationFilter.academic => NotificationCategory.academic,
    NotificationFilter.attendance => NotificationCategory.attendance,
    NotificationFilter.fees => NotificationCategory.fees,
    NotificationFilter.messages => NotificationCategory.messages,
    NotificationFilter.transport => NotificationCategory.transport,
    NotificationFilter.school => NotificationCategory.school,
  };

  bool matches(AppNotification n) => switch (this) {
    NotificationFilter.all => true,
    NotificationFilter.unread => !n.read,
    _ => n.category == category,
  };
}

/// One entry of the guardian's notification centre (a `par_notifications` row). School notices carry [noticeId];
/// tapping one opens the circular.
class AppNotification extends Equatable {
  const AppNotification({
    required this.id,
    required this.title,
    required this.time,
    this.type = '',
    this.summary,
    this.body = '',
    this.from,
    this.childLabel,
    this.reference,
    this.actionLabel,
    this.actionRoute,
    this.noticeId,
    this.requiresAck = false,
    this.acknowledged = false,
    this.read = false,
  });

  final String id, title, body;

  /// The row's `type` (homework, fees, notice…).
  final String type;
  final DateTime time;
  final String? summary, from, childLabel, reference;

  /// The row's `route` (a parent app location) and the label of the button that opens it.
  final String? actionLabel, actionRoute;
  final String? noticeId;
  final bool requiresAck, acknowledged, read;

  NotificationCategory get category => notificationKind(type, title: title).category;

  /// The coloured type label under a row ("Homework", "Circular"…).
  String get tag => notificationKind(type, title: title).label;

  bool get needsAction => requiresAck && !acknowledged;

  AppNotification copyWith({bool? read, bool? acknowledged}) => AppNotification(
    id: id,
    type: type,
    title: title,
    time: time,
    summary: summary,
    body: body,
    from: from,
    childLabel: childLabel,
    reference: reference,
    actionLabel: actionLabel,
    actionRoute: actionRoute,
    noticeId: noticeId,
    requiresAck: requiresAck,
    acknowledged: acknowledged ?? this.acknowledged,
    read: read ?? this.read,
  );

  @override
  List<Object?> get props => [
    id,
    type,
    title,
    time,
    summary,
    body,
    from,
    childLabel,
    reference,
    actionLabel,
    actionRoute,
    noticeId,
    requiresAck,
    acknowledged,
    read,
  ];
}

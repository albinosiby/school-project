import 'package:equatable/equatable.dart';

enum NoticeCategory { general, event, holiday, exam, urgent }

extension NoticeCategoryX on NoticeCategory {
  String get label => switch (this) {
    NoticeCategory.general => 'General',
    NoticeCategory.event => 'Event',
    NoticeCategory.holiday => 'Holiday',
    NoticeCategory.exam => 'Exam',
    NoticeCategory.urgent => 'Urgent',
  };
}

/// A school circular (`com_notices` the parent may read, or the parent's notification row of a targeted notice).
class Notice extends Equatable {
  const Notice({
    required this.id,
    required this.title,
    required this.body,
    required this.date,
    required this.from,
    this.category = NoticeCategory.general,
    this.requiresAck = false,
    this.acknowledged = false,
    this.read = true,
    this.pinned = false,
    this.office = '',
    this.audience = '',
    this.attachment,
    this.attachmentSize = '',
    this.ackAt,
    this.deliveredOnly = false,
  });
  final String id, title, body, from;
  final DateTime date;
  final NoticeCategory category;
  final bool requiresAck, acknowledged;

  /// Opened by this guardian (its notification row is read). True when there is nothing to mark.
  final bool read;

  /// Pinned by the school office.
  final bool pinned;

  /// The admin web's category label ("Academic", "Holidays"…), empty for demo notices.
  final String office;

  /// Who it is addressed to ("All Parents", "Grade 10-B"…).
  final String audience;

  /// Attachment file name and size label, when the office attached one.
  final String? attachment;
  final String attachmentSize;
  final DateTime? ackAt;

  /// Only known from the guardian's notification row (a notice for selected classes or people): no acknowledgement.
  final bool deliveredOnly;

  bool get needsAction => requiresAck && !acknowledged;
  bool get urgent => category == NoticeCategory.urgent;

  /// Teacher-app grouping: Academic | Admin | Events | General.
  String get group {
    final l = office.toLowerCase();
    if (l.isNotEmpty) {
      if (l.contains('event') || l.contains('sport')) return 'Events';
      if (l.contains('academic') || l.contains('exam') || l.contains('result')) return 'Academic';
      if (RegExp('staff|holiday|fee|campus|transport|admin').hasMatch(l)) return 'Admin';
      return 'General';
    }
    return switch (category) {
      NoticeCategory.exam => 'Academic',
      NoticeCategory.event => 'Events',
      NoticeCategory.holiday => 'Admin',
      _ => 'General',
    };
  }

  /// Label of [group] for parents.
  String get groupLabel => labelOf(group);

  static String labelOf(String group) => switch (group) {
    'Admin' => 'School Office',
    'Events' => 'Events & Sports',
    final g => g,
  };

  /// `CIR-{year}-{last 4 of the id}`, as the admin web and the teacher app label a notice.
  String get ref {
    final tail = id.replaceAll(RegExp('[^A-Za-z0-9]'), '');
    return 'CIR-${date.year}-${tail.substring(tail.length < 4 ? 0 : tail.length - 4).toUpperCase()}';
  }

  Notice copyWith({bool? read, bool? acknowledged, DateTime? ackAt}) => Notice(
    id: id,
    title: title,
    body: body,
    date: date,
    from: from,
    category: category,
    requiresAck: requiresAck,
    acknowledged: acknowledged ?? this.acknowledged,
    read: read ?? this.read,
    pinned: pinned,
    office: office,
    audience: audience,
    attachment: attachment,
    attachmentSize: attachmentSize,
    ackAt: ackAt ?? this.ackAt,
    deliveredOnly: deliveredOnly,
  );

  Notice acknowledge() => copyWith(acknowledged: true, read: true);

  @override
  List<Object?> get props => [
    id,
    title,
    body,
    date,
    from,
    category,
    requiresAck,
    acknowledged,
    read,
    pinned,
    office,
    audience,
    attachment,
    attachmentSize,
    ackAt,
    deliveredOnly,
  ];
}

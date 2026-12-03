import 'package:equatable/equatable.dart';
import '../../../utils/helpers/clock.dart';

/// Task statuses (DATA_CONTRACT §18). The assignee moves Open → In progress → Done; only the office cancels.
class TaskStatus {
  TaskStatus._();
  static const open = 'Open';
  static const inProgress = 'In progress';
  static const done = 'Done';
  static const cancelled = 'Cancelled';
}

/// Longest completion note the rules accept.
const kTaskNoteMax = 500;

/// A `stf_tasks/{id}` row assigned to the signed-in staff member by the principal or the office (DATA_CONTRACT §18).
class StaffTask extends Equatable {
  const StaffTask({
    required this.id,
    required this.title,
    this.details = '',
    this.location = '',
    this.priority = 'Normal',
    this.dueDate = '',
    this.dueTime,
    this.assigneeStaffId = '',
    this.assigneeName = '',
    this.assigneeDesignation = '',
    this.status = TaskStatus.open,
    this.createdAt = '',
    this.createdByName = '',
    this.startedAt,
    this.doneAt,
    this.doneNote,
    this.cancelledAt,
    this.cancelReason,
    this.updatedAt = '',
  });

  final String id, title, details, location, priority, dueDate, assigneeStaffId, assigneeName, assigneeDesignation, status, createdAt, createdByName, updatedAt;
  final String? dueTime, startedAt, doneAt, doneNote, cancelledAt, cancelReason;

  bool get isOpen => status == TaskStatus.open;
  bool get isInProgress => status == TaskStatus.inProgress;
  bool get isDone => status == TaskStatus.done;
  bool get isCancelled => status == TaskStatus.cancelled;

  /// Open or In progress: still the assignee's to do.
  bool get isActive => isOpen || isInProgress;
  bool get canStart => isOpen;
  bool get canComplete => isActive;

  /// The local due moment: the due date at [dueTime], or the end of the due day when no time is set.
  DateTime? get due {
    final d = DateTime.tryParse(dueDate);
    if (d == null) return null;
    final m = minutesOf(dueTime);
    return m == null ? DateTime(d.year, d.month, d.day, 23, 59, 59) : DateTime(d.year, d.month, d.day, m ~/ 60, m % 60);
  }

  /// An active task past its due moment.
  bool isOverdue(DateTime now) {
    final d = due;
    return isActive && d != null && d.isBefore(now);
  }

  /// "Fri, 4 Dec · 10:30 AM" (or just the day).
  String get dueLabel {
    if (dueDate.isEmpty) return 'No due date';
    final t = (dueTime ?? '').isEmpty ? '' : ' · ${clock24(dueTime)}';
    return '${fmtIsoDay(dueDate)}$t';
  }

  /// When the task last finished (Done or Cancelled), for ordering the history.
  String get closedAt => doneAt ?? cancelledAt ?? updatedAt;

  factory StaffTask.fromJson(Map<String, dynamic> j, {String? id}) {
    String? opt(String k) {
      final v = j[k];
      return v == null || '$v'.isEmpty ? null : '$v';
    }

    return StaffTask(
      id: id ?? '${j['id'] ?? ''}',
      title: '${j['title'] ?? ''}',
      details: '${j['details'] ?? ''}',
      location: '${j['location'] ?? ''}',
      priority: '${j['priority'] ?? 'Normal'}',
      dueDate: '${j['dueDate'] ?? ''}',
      dueTime: opt('dueTime'),
      assigneeStaffId: '${j['assigneeStaffId'] ?? ''}',
      assigneeName: '${j['assigneeName'] ?? ''}',
      assigneeDesignation: '${j['assigneeDesignation'] ?? ''}',
      status: '${j['status'] ?? TaskStatus.open}',
      createdAt: '${j['createdAt'] ?? ''}',
      createdByName: '${j['createdByName'] ?? ''}',
      startedAt: opt('startedAt'),
      doneAt: opt('doneAt'),
      doneNote: opt('doneNote'),
      cancelledAt: opt('cancelledAt'),
      cancelReason: opt('cancelReason'),
      updatedAt: '${j['updatedAt'] ?? ''}',
    );
  }

  @override
  List<Object?> get props => [
    id, title, details, location, priority, dueDate, dueTime, assigneeStaffId, assigneeName, assigneeDesignation, status,
    createdAt, createdByName, startedAt, doneAt, doneNote, cancelledAt, cancelReason, updatedAt,
  ];
}

/// Open / In progress first, by due date and time (earliest first); then Done / Cancelled, most recently closed first.
int taskOrder(StaffTask a, StaffTask b) {
  if (a.isActive != b.isActive) return a.isActive ? -1 : 1;
  if (a.isActive) {
    final c = a.dueDate.compareTo(b.dueDate);
    if (c != 0) return c;
    final t = (a.dueTime ?? '99:99').compareTo(b.dueTime ?? '99:99');
    return t != 0 ? t : a.createdAt.compareTo(b.createdAt);
  }
  return b.closedAt.compareTo(a.closedAt);
}

/// The assignee's **Start** write: exactly the keys the rules let them change (Open → In progress).
Map<String, dynamic> startTaskPatch({required String uid, required String at}) => {
  'status': TaskStatus.inProgress,
  'startedAt': at,
  'updatedAt': at,
  'updatedBy': uid,
};

/// The assignee's **Mark done** write (Open / In progress → Done); `doneNote` only when a note was written.
Map<String, dynamic> doneTaskPatch({required String uid, required String at, String note = ''}) {
  final n = note.trim();
  return {
    'status': TaskStatus.done,
    'doneAt': at,
    if (n.isNotEmpty) 'doneNote': n.length > kTaskNoteMax ? n.substring(0, kTaskNoteMax) : n,
    'updatedAt': at,
    'updatedBy': uid,
  };
}

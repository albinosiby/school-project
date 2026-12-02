import 'package:equatable/equatable.dart';
import '../../auth/models/auth_models.dart';

/// A published `com_notices` row (contract 14.6 / staff portal notices).
class Notice extends Equatable {
  const Notice({
    required this.id,
    required this.title,
    this.body = '',
    this.category = '',
    this.audience = '',
    this.author = '',
    this.sentAt,
    this.urgent = false,
    this.pinned = false,
    this.targetStaffIds = const [],
  });
  final String id, title, body, category, audience, author;
  final DateTime? sentAt;
  final bool urgent, pinned;
  final List<String> targetStaffIds;

  /// Office staff see notices whose audience mentions staff, all or everyone (not "All Parents"), or that name them as
  /// a target; bus helpers also see transport notices (contract 14.6).
  bool visibleTo(StaffRole role, {String staffId = ''}) {
    if (staffId.isNotEmpty && targetStaffIds.contains(staffId)) return true;
    final a = audience.toLowerCase();
    if (RegExp(r'\bstaff\b').hasMatch(a)) return true;
    if (role == StaffRole.helper && RegExp(r'\b(transport|bus|buses|drivers?|helpers?|routes?)\b').hasMatch(a)) return true;
    return RegExp(r'\b(all|everyone|whole)\b').hasMatch(a) && !RegExp(r'\b(parents?|students?|teachers?|grades?|classes)\b').hasMatch(a);
  }

  factory Notice.fromJson(Map<String, dynamic> j, {String? id}) => Notice(
    id: id ?? '${j['id'] ?? ''}',
    title: '${j['title'] ?? ''}',
    body: '${j['body'] ?? ''}',
    category: '${j['category'] ?? ''}',
    audience: '${j['audience'] ?? ''}',
    author: '${j['author'] ?? ''}',
    sentAt: DateTime.tryParse('${j['sentAt'] ?? ''}')?.toLocal(),
    urgent: j['urgent'] == true,
    pinned: j['pinned'] == true,
    targetStaffIds: [for (final s in (j['targetStaffIds'] as List? ?? const [])) '$s'],
  );

  @override
  List<Object?> get props => [id, title, body, category, audience, author, sentAt, urgent, pinned, targetStaffIds];
}

/// Pinned first, then newest first.
int noticeOrder(Notice a, Notice b) {
  if (a.pinned != b.pinned) return a.pinned ? -1 : 1;
  return (b.sentAt ?? DateTime(0)).compareTo(a.sentAt ?? DateTime(0));
}

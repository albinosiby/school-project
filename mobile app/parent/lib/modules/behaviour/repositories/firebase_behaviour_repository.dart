import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../models/behaviour_models.dart';
import 'behaviour_repository_interface.dart';

/// `par_behaviour/{logId}`: conduct records a teacher shared with the guardians (data contract 13.12). The server copies
/// a teacher's log here when "Notify parent" is on and removes it when the log is deleted or taken back.
///
/// Firestore's offline cache makes the listener cache-first: the cached copy at once, the server copy when it arrives.
class FirebaseBehaviourRepository implements IBehaviourRepository {
  FirebaseBehaviourRepository(this._session);
  final ParentSession _session;

  @override
  Stream<BehaviourReport> watchReport(String childId) => _session.whenReady(
    () => _session.col('par_behaviour').where('studentId', isEqualTo: childId).snapshots().map((q) {
      final entries = [for (final d in q.docs) fromDoc(d.id, d.data())]..sort((a, b) => b.at.compareTo(a.at));
      return BehaviourReport(childId: childId, entries: entries, remarks: const [], rank: 0, percentile: '');
    }),
  );

  /// Shared records carry no acknowledgement; parents reply to the teacher in Messages.
  @override
  Future<void> acknowledge(String childId, String entryId, {String? note}) async =>
      throw AppException(message: 'Reply to the teacher in Messages.');

  static const _kindLabel = {'praise': 'Praise', 'flag': 'Guidance note', 'note': 'Pastoral note'};

  static ConductEntry fromDoc(String id, Json d) {
    final kind = '${d['kind'] ?? 'note'}';
    final praise = kind == 'praise';
    final context = '${d['context'] ?? ''}'.trim();
    final ev = d['evidence'] is Map ? Map<String, dynamic>.from(d['evidence'] as Map) : null;
    final url = '${ev?['url'] ?? ''}';
    return ConductEntry(
      id: id,
      childId: '${d['studentId'] ?? ''}',
      title: '${d['badge'] ?? ''}'.trim().isEmpty ? (_kindLabel[kind] ?? 'Note') : '${d['badge']}'.trim(),
      badge: _kindLabel[kind] ?? 'Note',
      kind: praise ? ConductKind.praise : ConductKind.guidance,
      category: praise ? ConductCategory.academic : ConductCategory.conduct,
      teacher: '${d['teacher'] ?? ''}'.trim().isEmpty ? 'Teacher' : '${d['teacher']}'.trim(),
      at: (parseTime(d['at']) ?? parseTime(d['updatedAt']) ?? DateTime.fromMillisecondsSinceEpoch(0)).toLocal(),
      merits: praise ? ((d['merits'] as num?)?.toInt() ?? 0) : 0,
      note: '${d['note'] ?? ''}',
      tags: [if (context.isNotEmpty && context != 'General') context],
      verified: d['nominated'] == true ? 'Star nominee' : null,
      commendation: d['nominated'] == true,
      evidenceName: url.startsWith('https://') ? '${ev?['name'] ?? 'Attachment'}' : null,
      evidenceUrl: url.startsWith('https://') ? url : null,
    );
  }
}

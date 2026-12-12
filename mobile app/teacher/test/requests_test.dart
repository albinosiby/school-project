import 'package:flutter_test/flutter_test.dart';
import 'package:teacher_app/utils/services/firebase/store_adapters.dart';

void main() {
  final now = DateTime.utc(2026, 12, 12, 10, 0);
  final ctx = AdapterContext(schoolId: 's1', staffId: 'stf_1', authUid: 'u1', clock: () => now);

  test('ExamsAdapter and MarksAdapter enforce entryClosesAt and honor entryUnlocks[staffId]', () {
    final closedRemote = <String, List<Map<String, dynamic>>>{
      'exm_cycles': [
        {'id': 'c1', 'title': 'Term 1', 'entryCloseDate': '2026-12-10'},
      ],
      'exm_papers': [
        {
          'id': 'p1', 'cycleId': 'c1', 'grade': '10', 'subject': 'Maths', 'theory': 80,
          'classIds': ['cls_10A'], 'sheetsOpened': true, 'entryClosesAt': '2026-12-10T18:29:59.000Z',
        },
      ],
      'exm_sheets': [
        {
          'id': 'p1__cls_10A', 'cycleId': 'c1', 'paperId': 'p1', 'classId': 'cls_10A', 'classLabel': '10-A',
          'subject': 'Maths', 'ownerId': 'stf_1', 'status': 'InProgress', 'rosterIds': ['stu_1'],
          'components': {'mode': 'marks', 'theory': 80, 'practical': 0, 'internal': 20, 'passMarks': 33, 'gradeOptions': <String>[]},
        },
      ],
    };
    final closedExams = const ExamsAdapter().build(ctx, closedRemote);
    expect(closedExams.single['entryClosed'], isTrue);
    expect(
      const MarksAdapter().write(ctx, closedRemote, {'examId': 'p1@cls_10A', 'studentId': 'stu_1', 'marks': 70, 'status': 'Present'}),
      isEmpty,
    );

    final unlockedRemote = <String, List<Map<String, dynamic>>>{
      ...closedRemote,
      'exm_papers': [
        {
          ...closedRemote['exm_papers']!.single,
          'entryUnlocks': {'stf_1': '2026-12-14T10:00:00.000Z'},
        },
      ],
    };
    final openExams = const ExamsAdapter().build(ctx, unlockedRemote);
    expect(openExams.single['entryClosed'], isFalse);
    expect(openExams.single['unlockUntil'], '2026-12-14T10:00:00.000Z');
    final writes = const MarksAdapter().write(ctx, unlockedRemote, {'examId': 'p1@cls_10A', 'studentId': 'stu_1', 'marks': 70, 'status': 'Present'});
    expect(writes, hasLength(1));
    expect(writes.single.collection, 'exm_marks');
  });

  test('UnlockRequestsAdapter and GatePassesAdapter write valid rules-compliant docs', () {
    const uAdapter = UnlockRequestsAdapter();
    final uWrite = uAdapter.write(ctx, const {}, {
      'cycleId': 'c1', 'paperId': 'p1', 'classId': 'cls_10A', 'classLabel': '10-A',
      'subject': 'Maths', 'examTitle': 'Term 1', 'reason': 'Was on medical leave',
    });
    expect(uWrite.single.id, 'ul_p1_cls_10A_stf_1');
    expect(uWrite.single.data, containsPair('status', 'Pending'));
    expect(uWrite.single.data, containsPair('staffId', 'stf_1'));
    expect(uWrite.single.data, containsPair('teacherId', 'stf_1'));

    const gAdapter = GatePassesAdapter();
    final gRemote = <String, List<Map<String, dynamic>>>{
      'staff': [{'id': 'stf_1', 'name': 'Anita Rao'}],
    };
    final gWrite = gAdapter.write(ctx, gRemote, {
      'id': 'gp_1', 'date': '2026-12-12', 'time': '13:00', 'returnTime': '14:00', 'reason': 'Bank work',
    });
    expect(gWrite.single.collection, 'gate_passes');
    expect(gWrite.single.data['kind'], 'staff');
    expect(gWrite.single.data['name'], 'Anita Rao');
    expect(gWrite.single.data['status'], 'Pending');
    expect(gWrite.single.data.containsKey('studentId'), isFalse);
    expect(gWrite.single.data.containsKey('parentUid'), isFalse);
  });
}

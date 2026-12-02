import 'package:flutter_test/flutter_test.dart';
import 'package:teacher_app/di/injection.dart';
import 'package:teacher_app/modules/classes/bloc/behaviour_bloc.dart';
import 'package:teacher_app/modules/classes/bloc/behaviour_events.dart';
import 'package:teacher_app/modules/classes/bloc/behaviour_states.dart';
import 'package:teacher_app/modules/classes/bloc/documents_bloc.dart';
import 'package:teacher_app/modules/classes/bloc/documents_events.dart';
import 'package:teacher_app/modules/classes/bloc/documents_states.dart';
import 'package:teacher_app/modules/classes/models/classes_models.dart';
import 'package:teacher_app/utils/services/local_database_service.dart';
import 'helpers/pump_app.dart';

/// Behaviour logs and document requests shared with parents (server: website/functions/classShare.js).
void main() {
  late LocalDatabaseService db;
  setUp(() async => db = await setUpTestApp());

  test('a log is shared through notify; taking it back keeps the dossier status', () async {
    final log = BehaviourLog.fromJson({
      'id': 'x', 'studentId': 's', 'classId': 'c', 'kind': 'praise', 'badge': 'B', 'context': '', 'note': 'n', 'merits': 5, 'teacher': 'T', 'at': '',
      'status': 'Logged to Dossier', 'notify': false, 'dossier': true, 'deliveredTo': 2,
    });
    expect(log.sharedWithParents, isFalse);
    final shared = log.copyWith(status: 'Parent notified', notify: true);
    expect(shared.sharedWithParents, isTrue);
    expect(shared.toJson()['notify'], true);
    expect(shared.deliveredTo, 2);

    final bloc = getIt<BehaviourBloc>()..add(const BehaviourLoadRequested());
    await expectLater(bloc.stream, emitsThrough(predicate<BehaviourState>((s) => s.status == BehaviourStatus.loaded)));
    final bh3 = BehaviourLog.fromJson(db.byId('cl_behaviour', 'bh3')!);
    bloc.add(BehaviourParentNotified(bh3));
    await expectLater(bloc.stream, emitsThrough(predicate<BehaviourState>((s) => s.notice == 'Parent notified')));
    expect(db.byId('cl_behaviour', 'bh3')!, containsPair('notify', true));
    bloc.add(BehaviourParentNotified(BehaviourLog.fromJson(db.byId('cl_behaviour', 'bh3')!), share: false));
    await expectLater(bloc.stream, emitsThrough(predicate<BehaviourState>((s) => s.notice == 'Removed from the parent app')));
    expect(db.byId('cl_behaviour', 'bh3')!['notify'], false);
    expect(db.byId('cl_behaviour', 'bh3')!['status'], isNot('Parent notified'));
    await bloc.close();
  });

  test('a request reads the guardian\'s upload but never writes it back', () {
    final r = DocumentRequest.fromJson({
      'id': 'dr', 'studentId': 's', 'doc': 'Birth Certificate', 'due': '2026-12-01', 'status': 'submitted', 'createdAt': '',
      'submission': {
        'files': [
          {'name': 'a.pdf', 'url': 'https://f/a.pdf', 'type': 'application/pdf', 'size': 10},
          {'name': 'bad', 'url': 'javascript:x'},
        ],
        'note': 'Both sides',
        'submittedAt': '2026-11-29T10:00:00.000Z',
      },
    });
    expect(r.uploaded, isTrue);
    expect(r.files.single.name, 'a.pdf');
    expect(r.files.single.isPdf, isTrue);
    expect(r.submissionNote, 'Both sides');
    expect(r.toJson().containsKey('submission'), isFalse);
    expect(r.isOpen, isTrue);
  });

  test('DocumentsBloc shows uploaded requests as open, asks again and files the upload when received', () async {
    db.update('cl_doc_requests', 'dr1', {
      'status': 'submitted',
      'submission': {
        'files': [{'name': 'fitness.jpg', 'url': 'https://f/fitness.jpg', 'type': 'image/jpeg', 'size': 5}],
        'submittedAt': '2026-11-29T10:00:00.000Z',
      },
    });
    final bloc = getIt<DocumentsBloc>()..add(const DocumentsLoadRequested('stu_102'));
    Future<void> until(bool Function(DocumentsState s) ok) async {
      if (!ok(bloc.state)) await expectLater(bloc.stream, emitsThrough(predicate<DocumentsState>(ok)));
    }
    await expectLater(bloc.stream, emitsThrough(predicate<DocumentsState>((s) => s.status == DocumentsStatus.loaded && s.requests.length == 1)));
    expect(bloc.state.requests.single.uploaded, isTrue);

    bloc.add(DocumentRequestAskedAgain(bloc.state.requests.single, '  Blurry photo  '));
    await expectLater(bloc.stream, emitsThrough(predicate<DocumentsState>((s) => s.notice == 'Asked for Medical Fitness Certificate again')));
    final row = db.byId('cl_doc_requests', 'dr1')!;
    expect(row['status'], 'reupload');
    expect(row['reuploadNote'], 'Blurry photo');
    expect(row['askedAgainAt'], isNotEmpty);
    await until((s) => s.requests.length == 1 && s.requests.single.status == 'reupload');

    final docsBefore = bloc.state.documents.length;
    bloc.add(DocumentRequestReceived(bloc.state.requests.single));
    await until((s) => s.requests.isEmpty && s.documents.length == docsBefore + 1);
    expect(db.byId('cl_doc_requests', 'dr1')!['status'], 'received');
    final filed = bloc.state.documents.firstWhere((d) => d.title == 'Medical Fitness Certificate');
    expect(filed.meta, contains('Uploaded by the guardian'));
    await bloc.close();
  });
}

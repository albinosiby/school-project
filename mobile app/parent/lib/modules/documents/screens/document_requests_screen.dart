import 'package:flutter/material.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/link_launcher.dart';
import '../../family/models/family_models.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/document_requests_bloc.dart';
import '../models/document_request_models.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import 'upload_document_sheet.dart';

/// Documents the child's teachers asked for: what to upload, what was sent and what the school has received.
class DocumentRequestsScreen extends StatelessWidget {
  const DocumentRequestsScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Documents',
    body: ChildDataView<DocumentRequestsBloc, List<DocRequest>>(
      create: () => getIt<DocumentRequestsBloc>(),
      isEmpty: (l) => l.isEmpty,
      emptyTitle: 'No document requests',
      emptyHint: 'When a teacher asks for a document, it appears here.',
      emptyIcon: Icons.folder_open_outlined,
      builder: (context, list, child) => _DocList(list: list, child: child),
    ),
  );
}

class _DocList extends StatelessWidget {
  const _DocList({required this.list, required this.child});
  final List<DocRequest> list;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    bool open(DocRequest r) => r.status == DocRequestStatus.pending || r.status == DocRequestStatus.reupload;
    final todo = [
      for (final r in list)
        if (open(r)) r,
    ];
    final sent = [
      for (final r in list)
        if (r.status == DocRequestStatus.submitted) r,
    ];
    final received = [
      for (final r in list)
        if (r.status == DocRequestStatus.received) r,
    ];
    final overdue = todo.where((r) => r.overdueAt(now)).length;
    return ListView(
      padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 32.h),
      children: [
        AcademicHero(
          eyebrow: 'Documents for ${child.firstName}',
          value: '${todo.length}',
          label: todo.length == 1 ? 'document to upload' : 'documents to upload',
          stats: [('$overdue', 'Overdue'), ('${sent.length}', 'With teacher'), ('${received.length}', 'Accepted')],
        ),
        SizedBox(height: 6.h),
        for (final (label, group, color) in [
          ('To upload', todo, C.danger),
          ('Sent • awaiting teacher', sent, null),
          ('Received', received, null),
        ])
          if (group.isNotEmpty) ...[
            GroupLabel(label, count: group.length, color: color),
            for (final r in group) _DocCard(key: ValueKey('doc-${r.id}'), r: r, now: now, childId: child.id),
          ],
      ],
    );
  }
}

class _DocCard extends StatelessWidget {
  const _DocCard({super.key, required this.r, required this.now, required this.childId});
  final DocRequest r;
  final DateTime now;
  final String childId;

  Tone get _tone => switch (r.status) {
    DocRequestStatus.received => Tone.success,
    DocRequestStatus.submitted => Tone.brand,
    DocRequestStatus.reupload => Tone.warning,
    DocRequestStatus.pending => r.overdueAt(now) ? Tone.danger : Tone.warning,
  };

  Future<void> _upload(BuildContext context) async {
    final ok = await showUploadDocumentSheet(context, r, childId: childId);
    if (ok == true && context.mounted)
      AppDialogs.showSnackBar(context, message: '${r.doc} sent to ${r.teacher.isEmpty ? 'the teacher' : r.teacher}.');
  }

  Future<void> _open(BuildContext context, String url) async {
    final ok = url.isNotEmpty && await getIt<LinkLauncher>().open(url);
    if (!ok && context.mounted) AppDialogs.showSnackBar(context, message: 'Could not open the file.');
  }

  @override
  Widget build(BuildContext context) {
    final info = [
      if (r.teacher.isNotEmpty) r.teacher,
      if (r.status == DocRequestStatus.received && r.receivedAt != null)
        'Received ${fmtShort(r.receivedAt!)}'
      else if (r.status == DocRequestStatus.submitted && r.submittedAt != null)
        'Sent ${fmtShort(r.submittedAt!)}'
      else if (r.due != null)
        'Due ${fmtShort(r.due!)}',
    ].join(' • ');
    return Semantics(
      container: true,
      label: '${r.doc}, ${r.labelAt(now)}',
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        margin: EdgeInsets.only(bottom: 10.h),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                IconTile(
                  r.status == DocRequestStatus.received ? Icons.task_alt_rounded : Icons.description_outlined,
                  tone: _tone,
                  size: 40,
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(r.doc, style: T.h3.copyWith(color: C.onSurface)),
                      if (info.isNotEmpty) ...[
                        SizedBox(height: 2.h),
                        Text(info, style: T.small.copyWith(color: C.onSurfaceVariant)),
                      ],
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                Pill(r.labelAt(now), tone: _tone),
              ],
            ),
            if (r.urgent && r.canUpload && r.status != DocRequestStatus.submitted) ...[
              SizedBox(height: 6.h),
              const Pill('Urgent', tone: Tone.danger, icon: Icons.priority_high_rounded),
            ],
            if (r.note.isNotEmpty) ...[SizedBox(height: 8.h), Text(r.note, style: T.body.copyWith(color: C.onSurface))],
            if (r.status == DocRequestStatus.reupload && r.reuploadNote.isNotEmpty) ...[
              SizedBox(height: 8.h),
              AppInfoTile(
                icon: Icons.replay_rounded,
                label: 'TEACHER ASKED AGAIN',
                value: r.reuploadNote,
                compact: true,
              ),
            ],
            if (r.files.isNotEmpty) ...[
              SizedBox(height: 8.h),
              for (final f in r.files)
                Padding(
                  padding: EdgeInsets.only(bottom: 6.h),
                  child: AppFileChip(
                    name: f.name,
                    size: f.size > 0 ? f.sizeLabel : null,
                    tone: f.isImage ? Tone.brand : Tone.danger,
                    onTap: f.url.isEmpty ? null : () => _open(context, f.url),
                  ),
                ),
            ],
            if (r.canUpload) ...[
              SizedBox(height: 10.h),
              AppButton(
                r.files.isEmpty ? 'Upload document' : 'Upload again',
                key: Key('doc-upload-${r.id}'),
                icon: Icons.upload_file_rounded,
                kind: r.status == DocRequestStatus.submitted ? BtnKind.outline : BtnKind.primary,
                small: true,
                onPressed: () => _upload(context),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

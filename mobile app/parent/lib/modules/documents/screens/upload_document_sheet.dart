import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../homework/models/homework_models.dart';
import '../../homework/screens/handin_sheet.dart' show HandinPicker, HandinSource;
import '../models/document_request_models.dart';
import '../repositories/document_request_repository_interface.dart';

/// Test seam: when set, used instead of the camera / gallery / file pickers.
HandinPicker? docPickerOverride;

Future<List<PickedHandin>> _pick(HandinSource source) async {
  final override = docPickerOverride;
  if (override != null) return override(source);
  switch (source) {
    case HandinSource.camera:
      final f = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 85, maxWidth: 2400);
      return f == null ? const [] : [await _fromXFile(f)];
    case HandinSource.gallery:
      final files = await ImagePicker().pickMultiImage(imageQuality: 85, maxWidth: 2400);
      return [for (final f in files) await _fromXFile(f)];
    case HandinSource.pdf:
      final r = await FilePicker.platform.pickFiles(allowMultiple: true, type: FileType.custom, allowedExtensions: const ['pdf']);
      if (r == null) return const [];
      return [
        for (final f in r.files)
          if (f.path != null) PickedHandin(name: f.name, mime: 'application/pdf', size: f.size, path: f.path),
      ];
  }
}

Future<PickedHandin> _fromXFile(XFile f) async {
  final name = f.name.isEmpty ? f.path.split(Platform.pathSeparator).last : f.name;
  return PickedHandin(name: name, mime: PickedHandin.mimeOf(name) ?? f.mimeType ?? 'image/jpeg', size: await f.length(), path: f.path);
}

/// Bottom sheet to upload (or replace) the document of [r] for [childId]: camera, photos or PDF, an optional note,
/// then Send. Returns true once sent.
Future<bool?> showUploadDocumentSheet(BuildContext context, DocRequest r, {required String childId}) => showAppSheet<bool>(
  context,
  title: r.files.isEmpty ? 'Upload document' : 'Upload again',
  subtitle: r.doc,
  builder: (_) => _UploadForm(r: r, childId: childId),
);

class _UploadForm extends StatefulWidget {
  const _UploadForm({required this.r, required this.childId});
  final DocRequest r;
  final String childId;
  @override
  State<_UploadForm> createState() => _UploadFormState();
}

class _UploadFormState extends State<_UploadForm> {
  final _files = <PickedHandin>[];
  final _note = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _add(HandinSource source) async {
    try {
      final picked = await _pick(source);
      if (!mounted || picked.isEmpty) return;
      setState(() {
        _files.addAll(picked);
        final p = docUploadProblem(_files, _note.text);
        _error = p == 'Add a photo or PDF of the document.' ? null : p;
      });
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not open the ${source == HandinSource.pdf ? 'files' : 'camera / photos'}.');
    }
  }

  Future<void> _send() async {
    final problem = docUploadProblem(_files, _note.text);
    if (problem != null) return setState(() => _error = problem);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await getIt<IDocumentRequestRepository>().upload(childId: widget.childId, requestId: widget.r.id, files: List.of(_files), note: _note.text);
      if (mounted) Navigator.pop(context, true);
    } on AppException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not send the document. Try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _source(String key, IconData icon, String label, HandinSource s) => Expanded(
    child: Material(
      color: C.surface,
      borderRadius: BorderRadius.circular(R.md),
      child: InkWell(
        key: Key(key),
        borderRadius: BorderRadius.circular(R.md),
        onTap: _busy ? null : () => _add(s),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 12.h),
          child: Column(
            children: [
              Icon(icon, size: 22.r, color: C.primary),
              SizedBox(height: 4.h),
              Text(label, style: T.small.copyWith(color: C.onSurface, fontWeight: FontWeight.w600)),
            ],
          ),
        ),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      if (widget.r.reuploadNote.isNotEmpty) ...[
        Text('Teacher: ${widget.r.reuploadNote}', style: T.small.copyWith(color: C.warningDark)),
        SizedBox(height: 10.h),
      ],
      Row(
        children: [
          _source('doc-camera', Icons.photo_camera_outlined, 'Camera', HandinSource.camera),
          SizedBox(width: 8.w),
          _source('doc-gallery', Icons.photo_library_outlined, 'Photos', HandinSource.gallery),
          SizedBox(width: 8.w),
          _source('doc-pdf', Icons.picture_as_pdf_outlined, 'PDF', HandinSource.pdf),
        ],
      ),
      SizedBox(height: 12.h),
      if (_files.isEmpty)
        Text(
          'Take a clear photo of each page, or add a PDF. Up to $docUploadMaxFiles files, 15 MB each. Only the teacher and the school office see it.',
          style: T.small.copyWith(color: C.onSurfaceVariant),
        )
      else
        for (var i = 0; i < _files.length; i++)
          Padding(
            padding: EdgeInsets.only(bottom: 6.h),
            child: AppFileChip(
              name: _files[i].name,
              size: HandinFile(name: _files[i].name, size: _files[i].size).sizeLabel,
              tone: _files[i].mime == 'application/pdf' ? Tone.danger : Tone.brand,
              trailing: IconButton(
                tooltip: 'Remove ${_files[i].name}',
                onPressed: _busy ? null : () => setState(() => _files.removeAt(i)),
                icon: Icon(Icons.close_rounded, size: 18.r, color: C.onSurfaceVariant),
              ),
            ),
          ),
      SizedBox(height: 8.h),
      AppTextField(key: const Key('doc-note'), label: 'Note for the teacher (optional)', controller: _note, maxLines: 2, hint: 'e.g. Both sides are in one PDF'),
      if (_error != null) ...[
        SizedBox(height: 8.h),
        Text(_error!, style: T.small.copyWith(color: C.danger)),
      ],
      SizedBox(height: 14.h),
      AppButton(
        _busy ? 'Uploading…' : 'Send to the teacher',
        key: const Key('doc-send'),
        icon: Icons.upload_rounded,
        busy: _busy,
        onPressed: _busy || _files.isEmpty ? null : _send,
      ),
    ],
  );
}

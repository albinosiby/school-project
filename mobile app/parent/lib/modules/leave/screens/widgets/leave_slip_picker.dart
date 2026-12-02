import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:image_picker/image_picker.dart';
import '../../models/leave_models.dart';

/// Where a leave slip comes from.
enum LeaveSlipSource { camera, gallery, pdf }

/// Picks one slip file. Tests replace it with [leaveSlipPickerOverride].
typedef LeaveSlipPicker =
    Future<LeaveSlipFile?> Function(LeaveSlipSource source);

/// Test seam: when set, used instead of the camera / gallery / file pickers.
LeaveSlipPicker? leaveSlipPickerOverride;

/// The camera, the photo gallery or the file picker (PDF), like the homework hand-in sheet.
Future<LeaveSlipFile?> pickLeaveSlip(LeaveSlipSource source) async {
  final override = leaveSlipPickerOverride;
  if (override != null) return override(source);
  switch (source) {
    case LeaveSlipSource.camera:
      final f = await ImagePicker().pickImage(
        source: ImageSource.camera,
        imageQuality: 85,
        maxWidth: 2400,
      );
      return f == null ? null : _fromXFile(f);
    case LeaveSlipSource.gallery:
      final f = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
        maxWidth: 2400,
      );
      return f == null ? null : _fromXFile(f);
    case LeaveSlipSource.pdf:
      final r = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: const ['pdf'],
      );
      final f = r?.files.firstOrNull;
      if (f == null || f.path == null) return null;
      return LeaveSlipFile(
        name: f.name,
        mime: 'application/pdf',
        size: f.size,
        path: f.path,
      );
  }
}

Future<LeaveSlipFile> _fromXFile(XFile f) async {
  final name = f.name.isEmpty
      ? f.path.split(Platform.pathSeparator).last
      : f.name;
  return LeaveSlipFile(
    name: name,
    mime: LeaveSlipFile.mimeOf(name) ?? f.mimeType ?? 'image/jpeg',
    size: await f.length(),
    path: f.path,
  );
}

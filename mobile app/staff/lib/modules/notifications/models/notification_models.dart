import 'package:equatable/equatable.dart';

/// `schools/{sid}/stf_notifications/{id}`: one in-app notification of a staff member, written by the Cloud Functions
/// (`{uid, type, title, body, route, read, at}`); the app only marks it read.
class StaffNotification extends Equatable {
  const StaffNotification({
    required this.id,
    required this.uid,
    required this.title,
    this.body = '',
    this.type = 'general',
    this.route = '',
    this.read = false,
    this.at = '',
  });
  final String id, uid, title, body, type, route, at;
  final bool read;

  static const types = ['leave', 'attendance', 'notice', 'transport', 'general'];

  DateTime? get time => DateTime.tryParse(at)?.toLocal();

  factory StaffNotification.fromJson(Map<String, dynamic> j, {String? id}) => StaffNotification(
    id: id ?? '${j['id'] ?? ''}',
    uid: '${j['uid'] ?? ''}',
    title: '${j['title'] ?? ''}',
    body: '${j['body'] ?? ''}',
    type: types.contains('${j['type']}') ? '${j['type']}' : 'general',
    route: '${j['route'] ?? ''}',
    read: j['read'] == true,
    at: '${j['at'] ?? ''}',
  );

  StaffNotification markedRead() => StaffNotification(id: id, uid: uid, title: title, body: body, type: type, route: route, read: true, at: at);

  @override
  List<Object?> get props => [id, uid, title, body, type, route, read, at];
}

/// The only write the app makes to `stf_notifications`.
Map<String, dynamic> readPatch({required String uid, required String at}) => {'read': true, 'updatedAt': at, 'updatedBy': uid};

import '../models/notification_models.dart';

abstract class INotificationRepository {
  /// Cache-first: the signed-in member's newest 50 notifications, newest first.
  Stream<List<StaffNotification>> watch();

  /// Marks one notification read (`{read: true, updatedAt, updatedBy}`).
  Future<void> markRead(String id);
}

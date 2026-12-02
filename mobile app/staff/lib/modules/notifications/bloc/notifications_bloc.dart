import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/data_bloc.dart' show LoadStatus, errorMessage;
import '../models/notification_models.dart';
import '../repositories/notification_repository_interface.dart';

export '../models/notification_models.dart';

class NotificationsState extends Equatable {
  const NotificationsState({this.status = LoadStatus.loading, this.items = const [], this.error});
  final LoadStatus status;
  final List<StaffNotification> items;
  final String? error;

  int get unread => items.where((n) => !n.read).length;

  NotificationsState copyWith({LoadStatus? status, List<StaffNotification>? items, String? error}) =>
      NotificationsState(status: status ?? this.status, items: items ?? this.items, error: error);

  @override
  List<Object?> get props => [status, items, error];
}

sealed class NotificationsEvent extends Equatable {
  const NotificationsEvent();
  @override
  List<Object?> get props => [];
}

class WatchNotifications extends NotificationsEvent {
  const WatchNotifications({this.clear = false});

  /// Stop listening and forget the list (sign-out).
  final bool clear;
  @override
  List<Object?> get props => [clear];
}

class MarkNotificationRead extends NotificationsEvent {
  const MarkNotificationRead(this.id);
  final String id;
  @override
  List<Object?> get props => [id];
}

class MarkAllNotificationsRead extends NotificationsEvent {
  const MarkAllNotificationsRead();
}

/// Global: the bell's unread count and the Notifications screen. Marking read is optimistic.
class NotificationsBloc extends Bloc<NotificationsEvent, NotificationsState> {
  NotificationsBloc(this._repo) : super(const NotificationsState()) {
    on<WatchNotifications>((e, emit) async {
      if (e.clear) return emit(const NotificationsState());
      await emit.forEach<List<StaffNotification>>(
        _repo.watch(),
        onData: (items) => NotificationsState(status: LoadStatus.loaded, items: items),
        onError: (err, _) => state.status == LoadStatus.loaded ? state : NotificationsState(status: LoadStatus.error, error: errorMessage(err)),
      );
    }, transformer: restartable());
    on<MarkNotificationRead>((e, emit) async {
      final before = state.items;
      final n = before.where((x) => x.id == e.id).firstOrNull;
      if (n == null || n.read) return;
      emit(state.copyWith(items: [for (final x in before) x.id == e.id ? x.markedRead() : x]));
      try {
        await _repo.markRead(e.id);
      } catch (err) {
        emit(state.copyWith(items: before, error: errorMessage(err)));
      }
    }, transformer: concurrent());
    on<MarkAllNotificationsRead>((e, emit) async {
      final unread = [for (final x in state.items) if (!x.read) x.id];
      for (final id in unread) {
        add(MarkNotificationRead(id));
      }
    });
  }
  final INotificationRepository _repo;
}

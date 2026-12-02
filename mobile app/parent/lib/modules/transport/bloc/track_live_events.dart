import 'package:equatable/equatable.dart';
import '../../../core/bloc/child_data_bloc.dart';
import '../models/transport_models.dart';

export '../../../core/bloc/child_data_bloc.dart'
    show ChildDataEvent, LoadChildData, RefreshChildData;

/// Turn a bus "notify me" alert on or off for the selected child.
class ToggleBusAlert extends ChildDataEvent {
  const ToggleBusAlert(this.alert, this.enabled);
  final BusAlert alert;
  final bool enabled;
  @override
  List<Object?> get props => [alert, enabled];
}

sealed class BusLiveEvent extends Equatable {
  const BusLiveEvent();
  @override
  List<Object?> get props => [];
}

/// Follow the live location of [busId] (switching child or bus restarts the stream).
class WatchBusLive extends BusLiveEvent {
  const WatchBusLive(this.busId);
  final String busId;
  @override
  List<Object?> get props => [busId];
}

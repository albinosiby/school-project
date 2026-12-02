import 'package:equatable/equatable.dart';
import '../../../core/bloc/child_data_bloc.dart';
import '../models/transport_models.dart';

typedef TrackLiveState = DataState<BusTrip>;

class BusLiveState extends Equatable {
  const BusLiveState({
    this.busId = '',
    this.loading = true,
    this.location,
    this.error,
  });
  final String busId;
  final bool loading;

  /// Null before the crew first share a position.
  final BusLocation? location;
  final String? error;

  @override
  List<Object?> get props => [busId, loading, location, error];
}

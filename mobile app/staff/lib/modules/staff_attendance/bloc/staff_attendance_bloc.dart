import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/data_bloc.dart';
import '../models/staff_attendance_models.dart';
import '../repositories/staff_attendance_repository_interface.dart';

export '../../../core/bloc/data_bloc.dart';
export '../models/staff_attendance_models.dart';

/// Today's check-in, a month of days and the regularization requests (key = YYYY-MM).
class StaffAttendanceBloc extends DataBloc<StaffAttendanceMonth> {
  StaffAttendanceBloc(IStaffAttendanceRepository repo) : super(repo.watch);
}

/// Result of one office attendance action (check in / out, regularization save / withdraw).
class StaffActionState extends Equatable {
  const StaffActionState({this.busy = false, this.error, this.done});
  final bool busy;
  final String? error, done;
  @override
  List<Object?> get props => [busy, error, done];
}

sealed class StaffActionEvent extends Equatable {
  const StaffActionEvent();
  @override
  List<Object?> get props => [];
}

class StaffCheckIn extends StaffActionEvent {
  const StaffCheckIn();
}

class StaffCheckOut extends StaffActionEvent {
  const StaffCheckOut();
}

class SaveRegularization extends StaffActionEvent {
  const SaveRegularization(this.draft, {this.id});
  final RegularizationDraft draft;
  final String? id;
  @override
  List<Object?> get props => [draft, id];
}

class WithdrawRegularization extends StaffActionEvent {
  const WithdrawRegularization(this.id);
  final String id;
  @override
  List<Object?> get props => [id];
}

class StaffAttendanceActionBloc extends Bloc<StaffActionEvent, StaffActionState> {
  StaffAttendanceActionBloc(this._repo) : super(const StaffActionState()) {
    on<StaffCheckIn>((e, emit) => _run(emit, _repo.checkIn, 'Checked in'), transformer: droppable());
    on<StaffCheckOut>((e, emit) => _run(emit, _repo.checkOut, 'Checked out'), transformer: droppable());
    on<SaveRegularization>(
      (e, emit) => _run(emit, () => _repo.saveRegularization(e.draft, id: e.id), e.id == null ? 'Correction request sent' : 'Request updated'),
      transformer: droppable(),
    );
    on<WithdrawRegularization>((e, emit) => _run(emit, () => _repo.withdrawRegularization(e.id), 'Request withdrawn'), transformer: droppable());
  }
  final IStaffAttendanceRepository _repo;

  Future<void> _run(Emitter<StaffActionState> emit, Future<void> Function() op, String done) async {
    emit(const StaffActionState(busy: true));
    try {
      await op();
      emit(StaffActionState(done: done));
    } catch (err) {
      emit(StaffActionState(error: errorMessage(err)));
    }
  }
}

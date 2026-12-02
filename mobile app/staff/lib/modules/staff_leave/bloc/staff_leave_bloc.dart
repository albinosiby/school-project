import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/data_bloc.dart';
import '../models/staff_leave_models.dart';
import '../repositories/staff_leave_repository_interface.dart';

export '../../../core/bloc/data_bloc.dart';
export '../models/staff_leave_models.dart';

/// Own leave requests, the policy and the balance.
class StaffLeaveBloc extends DataBloc<LeaveOverview> {
  StaffLeaveBloc(IStaffLeaveRepository repo) : super((_) => repo.watch());
}

class StaffLeaveFormState extends Equatable {
  const StaffLeaveFormState({this.busy = false, this.error, this.saved, this.withdrawn = false});
  final bool busy, withdrawn;
  final String? error;
  final StaffLeave? saved;
  @override
  List<Object?> get props => [busy, error, saved, withdrawn];
}

sealed class StaffLeaveFormEvent extends Equatable {
  const StaffLeaveFormEvent();
  @override
  List<Object?> get props => [];
}

class ApplyStaffLeave extends StaffLeaveFormEvent {
  const ApplyStaffLeave(this.draft);
  final LeaveDraft draft;
  @override
  List<Object?> get props => [draft];
}

class WithdrawStaffLeave extends StaffLeaveFormEvent {
  const WithdrawStaffLeave(this.id);
  final String id;
  @override
  List<Object?> get props => [id];
}

class StaffLeaveFormBloc extends Bloc<StaffLeaveFormEvent, StaffLeaveFormState> {
  StaffLeaveFormBloc(this._repo) : super(const StaffLeaveFormState()) {
    on<ApplyStaffLeave>((e, emit) async {
      emit(const StaffLeaveFormState(busy: true));
      try {
        emit(StaffLeaveFormState(saved: await _repo.apply(e.draft)));
      } catch (err) {
        emit(StaffLeaveFormState(error: errorMessage(err)));
      }
    }, transformer: droppable());
    on<WithdrawStaffLeave>((e, emit) async {
      emit(const StaffLeaveFormState(busy: true));
      try {
        await _repo.withdraw(e.id);
        emit(const StaffLeaveFormState(withdrawn: true));
      } catch (err) {
        emit(StaffLeaveFormState(error: errorMessage(err)));
      }
    }, transformer: droppable());
  }
  final IStaffLeaveRepository _repo;
}

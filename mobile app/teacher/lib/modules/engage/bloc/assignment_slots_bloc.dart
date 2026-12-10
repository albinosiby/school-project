import 'dart:async';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../models/assignment_slot_models.dart';
import '../repositories/assignment_slot_repository.dart';
import 'engage_notice.dart';

sealed class AssignmentSlotsEvent {
  const AssignmentSlotsEvent();
}

class AssignmentSlotsLoadRequested extends AssignmentSlotsEvent {
  const AssignmentSlotsLoadRequested();
}

class AssignmentMarksSaved extends AssignmentSlotsEvent {
  const AssignmentMarksSaved(this.id, {required this.title, required this.date, required this.marks});
  final String id, title, date;
  final Map<String, int> marks;
}

class AssignmentSlotsState extends Equatable {
  const AssignmentSlotsState({this.status = EngageStatus.initial, this.slots = const [], this.error});
  final EngageStatus status;
  final List<AssignmentSlot> slots;
  final String? error;

  /// "9-A · Mathematics" groups in class order, each with its slots by term and number.
  Map<String, List<AssignmentSlot>> get groups {
    final out = <String, List<AssignmentSlot>>{};
    for (final s in slots) {
      (out['${s.cls} · ${s.subject}'] ??= []).add(s);
    }
    return out;
  }

  AssignmentSlot? byId(String id) => slots.where((s) => s.id == id).firstOrNull;

  @override
  List<Object?> get props => [status, slots, error];
}

/// The teacher's graded assignments; reloads when `asg_slots` changes.
class AssignmentSlotsBloc extends Bloc<AssignmentSlotsEvent, AssignmentSlotsState> {
  AssignmentSlotsBloc(this._repo) : super(const AssignmentSlotsState()) {
    on<AssignmentSlotsLoadRequested>((e, emit) async {
      if (state.status == EngageStatus.initial) emit(const AssignmentSlotsState(status: EngageStatus.loading));
      try {
        emit(AssignmentSlotsState(status: EngageStatus.loaded, slots: await _repo.getAll()));
      } on AppException catch (err) {
        emit(AssignmentSlotsState(status: EngageStatus.failure, error: err.message));
      }
    });
    on<AssignmentMarksSaved>((e, emit) => _repo.save(e.id, title: e.title, date: e.date, marks: e.marks));
    _sub = _repo.watch().listen((_) => add(const AssignmentSlotsLoadRequested()));
  }

  final IAssignmentSlotRepository _repo;
  late final StreamSubscription<void> _sub;

  Future<List<({String id, String name, String roll})>> roster(String classId) => _repo.roster(classId);

  @override
  Future<void> close() {
    _sub.cancel();
    return super.close();
  }
}

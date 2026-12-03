import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/data_bloc.dart';
import '../models/task_models.dart';
import '../repositories/task_repository_interface.dart';

export '../../../core/bloc/data_bloc.dart';
export '../models/task_models.dart';

/// My tasks (cache-first stream), in [taskOrder].
class TasksBloc extends DataBloc<List<StaffTask>> {
  TasksBloc(IStaffTaskRepository repo) : super((_) => repo.watch());
}

sealed class TaskActionEvent extends Equatable {
  const TaskActionEvent();
  @override
  List<Object?> get props => [];
}

class StartTask extends TaskActionEvent {
  const StartTask(this.id);
  final String id;
  @override
  List<Object?> get props => [id];
}

class CompleteTask extends TaskActionEvent {
  const CompleteTask(this.id, {this.note = ''});
  final String id, note;
  @override
  List<Object?> get props => [id, note];
}

class TaskActionState extends Equatable {
  const TaskActionState({this.busy = false, this.error, this.done});
  final bool busy;
  final String? error, done;
  @override
  List<Object?> get props => [busy, error, done];
}

/// Start / Mark done on one task; the list updates from the stream.
class TaskActionBloc extends Bloc<TaskActionEvent, TaskActionState> {
  TaskActionBloc(this._repo) : super(const TaskActionState()) {
    on<StartTask>((e, emit) => _run(emit, () => _repo.start(e.id), 'Task started'), transformer: droppable());
    on<CompleteTask>((e, emit) => _run(emit, () => _repo.complete(e.id, note: e.note), 'Task marked done'), transformer: droppable());
  }
  final IStaffTaskRepository _repo;

  Future<void> _run(Emitter<TaskActionState> emit, Future<void> Function() action, String done) async {
    emit(const TaskActionState(busy: true));
    try {
      await action();
      emit(TaskActionState(done: done));
    } catch (err) {
      emit(TaskActionState(error: errorMessage(err)));
    }
  }
}

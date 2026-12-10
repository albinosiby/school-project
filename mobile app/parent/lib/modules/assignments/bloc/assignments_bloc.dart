import '../../../core/bloc/child_data_bloc.dart';
import '../models/assignment_models.dart';
import '../repositories/assignment_repository_interface.dart';

export '../../../core/bloc/child_data_bloc.dart' show ChildDataEvent, LoadChildData, RefreshChildData, DataState;

/// The selected child's graded assignment marks (cache-first stream from [IAssignmentRepository]).
class AssignmentsBloc extends ChildDataBloc<List<SubjectAssignments>> {
  AssignmentsBloc(IAssignmentRepository repo) : super(repo.watchAssignments);
}

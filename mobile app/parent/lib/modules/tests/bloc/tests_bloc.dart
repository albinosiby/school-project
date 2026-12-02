import '../../../core/bloc/child_data_bloc.dart';
import '../models/test_models.dart';
import '../repositories/test_repository_interface.dart';

export '../../../core/bloc/child_data_bloc.dart' show ChildDataEvent, LoadChildData, RefreshChildData, DataState;

typedef TestsState = DataState<List<ChildTest>>;

/// The selected child's online tests (cache-first stream from [ITestRepository]).
class TestsBloc extends ChildDataBloc<List<ChildTest>> {
  TestsBloc(ITestRepository repo) : super(repo.watchTests);
}

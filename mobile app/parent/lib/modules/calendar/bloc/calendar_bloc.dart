import '../../../core/bloc/child_data_bloc.dart';
import '../models/calendar_models.dart';
import '../repositories/calendar_repository_interface.dart';

export '../../../core/bloc/child_data_bloc.dart' show ChildDataEvent, LoadChildData, RefreshChildData, DataState;

typedef SchoolYearState = DataState<SchoolYear>;

/// The selected child's academic calendar and exam timetables (cache-first stream from [ICalendarRepository]).
class SchoolYearBloc extends ChildDataBloc<SchoolYear> {
  SchoolYearBloc(ICalendarRepository repo) : super(repo.watchYear);
}

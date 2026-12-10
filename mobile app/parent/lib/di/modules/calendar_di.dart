import 'package:get_it/get_it.dart';
import '../../modules/assignments/bloc/assignments_bloc.dart';
import '../../modules/assignments/repositories/assignment_repository_interface.dart';
import '../../modules/assignments/repositories/mock_assignment_repository.dart';
import '../../modules/calendar/bloc/calendar_bloc.dart';
import '../../modules/calendar/repositories/calendar_repository_interface.dart';
import '../../modules/calendar/repositories/mock_calendar_repository.dart';
import '../../utils/services/cache_service.dart';

/// Registers the academic calendar and exam timetable module (mock repository; BACKEND=firebase swaps in
/// FirebaseCalendarRepository).
void registerCalendarModule(GetIt getIt) {
  getIt.registerLazySingleton<ICalendarRepository>(() => MockCalendarRepository(getIt<CacheService>()));
  getIt.registerFactory<SchoolYearBloc>(() => SchoolYearBloc(getIt()));
  // graded assignment marks
  getIt.registerLazySingleton<IAssignmentRepository>(() => MockAssignmentRepository(getIt<CacheService>()));
  getIt.registerFactory<AssignmentsBloc>(() => AssignmentsBloc(getIt()));
}

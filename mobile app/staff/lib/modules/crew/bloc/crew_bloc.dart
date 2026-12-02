import '../../../core/bloc/data_bloc.dart';
import '../models/crew_models.dart';
import '../repositories/crew_repository_interface.dart';

export '../../../core/bloc/data_bloc.dart';
export '../models/crew_models.dart';

/// Global (bus helpers): the helper, their bus and its driver (loaded after sign-in, cleared on sign-out).
class CrewBloc extends DataBloc<CrewContext> {
  CrewBloc(ICrewRepository repo) : super((_) => repo.watchContext());
}

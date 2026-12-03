import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../repositories/institution_repository_interface.dart';
import 'institution_events.dart';
import 'institution_states.dart';

export '../models/institution.dart';
export 'institution_events.dart';
export 'institution_states.dart';

/// The school field of sign-in: the directory (cache-first), search suggestions, selection and the remembered choice.
class InstitutionBloc extends Bloc<InstitutionEvent, InstitutionState> {
  InstitutionBloc(this._repo) : super(InstitutionState(selected: _repo.chosen)) {
    // one load at a time: a retry sent while a load runs is handled after it
    on<InstitutionsRequested>((event, emit) async {
      emit(state.copyWith(status: InstitutionStatus.loading, clearError: true));
      try {
        await emit.forEach(
          _repo.watchInstitutions(),
          onData: (list) {
            // keep the selection when the school is still listed
            final sel = state.selected;
            final kept = sel == null ? null : list.where((i) => i.id == sel.id).firstOrNull;
            return InstitutionState(
              status: InstitutionStatus.loaded,
              institutions: list,
              query: state.query,
              selected: kept,
            );
          },
        );
      } catch (e) {
        if (state.institutions.isEmpty) {
          emit(state.copyWith(status: InstitutionStatus.error, error: errorMessage(e)));
        }
      }
    }, transformer: (events, mapper) => events.asyncExpand(mapper));
    on<InstitutionQueryChanged>((event, emit) => emit(state.copyWith(query: event.query)));
    on<InstitutionSelected>((event, emit) async {
      emit(state.copyWith(selected: event.institution, query: ''));
      await _repo.choose(event.institution);
    });
    on<InstitutionCleared>((event, emit) => emit(state.copyWith(clearSelected: true, query: '')));
  }

  final IInstitutionRepository _repo;

  /// The message of a failed load, as it can be shown to the teacher.
  static String errorMessage(Object e) =>
      e is AppException ? e.message : 'Could not load the list of schools. Try again.';
}

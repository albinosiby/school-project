import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/child_data_bloc.dart' show LoadStatus, errorMessage;
import '../repositories/institution_repository_interface.dart';
import 'institution_events.dart';
import 'institution_states.dart';

export '../../../core/bloc/child_data_bloc.dart' show LoadStatus;
export '../models/institution.dart';
export 'institution_events.dart';
export 'institution_states.dart';

/// The school field of sign-in: the directory (cache-first), search suggestions, selection and the remembered choice.
class InstitutionBloc extends Bloc<InstitutionEvent, InstitutionState> {
  InstitutionBloc(this._repo) : super(InstitutionState(selected: _repo.chosen)) {
    on<InstitutionsRequested>((event, emit) async {
      emit(state.copyWith(status: LoadStatus.loading, clearError: true));
      try {
        await emit.forEach(
          _repo.watchInstitutions(),
          onData: (list) {
            // keep the selection when the school is still listed
            final sel = state.selected;
            final kept = sel == null ? null : list.where((i) => i.id == sel.id).firstOrNull;
            return InstitutionState(status: LoadStatus.loaded, institutions: list, query: state.query, selected: kept);
          },
        );
      } catch (e) {
        if (state.institutions.isEmpty) {
          emit(state.copyWith(status: LoadStatus.error, error: errorMessage(e)));
        }
      }
    }, transformer: restartable());
    on<InstitutionQueryChanged>((event, emit) => emit(state.copyWith(query: event.query)));
    on<InstitutionSelected>((event, emit) async {
      emit(state.copyWith(selected: event.institution, query: ''));
      await _repo.choose(event.institution);
    });
    on<InstitutionCleared>((event, emit) => emit(state.copyWith(clearSelected: true, query: '')));
  }

  final IInstitutionRepository _repo;
}

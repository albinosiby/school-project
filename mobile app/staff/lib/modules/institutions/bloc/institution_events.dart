import 'package:equatable/equatable.dart';
import '../models/institution.dart';

sealed class InstitutionEvent extends Equatable {
  const InstitutionEvent();
  @override
  List<Object?> get props => [];
}

/// Load (or retry) the school list: the saved list first, then the fresh one.
class InstitutionsRequested extends InstitutionEvent {
  const InstitutionsRequested();
}

/// Search box text (name, city or board).
class InstitutionQueryChanged extends InstitutionEvent {
  const InstitutionQueryChanged(this.query);
  final String query;
  @override
  List<Object?> get props => [query];
}

/// A school picked from the suggestions: selected and remembered for the next sign-in.
class InstitutionSelected extends InstitutionEvent {
  const InstitutionSelected(this.institution);
  final Institution institution;
  @override
  List<Object?> get props => [institution];
}

/// "Change": back to searching (the remembered school stays until another one is picked).
class InstitutionCleared extends InstitutionEvent {
  const InstitutionCleared();
}

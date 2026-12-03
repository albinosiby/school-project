import 'package:equatable/equatable.dart';
import '../models/institution.dart';

enum InstitutionStatus { loading, loaded, error }

class InstitutionState extends Equatable {
  const InstitutionState({
    this.status = InstitutionStatus.loading,
    this.institutions = const [],
    this.query = '',
    this.selected,
    this.error,
  });
  final InstitutionStatus status;
  final List<Institution> institutions;
  final String query;
  final Institution? selected;
  final String? error;

  List<Institution> get visible => [
    for (final i in institutions)
      if (i.matches(query)) i,
  ];

  /// Sign-in suggestions: the schools matching what was typed (none until something is typed).
  List<Institution> get suggestions => query.trim().isEmpty ? const [] : visible.take(maxSuggestions).toList();
  static const maxSuggestions = 6;

  InstitutionState copyWith({
    InstitutionStatus? status,
    List<Institution>? institutions,
    String? query,
    Institution? selected,
    String? error,
    bool clearError = false,
    bool clearSelected = false,
  }) => InstitutionState(
    status: status ?? this.status,
    institutions: institutions ?? this.institutions,
    query: query ?? this.query,
    selected: clearSelected ? null : (selected ?? this.selected),
    error: clearError ? null : (error ?? this.error),
  );

  @override
  List<Object?> get props => [status, institutions, query, selected, error];
}

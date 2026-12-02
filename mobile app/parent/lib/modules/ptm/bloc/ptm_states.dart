import 'package:equatable/equatable.dart';
import '../../../core/bloc/child_data_bloc.dart';
import '../models/ptm_models.dart';

typedef PtmState = DataState<PtmData>;

enum PtmAction { request, cancel, join }

enum PtmActionStatus { idle, submitting, success, failure }

class PtmActionState extends Equatable {
  const PtmActionState({
    this.status = PtmActionStatus.idle,
    this.action,
    this.errors = const {},
    this.error,
    this.meeting,
  });
  final PtmActionStatus status;
  final PtmAction? action;

  /// Inline field errors: `teacher`, `agenda`, `preferred`.
  final Map<String, String> errors;

  /// General failure (e.g. the meeting can no longer be cancelled).
  final String? error;

  /// The request that was sent.
  final Meeting? meeting;

  bool get submitting => status == PtmActionStatus.submitting;

  @override
  List<Object?> get props => [status, action, errors, error, meeting];
}

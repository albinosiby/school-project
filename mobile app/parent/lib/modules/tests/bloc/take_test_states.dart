import 'package:equatable/equatable.dart';

enum TakeStatus { answering, submitting, submitted, failed }

class TakeTestState extends Equatable {
  const TakeTestState({this.status = TakeStatus.answering, this.answers = const {}, this.remaining = Duration.zero, this.error, this.auto = false});
  final TakeStatus status;
  final Map<String, Object> answers;
  final Duration remaining;
  final String? error;
  /// Submitted because the time ran out.
  final bool auto;

  bool get busy => status == TakeStatus.submitting;
  bool get done => status == TakeStatus.submitted;

  TakeTestState copyWith({TakeStatus? status, Map<String, Object>? answers, Duration? remaining, String? error, bool? auto}) => TakeTestState(
        status: status ?? this.status, answers: answers ?? this.answers, remaining: remaining ?? this.remaining, error: error, auto: auto ?? this.auto,
      );

  @override
  List<Object?> get props => [status, answers, remaining, error, auto];
}

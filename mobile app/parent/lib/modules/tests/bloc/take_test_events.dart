import 'package:equatable/equatable.dart';

sealed class TakeTestEvent extends Equatable {
  const TakeTestEvent();
  @override
  List<Object?> get props => [];
}

/// An answer: the option index for multiple choice / true-false, the text for a short answer.
class TakeTestAnswered extends TakeTestEvent {
  const TakeTestAnswered(this.questionId, this.answer);
  final String questionId;
  final Object answer;
  @override
  List<Object?> get props => [questionId, answer];
}

/// One second of the timer (auto-submits at zero).
class TakeTestTicked extends TakeTestEvent {
  const TakeTestTicked();
}

class TakeTestSubmitted extends TakeTestEvent {
  const TakeTestSubmitted({this.auto = false});
  /// True when the timer ran out.
  final bool auto;
  @override
  List<Object?> get props => [auto];
}

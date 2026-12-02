import 'dart:math' as math;
import 'package:equatable/equatable.dart';

/// One GPS fix of the crew member's phone.
class LiveFix extends Equatable {
  const LiveFix({required this.lat, required this.lng, required this.at, this.heading, this.speed, this.accuracy});
  final double lat, lng;

  /// Degrees from north, metres per second, metres; null when the phone does not know.
  final double? heading, speed, accuracy;
  final DateTime at;

  /// Great-circle distance to [o] in metres.
  double metresTo(LiveFix o) {
    const r = 6371000.0;
    double rad(double d) => d * math.pi / 180;
    final dLat = rad(o.lat - lat), dLng = rad(o.lng - lng);
    final a = math.pow(math.sin(dLat / 2), 2) + math.cos(rad(lat)) * math.cos(rad(o.lat)) * math.pow(math.sin(dLng / 2), 2);
    return 2 * r * math.asin(math.min(1, math.sqrt(a)));
  }

  @override
  List<Object?> get props => [lat, lng, heading, speed, accuracy, at];
}

/// Location permission / service state of the phone.
enum LocationAccess { granted, denied, deniedForever, serviceOff }

/// How often the bus position is written (contract 14.10): about every [every], or sooner after [metres] of movement,
/// never more than one write per [minGap].
class LiveThrottle {
  LiveThrottle._();
  static const every = Duration(seconds: 12);
  static const minGap = Duration(seconds: 3);
  static const metres = 30.0;

  static bool shouldSend({required LiveFix fix, LiveFix? last, DateTime? lastSentAt, required DateTime now}) {
    if (last == null || lastSentAt == null) return true;
    final since = now.difference(lastSentAt);
    if (since >= every) return true;
    return since >= minGap && fix.metresTo(last) >= metres;
  }
}

enum LiveShareStatus {
  /// No active trip on this phone.
  off,

  /// Explain why the app needs the location, then ask.
  needsPermission,
  starting,
  sharing,
  denied,
  deniedForever,
  serviceOff,
  error,
}

class LiveShareState extends Equatable {
  const LiveShareState({this.status = LiveShareStatus.off, this.tripId, this.lastSentAt, this.sent = 0, this.error});
  final LiveShareStatus status;

  /// The trip whose position is being shared.
  final String? tripId;
  final DateTime? lastSentAt;
  final int sent;
  final String? error;

  bool get isSharing => status == LiveShareStatus.sharing;

  LiveShareState copyWith({LiveShareStatus? status, DateTime? lastSentAt, int? sent, String? error}) =>
      LiveShareState(status: status ?? this.status, tripId: tripId, lastSentAt: lastSentAt ?? this.lastSentAt, sent: sent ?? this.sent, error: error);

  @override
  List<Object?> get props => [status, tripId, lastSentAt, sent, error];
}

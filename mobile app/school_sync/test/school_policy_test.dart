import 'package:flutter_test/flutter_test.dart';
import 'package:school_sync/school_sync.dart';

void main() {
  group('SchoolPolicy minimum attendance', () {
    test('defaults to 75 with no per-grade values', () {
      final policy = SchoolPolicy.fromJson({});
      expect(policy.minimumAttendance, 75);
      expect(policy.minimumAttendanceByGrade, isEmpty);
      expect(policy.minimumAttendanceFor('10'), 75);
      expect(policy.minimumAttendanceFor(null), 75);
      expect(policy.thresholdLabelFor('10'), '75');
    });

    test('invalid school default falls back to 75', () {
      for (final bad in [-1, 101, double.nan, double.infinity, '80', null]) {
        expect(SchoolPolicy.fromJson({'minimumAttendance': bad}).minimumAttendance, 75, reason: '$bad');
      }
    });

    test('parses the per-grade map and skips invalid values', () {
      final policy = SchoolPolicy.fromJson({
        'minimumAttendance': 70,
        'minimumAttendanceByGrade': {
          '10': 80,
          'LKG': 60.5,
          '11': 0,
          '12': 100,
          '8': 101,
          '9': -5,
          '7': '85',
          '6': null,
          '5': double.nan,
        },
      });
      expect(policy.minimumAttendanceByGrade, {'10': 80.0, 'LKG': 60.5, '11': 0.0, '12': 100.0});
      expect(policy.minimumAttendanceFor('10'), 80);
      expect(policy.minimumAttendanceFor('LKG'), 60.5);
      expect(policy.minimumAttendanceFor('11'), 0);
      expect(policy.minimumAttendanceFor('8'), 70);
      expect(policy.minimumAttendanceFor('7'), 70);
      expect(policy.minimumAttendanceFor('UKG'), 70);
      expect(policy.thresholdLabelFor('LKG'), '60.5');
      expect(policy.thresholdLabelFor('10'), '80');
      expect(policy.thresholdLabel, '70');
    });

    test('a missing, empty or non-map per-grade value uses the default', () {
      for (final raw in [null, <String, dynamic>{}, 'x', [80]]) {
        final policy = SchoolPolicy.fromJson({'minimumAttendance': 82.5, 'minimumAttendanceByGrade': raw});
        expect(policy.minimumAttendanceByGrade, isEmpty);
        expect(policy.minimumAttendanceFor('10'), 82.5);
      }
    });

    test('lookup normalizes the grade', () {
      final policy = SchoolPolicy.fromJson({
        'minimumAttendance': 75,
        'minimumAttendanceByGrade': {'10': 80, 'LKG': 60},
      });
      expect(policy.minimumAttendanceFor(' 10 '), 80);
      expect(policy.minimumAttendanceFor('Grade 10'), 80);
      expect(policy.minimumAttendanceFor('grade LKG'), 60);
      expect(policy.minimumAttendanceFor('GRADE  10'), 80);
      expect(policy.minimumAttendanceFor(''), 75);
      expect(SchoolPolicy.normalizeGrade(' Grade 8 '), '8');
    });
  });
}

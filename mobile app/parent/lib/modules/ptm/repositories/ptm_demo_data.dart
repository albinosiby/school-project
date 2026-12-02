import '../../../di/demo_data.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../teachers/models/teacher_models.dart';
import '../../teachers/repositories/teachers_demo_data.dart';
import '../models/ptm_models.dart';

/// Demo meeting requests relative to "now", a few in each state: waiting for the teacher, scheduled (online and in
/// person), completed with notes, declined, cancelled and one scheduled meeting whose time has passed.
class PtmDemoData {
  PtmDemoData._();

  static Meeting _m(
    String childId,
    String id,
    Teacher? t, {
    required DateTime requestedAt,
    required String agenda,
    MeetingMode mode = MeetingMode.inPerson,
    MeetingStatus status = MeetingStatus.requested,
    String? preferred,
    DateTime? start,
    int? mins,
    String? room,
    String? link,
    String? note,
    String? declineReason,
    String? cancelledBy,
    String? cancelReason,
    String? minutes,
  }) => Meeting(
    id: 'ptr_demo_${childId}_$id',
    childId: childId,
    teacherId: t?.id ?? '',
    teacherName: t?.name ?? 'Teacher',
    teacherRole: teacherRoleOf(t),
    title: meetingTitle(t),
    agenda: agenda,
    preferred: preferred,
    mode: mode,
    status: status,
    requestedAt: requestedAt,
    start: start,
    mins: mins,
    room: room,
    link: link,
    note: note,
    declineReason: declineReason,
    cancelledBy: cancelledBy,
    cancelReason: cancelReason,
    minutes: minutes,
    updatedAt: requestedAt,
  );

  static List<Meeting> meetings(String childId, {DateTime? now}) {
    final n = now ?? DateTime.now();
    final d = dateOnly(n);
    final teachers = TeachersDemoData.forChild(childId);
    Teacher? t(String id) => teachers.byId(id);
    if (childId == DemoData.aarav.id) {
      return [
        _m(
          childId,
          'r1',
          t('tch_kavita'),
          requestedAt: n.subtract(const Duration(hours: 5)),
          agenda: 'Aarav finds Hindi grammar hard. How can we help him practise at home?',
          preferred: 'Weekday after 3 pm',
          mode: MeetingMode.virtual,
        ),
        _m(
          childId,
          's1',
          t('tch_anita'),
          requestedAt: n.subtract(const Duration(days: 3)),
          agenda: 'Term 2 review and the pre-board road map',
          mode: MeetingMode.virtual,
          status: MeetingStatus.scheduled,
          start: d.add(const Duration(days: 1, hours: 10, minutes: 30)),
          mins: 30,
          link: 'https://meet.google.com/ptm-revw-10b',
          note: 'Please keep the half-yearly report card handy.',
        ),
        _m(
          childId,
          's2',
          t('tch_imran'),
          requestedAt: n.subtract(const Duration(days: 2)),
          agenda: 'Computer Science project marks and the group work',
          status: MeetingStatus.scheduled,
          start: d.add(const Duration(days: 4, hours: 15)),
          mins: 20,
          room: 'Computer Lab 2',
        ),
        _m(
          childId,
          'p1',
          t('tch_anita'),
          requestedAt: d.subtract(const Duration(days: 80)),
          agenda: 'Mid-term results and study plan',
          status: MeetingStatus.completed,
          start: d.subtract(const Duration(days: 74)).add(const Duration(hours: 11)),
          mins: 30,
          room: 'Room 204',
          minutes:
              'Aarav scored well in Mathematics and Science. Agreed to two extra practice papers a week for '
              'Social Science before the half-yearly exams. Next review after the Term 2 mock exams.',
        ),
        _m(
          childId,
          'p2',
          t('tch_priya'),
          requestedAt: d.subtract(const Duration(days: 20)),
          agenda: 'English essay writing',
          status: MeetingStatus.declined,
          declineReason: 'We covered this at the open house on Saturday. Please see the notes in the diary.',
        ),
        _m(
          childId,
          'p3',
          t('tch_joseph'),
          requestedAt: d.subtract(const Duration(days: 30)),
          agenda: 'Social Science project deadline',
          mode: MeetingMode.virtual,
          status: MeetingStatus.cancelled,
          cancelledBy: 'teacher',
          cancelReason: 'I am away for the district science fair that day. Please send a new request.',
          start: d.subtract(const Duration(days: 25)).add(const Duration(hours: 16)),
          mins: 15,
          link: 'https://meet.google.com/ssc-proj-10b',
        ),
        _m(
          childId,
          'p4',
          t('tch_daniel'),
          requestedAt: d.subtract(const Duration(days: 12)),
          agenda: 'Sports day participation',
          status: MeetingStatus.scheduled,
          start: d.subtract(const Duration(days: 6)).add(const Duration(hours: 14)),
          mins: 15,
          room: 'Sports Room',
        ),
      ];
    }
    return [
      _m(
        childId,
        'r1',
        t('tch_vikram'),
        requestedAt: n.subtract(const Duration(days: 1)),
        agenda: 'Reading habits and library books for the holidays',
        preferred: 'Friday morning',
      ),
      _m(
        childId,
        's1',
        t('tch_vikram'),
        requestedAt: n.subtract(const Duration(days: 4)),
        agenda: 'Term 1 progress, Mathematics practice and class participation',
        status: MeetingStatus.scheduled,
        start: d.add(const Duration(days: 3, hours: 15)),
        mins: 20,
        room: 'Library',
      ),
      _m(
        childId,
        'p1',
        t('tch_vikram'),
        requestedAt: d.subtract(const Duration(days: 170)),
        agenda: 'Curriculum overview and co-curricular activities',
        mode: MeetingMode.virtual,
        status: MeetingStatus.completed,
        start: d.subtract(const Duration(days: 165)).add(const Duration(hours: 10)),
        mins: 30,
        link: 'https://meet.google.com/ori-entn-08c',
        minutes: 'Curriculum overview, clubs and the co-curricular calendar were shared.',
      ),
    ];
  }
}

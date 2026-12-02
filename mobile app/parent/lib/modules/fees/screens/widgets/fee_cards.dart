import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../models/fee_models.dart';

Tone invoiceTone(InvoiceStatus s) => switch (s) {
  InvoiceStatus.paid => Tone.success,
  InvoiceStatus.partial => Tone.warning,
  InvoiceStatus.due => Tone.brand,
  InvoiceStatus.overdue => Tone.danger,
};

/// Caps section label with an optional count pill and a muted caption on the right (teacher "TEACHING" labels).
class FeeSectionLabel extends StatelessWidget {
  const FeeSectionLabel(this.title, {super.key, this.caption});
  final String title;
  final String? caption;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(4.w, 22.h, 4.w, 10.h),
    child: Row(
      children: [
        Expanded(
          child: Text(
            title.toUpperCase(),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: T.capsMuted,
          ),
        ),
        if (caption != null)
          Text(caption!, style: T.small.copyWith(fontSize: 11.5.sp)),
      ],
    ),
  );
}

/// The summary hero at the top of the Fees tab, in the teacher "now" card style: a status pill, the amount due,
/// three stat boxes (due, paid, next due date), progress and Pay Now.
class FeeSummaryHero extends StatelessWidget {
  const FeeSummaryHero({
    super.key,
    required this.data,
    required this.overdue,
    required this.payButton,
  });
  final FeesData data;
  final int overdue;
  final Widget payButton;

  @override
  Widget build(BuildContext context) {
    final next = data.nextDue;
    final unpaid = data.unpaid;
    final share = data.total == 0
        ? 0.0
        : (data.paid / data.total).clamp(0.0, 1.0);
    final (statusLabel, statusTone) = overdue > 0
        ? ('$overdue overdue', Tone.danger)
        : unpaid.isEmpty
        ? ('All clear', Tone.success)
        : ('On time', Tone.success);
    return Container(
      padding: EdgeInsets.fromLTRB(18.w, 18.h, 18.w, 18.h),
      decoration: BoxDecoration(
        color: C.panel,
        borderRadius: BorderRadius.circular(R.xxl),
        border: Border.all(color: C.panelBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: AppEyebrow(
                  data.annual == null
                      ? 'Total outstanding'
                      : data.annual!.complete
                      ? 'Remaining for academic year'
                      : 'Outstanding on issued invoices',
                ),
              ),
              SizedBox(width: 8.w),
              Pill(statusLabel, tone: statusTone, dot: true),
            ],
          ),
          SizedBox(height: 8.h),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              inr(data.balance),
              key: const Key('fee-balance'),
              style: T.title.copyWith(fontSize: 30.sp, color: C.ink),
            ),
          ),
          SizedBox(height: 2.h),
          Text(
            next == null
                ? 'All instalments are paid'
                : 'Next due ${fmtDate(next, year: true)}',
            style: T.body,
          ),
          SizedBox(height: 14.h),
          Row(
            children: [
              Expanded(
                child: _HeroStat(
                  'Due',
                  inr(data.balance),
                  color: overdue > 0 ? C.danger : C.ink,
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: _HeroStat('Paid', inr(data.paid), color: C.successDark),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: _HeroStat(
                  'Next due',
                  next == null ? '—' : fmtDate(next),
                  color: C.primary,
                ),
              ),
            ],
          ),
          SizedBox(height: 14.h),
          AppProgress(share),
          SizedBox(height: 6.h),
          Text(
            '${(share * 100).round()}% of ${inr(data.total)} paid • ${data.receipts.length} receipt${data.receipts.length == 1 ? '' : 's'}',
            style: T.small.copyWith(fontSize: 11.sp),
          ),
          SizedBox(height: 14.h),
          payButton,
        ],
      ),
    );
  }
}

class _HeroStat extends StatelessWidget {
  const _HeroStat(this.label, this.value, {required this.color});
  final String label, value;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 9.h),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.md),
      border: Border.all(color: C.panelBorder),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label.toUpperCase(),
          style: T.capsMuted.copyWith(fontSize: 9.5.sp),
        ),
        SizedBox(height: 3.h),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(
            value,
            style: T.bodyStrong.copyWith(color: color, fontSize: 14.5.sp),
          ),
        ),
      ],
    ),
  );
}

/// White card with a hairline border used for every list on the Fees tab.
class FeeCard extends StatelessWidget {
  const FeeCard({super.key, required this.child, this.onTap, this.highlight});
  final Widget child;
  final VoidCallback? onTap;

  /// Border colour for an attention state (overdue, rejected).
  final Color? highlight;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 10.h),
    child: Material(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.xl),
      child: InkWell(
        borderRadius: BorderRadius.circular(R.xl),
        onTap: onTap,
        child: Container(
          padding: EdgeInsets.all(14.r),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(R.xl),
            border: Border.all(color: highlight ?? C.border),
          ),
          child: child,
        ),
      ),
    ),
  );
}

/// An unpaid invoice: icon tile, title, due date, amount and status pill, with the fee heads below.
class InvoiceCard extends StatelessWidget {
  const InvoiceCard({super.key, required this.invoice, required this.onTap});
  final Invoice invoice;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final status = invoice.statusAt(DateTime.now());
    final tone = invoiceTone(status);
    final overdue = status == InvoiceStatus.overdue;
    return FeeCard(
      onTap: onTap,
      highlight: overdue ? C.dangerSoft : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              IconTile(
                overdue ? Icons.warning_amber_rounded : Icons.receipt_outlined,
                tone: tone,
                size: 44,
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      invoice.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.h3,
                    ),
                    SizedBox(height: 2.h),
                    Text(
                      'Due ${fmtDate(invoice.due, year: true)}',
                      style: T.small.copyWith(
                        color: overdue ? C.danger : C.slate,
                      ),
                    ),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(inr(invoice.balance), style: T.h3),
                  SizedBox(height: 4.h),
                  Pill(status.label, tone: tone),
                ],
              ),
            ],
          ),
          if (invoice.items.isNotEmpty) ...[
            SizedBox(height: 10.h),
            Divider(height: 1, color: C.border),
            SizedBox(height: 8.h),
            Text(
              invoice.items.map((i) => i.label).join(' • '),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: T.small,
            ),
          ],
        ],
      ),
    );
  }
}

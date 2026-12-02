import 'package:flutter/material.dart';
import '../../../config/app_config.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../family/models/family_models.dart';
import '../../family/screens/widgets/parent_tab_header.dart';
import '../bloc/fee_payment_bloc.dart';
import '../bloc/fees_bloc.dart';
import '../models/fee_models.dart';
import 'widgets/bank_transfer_flow.dart';
import 'widgets/fee_cards.dart';
import 'widgets/fee_pay_flow.dart';

export 'widgets/fee_cards.dart' show invoiceTone;

/// Fees tab: dues summary, upcoming instalments, reported payments, receipts history and Pay Now (to the school
/// account with verification by the office, or the simulated online flow of the demo).
class FeesScreen extends StatelessWidget {
  const FeesScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider<FeePaymentBloc>(
    create: (_) => getIt<FeePaymentBloc>(),
    child: BlocListener<FeePaymentBloc, FeePaymentState>(
      listenWhen: (a, b) => a.status != b.status,
      listener: (context, s) {
        final bloc = context.read<FeePaymentBloc>();
        if (s.status == PaymentStatus.failure) {
          AppDialogs.showSnackBar(
            context,
            message: s.error ?? 'Payment failed. Please try again.',
            isError: true,
          );
        }
        if (s.status == PaymentStatus.reported && s.claim != null) {
          AppDialogs.showSnackBar(
            context,
            message:
                '${inr(s.claim!.amount)} sent for verification. Your receipt appears here once the school office confirms it.',
          );
        }
        if (s.status == PaymentStatus.success && s.receipt != null) {
          AppDialogs.showSnackBar(
            context,
            message: '${inr(s.receipt!.amount)} paid successfully',
          );
          showReceiptSheet(
            context,
            receipt: s.receipt!,
            bloc: bloc,
            success: true,
          );
        }
      },
      child: BlocListener<FeePaymentBloc, FeePaymentState>(
        listenWhen: (a, b) => a.downloadCount != b.downloadCount,
        listener: (context, s) => AppDialogs.showSnackBar(
          context,
          message:
              'Opened ${s.downloaded}. Use the PDF viewer to save, print or share.',
        ),
        child: ColoredBox(
          color: C.surface,
          child: Column(
            children: [
              const ParentTabHeader(
                title: 'Fees',
                subtitle: 'Dues, payments and receipts',
                icon: Icons.account_balance_wallet_outlined,
                bell: false,
                avatar: false,
              ),
              Expanded(
                child: ChildDataView<FeesBloc, FeesData>(
                  create: () => getIt<FeesBloc>(),
                  isEmpty: (_) => false,
                  emptyTitle: 'No invoices',
                  emptyHint: 'Fee invoices will appear here when issued.',
                  emptyIcon: Icons.receipt_long_outlined,
                  builder: (context, data, child) =>
                      _FeesBody(data: data, child: child),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _FeesBody extends StatelessWidget {
  const _FeesBody({required this.data, required this.child});
  final FeesData data;
  final Child child;

  void _pay(BuildContext context, {List<String>? preselect}) {
    // the school takes fees into its account: pay there, then report it for verification
    if (data.bank != null) {
      startBankTransferFlow(
        context,
        bloc: context.read<FeePaymentBloc>(),
        childId: child.id,
        data: data,
        preselect: preselect?.firstOrNull,
      );
      return;
    }
    // no payment gateway is connected to the school system and no account was published
    if (AppConfig.isFirebase) {
      AppDialogs.showSnackBar(
        context,
        message:
            'Please pay at the school office; the receipt will appear here.',
      );
      return;
    }
    startPayFlow(
      context,
      bloc: context.read<FeePaymentBloc>(),
      childId: child.id,
      unpaid: data.unpaid,
      preselect: preselect,
    );
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final unpaid = data.unpaid;
    final overdue = unpaid
        .where((i) => i.statusAt(now) == InvoiceStatus.overdue)
        .toList();
    final open = data.claims
        .where((c) => c.status != ClaimStatus.verified)
        .toList();
    final annual = data.annual;
    return ListView(
      key: const Key('section-list'),
      padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 0),
      children: [
        FeeSummaryHero(
          data: data,
          overdue: overdue.length,
          payButton: BlocBuilder<FeePaymentBloc, FeePaymentState>(
            buildWhen: (a, b) => a.isProcessing != b.isProcessing,
            builder: (context, s) => AppButton(
              unpaid.isEmpty ? 'No dues' : 'Pay Now',
              key: const Key('pay-now'),
              icon: Icons.payments_outlined,
              busy: s.isProcessing,
              onPressed: unpaid.isEmpty ? null : () => _pay(context),
            ),
          ),
        ),
        FeeSectionLabel(
          'Upcoming instalments',
          caption: '${unpaid.length} pending',
        ),
        if (unpaid.isEmpty)
          const FeeCard(
            child: AppEmptyState(
              'Nothing due',
              hint: 'All fee instalments are paid. Thank you!',
              icon: Icons.verified_outlined,
            ),
          )
        else
          for (final i in unpaid)
            InvoiceCard(
              key: Key('invoice-${i.id}'),
              invoice: i,
              onTap: () => _showInvoice(context, i),
            ),
        if (open.isNotEmpty) ...[
          FeeSectionLabel(
            'Reported payments',
            caption: '${data.pendingClaims.length} being verified',
          ),
          for (final c in open)
            FeeCard(
              key: Key('claim-${c.id}'),
              highlight: c.status == ClaimStatus.rejected ? C.dangerSoft : null,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  IconTile(
                    c.status == ClaimStatus.rejected
                        ? Icons.error_outline_rounded
                        : Icons.hourglass_top_rounded,
                    tone: c.status == ClaimStatus.rejected
                        ? Tone.danger
                        : Tone.warning,
                    size: 44,
                  ),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(child: Text(inr(c.amount), style: T.h3)),
                            Pill(
                              c.status.label,
                              tone: c.status == ClaimStatus.rejected
                                  ? Tone.danger
                                  : Tone.warning,
                            ),
                          ],
                        ),
                        SizedBox(height: 2.h),
                        Text(
                          '${c.invoiceTitle} • paid ${fmtDate(c.paidOn, year: true)}',
                          style: T.small,
                        ),
                        Text(
                          '${c.mode.label} • ${c.reference}',
                          style: T.small,
                        ),
                        if (c.reason != null) ...[
                          SizedBox(height: 4.h),
                          Text(
                            c.reason!,
                            style: T.small.copyWith(color: C.danger),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
        ],
        FeeSectionLabel(
          'Receipts history',
          caption: '${data.receipts.length} receipts',
        ),
        if (data.receipts.isEmpty)
          const FeeCard(
            child: AppEmptyState(
              'No payments yet',
              hint: 'Receipts appear here after you pay.',
              icon: Icons.receipt_long_outlined,
            ),
          )
        else
          for (final r in data.receipts)
            FeeCard(
              key: Key('receipt-${r.id}'),
              onTap: () => showReceiptSheet(
                context,
                receipt: r,
                bloc: context.read<FeePaymentBloc>(),
              ),
              child: Row(
                children: [
                  IconTile(
                    Icons.receipt_long_rounded,
                    tone: Tone.success,
                    size: 44,
                  ),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(child: Text(inr(r.amount), style: T.h3)),
                            SizedBox(width: 8.w),
                            const Pill('Paid', tone: Tone.success),
                          ],
                        ),
                        SizedBox(height: 2.h),
                        Text(
                          '${r.number} • ${fmtDate(r.date, year: true)}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: T.small,
                        ),
                        Text(
                          [
                            r.method.label,
                            ...r.lines.map((l) => l.label),
                          ].join(' • '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: T.small,
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Download receipt',
                    onPressed: () => context.read<FeePaymentBloc>().add(
                      ReceiptDownloadRequested(r),
                    ),
                    icon: Icon(
                      Icons.download_rounded,
                      color: C.primary,
                      size: 22.r,
                    ),
                  ),
                ],
              ),
            ),
        if (AppConfig.isFirebase && data.invoices.isNotEmpty) ...[
          FeeSectionLabel(
            'All invoices',
            caption: '${data.invoices.length} issued',
          ),
          AppSettingsGroup([
            for (final invoice in data.invoices)
              AppSettingsRow(
                icon: Icons.description_outlined,
                title: invoice.title,
                subtitle:
                    '${invoice.statusAt(now).label} · ${inr(invoice.balance)} remaining',
                trailing: IconButton(
                  tooltip: 'Open invoice PDF',
                  icon: Icon(
                    Icons.picture_as_pdf_outlined,
                    color: C.primary,
                    size: 22.r,
                  ),
                  onPressed: () => context.read<FeePaymentBloc>().add(
                    InvoiceDownloadRequested(invoice),
                  ),
                ),
              ),
          ]),
        ],
        if (annual != null) ...[
          FeeSectionLabel(
            'Academic year ${annual.academicYear}',
            caption: annual.complete ? 'Fee plan' : null,
          ),
          FeeCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (!annual.complete) ...[
                  const Align(
                    alignment: Alignment.centerLeft,
                    child: Pill('Fee setup pending', tone: Tone.warning),
                  ),
                  SizedBox(height: 6.h),
                  for (final issue in annual.issues)
                    Text(issue, style: T.small),
                ] else ...[
                  for (final charge in annual.charges)
                    _Row(
                      '${charge.name} · ${charge.frequency} × ${charge.quantity}',
                      inr(charge.amount * charge.quantity),
                    ),
                  const Divider(color: C.border),
                  _Row('Approved concessions', inr(annual.concessions)),
                  _Row('Full-year fees', inr(annual.net), strong: true),
                  _Row('Paid', inr(annual.paid), color: C.successDark),
                ],
                if (data.invoices.isEmpty) ...[
                  SizedBox(height: 6.h),
                  Text(
                    'Invoices will appear here when issued by the school office.',
                    style: T.small,
                  ),
                ],
              ],
            ),
          ),
        ],
        SizedBox(height: 110.h),
      ],
    );
  }

  void _showInvoice(BuildContext context, Invoice i) {
    final now = DateTime.now();
    showAppSheet<void>(
      feeSheetContext(context),
      title: i.title,
      subtitle:
          'Issued ${fmtDate(i.issued, year: true)} • due ${fmtDate(i.due, year: true)}',
      builder: (ctx) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AppSurfaceCard(
            padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
            child: Column(
              children: [
                for (final it in i.items) _Row(it.label, inr(it.amount)),
                const Divider(color: C.outline),
                _Row('Total', inr(i.amount), strong: true),
                _Row('Paid', inr(i.paid)),
                _Row(
                  'Balance',
                  inr(i.balance),
                  strong: true,
                  color: i.statusAt(now) == InvoiceStatus.overdue
                      ? C.danger
                      : C.onSurface,
                ),
              ],
            ),
          ),
          SizedBox(height: 14.h),
          AppButton(
            'Pay this instalment',
            key: const Key('pay-single'),
            icon: Icons.payments_outlined,
            onPressed: () {
              Navigator.pop(ctx);
              _pay(context, preselect: [i.id]);
            },
          ),
        ],
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.label, this.value, {this.strong = false, this.color});
  final String label, value;
  final bool strong;
  final Color? color;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.symmetric(vertical: 5.h),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: (strong ? T.bodyStrong : T.body).copyWith(
              color: strong ? C.onSurface : C.onSurfaceVariant,
            ),
          ),
        ),
        Text(value, style: T.bodyStrong.copyWith(color: color ?? C.onSurface)),
      ],
    ),
  );
}

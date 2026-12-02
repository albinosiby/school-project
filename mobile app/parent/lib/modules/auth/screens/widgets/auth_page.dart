import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../constants/app_constants.dart';
import '../../../../design_system/components/app_logo.dart';
import '../../../../design_system/design_system.dart';
import '../../bloc/auth_bloc.dart';

/// Page frame of the sign-in screens (white, like the teacher auth screens): centred phone-width column, scrolling body.
/// When the guardian becomes signed in while this page is on top, it opens "Select Student Profile".
class AuthPage extends StatelessWidget {
  const AuthPage({super.key, required this.children, this.bottom});
  final List<Widget> children;

  /// Sticky footer (e.g. the Continue button).
  final Widget? bottom;

  @override
  Widget build(BuildContext context) => BlocListener<AuthBloc, AuthState>(
    listenWhen: (a, b) => !a.isAuthenticated && b.isAuthenticated,
    listener: (context, auth) {
      if (!(ModalRoute.of(context)?.isCurrent ?? true)) return;
      context.go(RoutePaths.selectChild);
    },
    child: Scaffold(
      backgroundColor: C.bg,
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: kContentMaxWidth),
            child: Column(
              children: [
                Expanded(
                  child: SingleChildScrollView(
                    padding: EdgeInsets.fromLTRB(24.w, 16.h, 24.w, 24.h),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
                  ),
                ),
                if (bottom != null)
                  Container(
                    padding: EdgeInsets.fromLTRB(24.w, 10.h, 24.w, 12.h),
                    decoration: const BoxDecoration(
                      color: C.bg,
                      border: Border(top: BorderSide(color: C.border)),
                    ),
                    child: bottom,
                  ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// Logo + product name, then the page title and subtitle (top of both sign-in steps).
class AuthHeader extends StatelessWidget {
  const AuthHeader({super.key, required this.title, required this.subtitle, this.step});
  final String title, subtitle;

  /// "Step 1 of 2" style label next to the product name.
  final String? step;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Row(
        children: [
          const AppLogo(size: 44),
          SizedBox(width: 10.w),
          Expanded(child: Text(AppConstants.appName, style: T.h3)),
          if (step != null) Text(step!.toUpperCase(), style: T.capsMuted),
        ],
      ),
      SizedBox(height: 24.h),
      Text(title, style: T.title),
      SizedBox(height: 6.h),
      Text(subtitle, style: T.body),
      SizedBox(height: 20.h),
    ],
  );
}

/// Inline error / confirmation message above the form fields (teacher app AuthBanner).
class AuthBanner extends StatelessWidget {
  const AuthBanner(this.message, {super.key, this.error = false});
  final String message;
  final bool error;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: EdgeInsets.only(bottom: 16.h),
    padding: EdgeInsets.all(12.r),
    decoration: BoxDecoration(color: error ? C.dangerSoft : C.successSoft, borderRadius: BorderRadius.circular(R.md)),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          error ? Icons.error_outline_rounded : Icons.mark_email_read_outlined,
          size: 18.r,
          color: error ? C.danger : C.successDark,
        ),
        SizedBox(width: 8.w),
        Expanded(
          child: Text(
            message,
            style: T.small.copyWith(color: error ? C.danger : C.successDark, fontWeight: FontWeight.w600),
          ),
        ),
      ],
    ),
  );
}

/// "──── or ────" divider.
class OrDivider extends StatelessWidget {
  const OrDivider(this.label, {super.key});
  final String label;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      const Expanded(child: Divider(color: C.panelBorder)),
      Padding(
        padding: EdgeInsets.symmetric(horizontal: 12.w),
        child: Text(label, style: T.small),
      ),
      const Expanded(child: Divider(color: C.panelBorder)),
    ],
  );
}

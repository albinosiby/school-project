import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../bloc/auth_bloc.dart';
import 'widgets/auth_scaffold.dart';

/// Sends a password reset link to the registered email (same layout as sign-in).
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});
  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _email = TextEditingController();
  // kept from initState: dispose() must not look up ancestors (the element is already deactivated)
  late final AuthBloc _auth = context.read<AuthBloc>();

  @override
  void initState() {
    super.initState();
    _auth; // resolve while the element is active
  }

  @override
  void dispose() {
    _email.dispose();
    _auth.add(const PasswordResetCleared());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
    title: 'Reset password',
    subtitle: 'Enter the email the transport office registered for you. We send a link to set a new password.',
    onBack: () => context.canPop() ? context.pop() : context.go(RoutePaths.login),
    child: BlocBuilder<AuthBloc, AuthState>(
      builder: (context, s) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (s.reset == ResetStatus.sent) ...[
            const AuthBanner('If this email has a login, a reset link is on its way. Open it on this phone to set a new password.'),
            AppButton('Back to sign in', kind: BtnKind.outline, onPressed: () => context.canPop() ? context.pop() : context.go(RoutePaths.login)),
          ] else ...[
            if (s.resetError != null) AuthBanner(s.resetError!, error: true),
            AppTextField(label: 'School email', controller: _email, keyboard: TextInputType.emailAddress, hint: 'name@school.edu'),
            SizedBox(height: 8.h),
            AppButton('Send reset link', busy: s.reset == ResetStatus.sending, onPressed: () => context.read<AuthBloc>().add(PasswordResetRequested(_email.text))),
          ],
        ],
      ),
    ),
  );
}

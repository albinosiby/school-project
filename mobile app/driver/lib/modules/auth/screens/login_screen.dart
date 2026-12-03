import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../bloc/auth_bloc.dart';
import 'widgets/auth_scaffold.dart';

/// The only screen before Home (as in the teacher app): school email + password set from the transport office's
/// invite. The router redirect moves to Home once signed in. Bus helpers are refused here with a pointer to the
/// Edvio Staff app (see [AuthBloc]).
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _form = GlobalKey<FormState>();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  void _submit() {
    if (_form.currentState?.validate() != true) return;
    FocusScope.of(context).unfocus();
    context.read<AuthBloc>().add(LoginSubmitted(_email.text.trim(), _password.text));
  }


  @override
  Widget build(BuildContext context) => AuthScaffold(
    eyebrow: 'EDVIO DRIVER',
    title: 'Welcome back',
    subtitle: 'Sign in with the email the transport office registered for you.',
    child: BlocBuilder<AuthBloc, AuthState>(
      builder: (context, s) {
        final busy = s.status == AuthStatus.authenticating;
        return Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (s.error != null) AuthBanner(s.error!, error: true),
              AppTextField(
                label: 'School email',
                hint: 'name@school.edu',
                controller: _email,
                keyboard: TextInputType.emailAddress,
                validator: (v) => (v ?? '').contains('@') ? null : 'Enter your school email',
              ),
              AppTextField(
                label: 'Password',
                hint: 'Enter your password',
                controller: _password,
                obscure: true,
                validator: (v) => (v ?? '').length >= 6 ? null : 'Enter your password',
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => context.push(RoutePaths.forgot),
                  child: Text('Forgot password?', style: T.bodyStrong.copyWith(color: C.primary)),
                ),
              ),
              SizedBox(height: 8.h),
              AppButton('Sign in', busy: busy, onPressed: busy ? null : _submit),
              SizedBox(height: 16.h),
              Text('Bus helper? Use the Edvio Staff app with the same email.', style: T.small, textAlign: TextAlign.center),
            ],
          ),
        );
      },
    ),
  );
}

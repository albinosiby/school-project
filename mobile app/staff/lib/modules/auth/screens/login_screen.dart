import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../bloc/auth_bloc.dart';
import 'widgets/auth_scaffold.dart';

/// The only screen before Home: school email + password. The router redirect moves to Home as soon as the session is
/// authenticated; teacher, driver, parent and admin logins are refused with a message.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();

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
    title: 'Welcome back',
    subtitle: 'Sign in with the school email the office registered for you.',
    child: BlocBuilder<AuthBloc, AuthState>(
      builder: (context, s) => Form(
        key: _form,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (s.error != null) AuthBanner(s.error!, error: true),
          AppTextField(label: 'School email', hint: 'name@school.edu', controller: _email, keyboard: TextInputType.emailAddress, validator: AuthValidators.email),
          AppTextField(label: 'Password', hint: 'Enter your password', controller: _password, obscure: true, validator: AuthValidators.password),
          Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              onPressed: () {
                context.read<AuthBloc>().add(const PasswordResetCleared());
                context.push(RoutePaths.forgot);
              },
              child: Text('Forgot password?', style: T.bodyStrong.copyWith(color: C.primary)),
            ),
          ),
          SizedBox(height: 8.h),
          AppButton('Sign in', key: const Key('sign_in'), busy: s.busy, onPressed: s.busy ? null : _submit),
          SizedBox(height: 16.h),
          Text('Teachers use the Edvio Teacher app and drivers the Edvio Driver app.', style: T.small, textAlign: TextAlign.center),
        ]),
      ),
    ),
  );
}

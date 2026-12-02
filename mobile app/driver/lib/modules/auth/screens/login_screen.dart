import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/app_config.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/demo_data.dart';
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

  void _demo(String email) {
    _email.text = email;
    _password.text = DemoStore.password;
    _submit();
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
              if (AppConfig.isLocal) ...[
                SizedBox(height: 24.h),
                Text('DEMO LOGIN', style: T.capsMuted),
                SizedBox(height: 8.h),
                AppCard(
                  padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
                  onTap: busy ? null : () => _demo(DemoStore.driverEmail),
                  child: Row(
                    children: [
                      const Avatar('Rajesh Kumar', tone: Tone.brand),
                      SizedBox(width: 12.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Rajesh Kumar', style: T.bodyStrong),
                            Text('Driver · Bus 14', style: T.small),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
                    ],
                  ),
                ),
                SizedBox(height: 8.h),
                Text('Demo password: ${DemoStore.password}. No real school data.', style: T.small, textAlign: TextAlign.center),
              ],
            ],
          ),
        );
      },
    ),
  );
}

import { Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, TextInput } from '../../components/ui/fields';
import { authErrorMessage, useAuth } from '../../state/AuthProvider';

type Mode = 'signIn' | 'signUp' | 'reset';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

function BrandMark() {
  return (
    <div className="flex items-center justify-center gap-3">
      <span className="grid size-11 place-items-center rounded-xl border border-teal/35 bg-gradient-to-br from-teal/25 to-teal/5 font-display text-xl font-bold text-teal">
        L
      </span>
      <span className="text-left">
        <span className="block font-display text-[20px] leading-none font-bold tracking-tight text-fg">Ledger Book</span>
        <span className="mt-1.5 block text-[10.5px] font-medium tracking-[0.2em] text-fg-3 uppercase">Personal finance</span>
      </span>
    </div>
  );
}

function PasswordInput({ id, value, onChange, autoComplete, invalid, describedBy }: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  invalid: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-3" aria-hidden />
      <TextInput
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        className="pr-11 pl-10"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-fg-3 hover:bg-white/[0.06] hover:text-fg"
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function IconInput({ icon, ...props }: { icon: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-fg-3">{icon}</span>
      <TextInput {...props} className="pl-10" />
    </div>
  );
}

export function AuthScreen() {
  const { signIn, signUp, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setFormError(null);
    setNotice(null);
    setPassword('');
    setConfirm('');
    // Keep the keyboard flow: the email field stays mounted across modes, so focus it.
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[type="email"]')?.focus());
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address.';
    if (mode !== 'reset' && !password) next.password = 'Enter your password.';
    if (mode === 'signUp' && password && password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (mode === 'signUp' && confirm !== password) next.confirm = 'The passwords don’t match.';
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      if (mode === 'signIn') await signIn(email, password);
      else if (mode === 'signUp') await signUp(email, password, name);
      else {
        await sendPasswordReset(email);
        setNotice(`If an account exists for ${email.trim()}, a password reset link is on its way. Check your inbox and spam folder.`);
      }
    } catch (error) {
      // Never reveal whether an email has an account when resetting.
      if (mode === 'reset' && (error as { code?: string })?.code === 'auth/user-not-found') {
        setNotice(`If an account exists for ${email.trim()}, a password reset link is on its way.`);
      } else {
        setFormError(authErrorMessage(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const titles: Record<Mode, [string, string]> = {
    signIn: ['Welcome back', 'Sign in to your ledger.'],
    signUp: ['Create your account', 'Your finances, stored securely and synced across devices.'],
    reset: ['Reset your password', 'We’ll email you a secure link to choose a new one.'],
  };

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-[440px]">
        <BrandMark />
        <div className="card relative mt-8 overflow-hidden p-6 sm:p-8">
          <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-teal/45 to-transparent" aria-hidden />
          <h1 className="font-display text-[26px] font-bold tracking-tight text-fg">{titles[mode][0]}</h1>
          <p className="mt-1.5 text-sm text-fg-2">{titles[mode][1]}</p>

          <form onSubmit={submit} noValidate className="mt-6 space-y-4">
            {mode === 'signUp' && (
              <Field label="Name" optional>
                {({ id }) => <IconInput id={id} icon={<User className="size-4" aria-hidden />} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} />}
              </Field>
            )}
            <Field label="Email" error={errors.email}>
              {({ id, describedBy, invalid }) => (
                <IconInput
                  id={id}
                  icon={<Mail className="size-4" aria-hidden />}
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  aria-invalid={invalid}
                  aria-describedby={describedBy}
                  autoFocus
                />
              )}
            </Field>
            {mode !== 'reset' && (
              <Field label="Password" error={errors.password} hint={mode === 'signUp' ? `At least ${MIN_PASSWORD} characters.` : undefined}>
                {({ id, describedBy, invalid }) => (
                  <PasswordInput id={id} value={password} onChange={setPassword} autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'} invalid={invalid} describedBy={describedBy} />
                )}
              </Field>
            )}
            {mode === 'signUp' && (
              <Field label="Confirm password" error={errors.confirm}>
                {({ id, describedBy, invalid }) => (
                  <PasswordInput id={id} value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={invalid} describedBy={describedBy} />
                )}
              </Field>
            )}

            {mode === 'signIn' && (
              <div className="-mt-1 text-right">
                <button type="button" onClick={() => switchMode('reset')} className="text-[13px] font-medium text-teal hover:text-teal-bright">
                  Forgot password?
                </button>
              </div>
            )}

            {formError && (
              <p className="rounded-xl border border-negative/25 bg-negative/10 px-3.5 py-2.5 text-[13px] font-medium text-negative" role="alert">
                {formError}
              </p>
            )}
            {notice && (
              <p className="rounded-xl border border-positive/25 bg-positive/10 px-3.5 py-2.5 text-[13px] text-positive" role="status">
                {notice}
              </p>
            )}

            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signIn' ? 'Sign in' : mode === 'signUp' ? 'Create account' : 'Send reset link'}
            </Button>
          </form>

          <p className="mt-6 border-t border-line pt-5 text-center text-sm text-fg-2">
            {mode === 'signIn' ? (
              <>
                New to Ledger Book?{' '}
                <button type="button" onClick={() => switchMode('signUp')} className="font-semibold text-teal hover:text-teal-bright">
                  Create an account
                </button>
              </>
            ) : (
              <>
                {mode === 'signUp' ? 'Already have an account?' : 'Remembered it?'}{' '}
                <button type="button" onClick={() => switchMode('signIn')} className="font-semibold text-teal hover:text-teal-bright">
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
        <p className="mt-6 flex items-center justify-center gap-2 text-[12px] text-fg-3">
          <ShieldCheck className="size-3.5 text-teal" aria-hidden />
          Secured by Firebase Authentication. Your data is private to your account.
        </p>
      </div>
    </div>
  );
}

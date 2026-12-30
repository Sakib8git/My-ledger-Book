import { Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, TextInput } from '../../components/ui/fields';
import { authErrorMessage, isAuthCancellation, useAuth } from '../../state/AuthProvider';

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

/** Google's multicolour "G" mark, as used on Sign in with Google buttons. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-[18px] shrink-0" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Google's dark-theme sign-in button (#131314 fill, #8E918F outline, #E3E3E3 text). */
function GoogleButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-[#8e918f] bg-[#131314] px-4 text-[15px] font-medium text-[#e3e3e3] transition-colors hover:bg-[#1f1f21] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal disabled:cursor-not-allowed disabled:opacity-60"
    >
      <GoogleMark />
      {label}
    </button>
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
  const { signIn, signUp, signInWithGoogle, sendPasswordReset } = useAuth();
  const [mode, setMode] = useState<Mode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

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

  const continueWithGoogle = async () => {
    setErrors({});
    setFormError(null);
    setNotice(null);
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      if (!isAuthCancellation(error)) setFormError(authErrorMessage(error));
    } finally {
      setGoogleBusy(false);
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

          {mode !== 'reset' && (
            <>
              <div className="mt-6">
                <GoogleButton
                  label={googleBusy ? 'Waiting for Google…' : mode === 'signUp' ? 'Sign up with Google' : 'Sign in with Google'}
                  onClick={() => void continueWithGoogle()}
                  disabled={busy || googleBusy}
                />
              </div>
              <div className="mt-5 flex items-center gap-3 text-[12px] font-medium tracking-wide text-fg-3 uppercase" aria-hidden>
                <span className="h-px flex-1 bg-line" />
                or with email
                <span className="h-px flex-1 bg-line" />
              </div>
            </>
          )}

          <form onSubmit={submit} noValidate className={mode === 'reset' ? 'mt-6 space-y-4' : 'mt-5 space-y-4'}>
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

            <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || googleBusy}>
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

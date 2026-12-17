import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Package, ArrowRight, Loader2, Phone, Mail, Sparkles, Eye, EyeOff } from 'lucide-react';
import { isValidKenyanPhone } from '@/lib/constants';
import { emailLinkProblem, signInProblem, signupOutcome, type SignInProblem, type SignupResultData } from '@/lib/authFlow';
import { trackUserLogin, trackUserSignUp } from '@/lib/analytics';

interface LoginFormProps {
  onSendOTP: (phone: string) => Promise<{ error: { message: string } | null }>;
  onVerifyOTP: (phone: string, token: string) => Promise<{ error: { message: string } | null; data: unknown }>;
  onSignInWithEmail?: (email: string, pass: string) => Promise<{ error: { message: string } | null; data: unknown }>;
  onSignUpWithEmail?: (email: string, pass: string, profile: any) => Promise<{ error: { message: string } | null; data: SignupResultData }>;
  onResetPassword?: (email: string) => Promise<{ error: { message: string } | null }>;
  onResendConfirmation?: (email: string) => Promise<{ error: { message: string } | null }>;
  loading: boolean;
  error: string | null;
  initialMode?: 'signin' | 'signup';
}

export function LoginForm({
  onSendOTP,
  onVerifyOTP,
  onSignInWithEmail,
  onSignUpWithEmail,
  onResetPassword,
  onResendConfirmation,
  loading,
  error,
  initialMode = 'signin',
}: LoginFormProps) {
  const [authMethod] = useState<'phone' | 'email'>('email');
  const [emailMode, setEmailMode] = useState<'signin' | 'signup' | 'forgot'>(initialMode);

  // Phone state
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');

  // Email state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  const [repeatSignup, setRepeatSignup] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [sellerPhone, setSellerPhone] = useState('');

  const [localError, setLocalError] = useState<string | null>(null);
  const [signupDone, setSignupDone] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    setEmailMode(initialMode as 'signin' | 'signup' | 'forgot');
    setSignupDone(false);
    setLocalError(null);
    setNotice(null);
    setResetSent(false);
    setProblem(null);
  }, [initialMode]);

  // An emailed link that no longer works returns here with the reason in the address.
  useEffect(() => {
    const message = emailLinkProblem(window.location.hash);
    if (!message) return;
    setNotice(message);
    setLinkFailed(true);
  }, []);

  const handleResend = async () => {
    setLocalError(null);
    if (!email.trim()) {
      setLocalError('Enter your email address first, then ask for a new link.');
      return;
    }
    if (onResendConfirmation) {
      const { error } = await onResendConfirmation(email);
      if (!error) {
        setProblem(null);
        setLinkFailed(false);
        setNotice(`If ${email.trim()} still needs confirming, a new link is on its way. Use only the newest email.`);
      }
    }
  };

  const openForgot = () => {
    setEmailMode('forgot');
    setForgotEmail(email);
    setLocalError(null);
    setNotice(null);
    setProblem(null);
  };

  // Forgot password submit
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!forgotEmail) {
      setLocalError('Please enter your email address');
      return;
    }
    if (onResetPassword) {
      const { error } = await onResetPassword(forgotEmail);
      if (!error) {
        setResetSent(true);
      }
    }
  };

  // Phone submit
  const handleSendOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const cleanPhone = phone.replace(/\s/g, '');
    if (!isValidKenyanPhone(cleanPhone)) {
      setLocalError('Please enter a valid Kenyan phone number (e.g. 0712 345 678)');
      return;
    }

    const { error } = await onSendOTP(cleanPhone);
    if (!error) {
      setStep('otp');
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (otp.length !== 6) {
      setLocalError('Please enter the 6-digit code');
      return;
    }

    const cleanPhone = phone.replace(/\s/g, '');
    const { error } = await onVerifyOTP(cleanPhone, otp);
    if (!error) {
      trackUserLogin('phone');
    }
  };

  // Email submit
  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    setProblem(null);

    if (!email || !password) {
      setLocalError('Please enter both email and password');
      return;
    }

    if (emailMode === 'signup') {
      if (!ownerName.trim()) {
        setLocalError('Please enter your full name');
        return;
      }
      if (!isValidKenyanPhone(sellerPhone)) {
        setLocalError('Please enter a valid phone number (07XX / 01XX)');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('The two passwords do not match. Please type them again.');
        return;
      }
      if (onSignUpWithEmail) {
        const { data, error: signUpError } = await onSignUpWithEmail(email, password, {
          owner_name: ownerName.trim(),
          phone: sellerPhone.trim(),
          business_name: businessName.trim() || undefined,
        });
        if (!signUpError) {
          const outcome = signupOutcome(data);
          setRepeatSignup(outcome === 'already-registered-unconfirmed');
          setSignupDone(outcome === 'confirmation-required' || outcome === 'already-registered-unconfirmed');
          if (outcome === 'signed-in' || outcome === 'confirmation-required') {
            trackUserSignUp('email');
          }
          if (outcome === 'existing-account') {
            setEmailMode('signin');
            setPassword('');
            setNotice('If you already confirmed this email, sign in with your password. You do not need to confirm it again.');
          } else if (outcome === 'incomplete') {
            setLocalError('Unable to create your account. Please try again.');
          }
        }
      }
    } else {
      if (onSignInWithEmail) {
        const { error: signInError } = await onSignInWithEmail(email, password);
        if (!signInError) {
          trackUserLogin('email');
        } else {
          setProblem(signInProblem(signInError).kind);
        }
      }
    }
  };

  const displayError = localError || error;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8">
      {/* Logo & Branding */}
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary shadow-lg ring-4 ring-secondary/30">
          <Package className="h-9 w-9 text-secondary" />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Pata Parcel</h1>
        <p className="mt-0.5 text-xs font-semibold text-primary uppercase tracking-wider">
          Delivering Trust, Every Time
        </p>
      </div>

      {/* Login Card */}
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm">
        {notice && (
          <p role="status" className="mb-4 rounded-lg border border-border bg-muted p-3 text-xs text-foreground">
            {notice}
          </p>
        )}
        {displayError && (
          <div className="mb-4 text-xs text-destructive bg-destructive/10 p-2.5 rounded-lg border border-destructive/20">
            {displayError}
          </div>
        )}
        {emailMode === 'signin' && !signupDone && (problem === 'wrong-credentials' || problem === 'unconfirmed' || linkFailed) && (
          <div className="mb-4 grid gap-2">
            {problem === 'wrong-credentials' && (
              <Button type="button" variant="outline" className="h-11 w-full text-xs font-semibold" onClick={openForgot}>
                Set a new password
              </Button>
            )}
            {(problem === 'unconfirmed' || linkFailed) && (
              <Button type="button" variant="outline" className="h-11 w-full text-xs font-semibold" disabled={loading} onClick={handleResend}>
                Send a new confirmation link
              </Button>
            )}
          </div>
        )}

        {/* 1. Phone OTP Flow */}
        {authMethod === 'phone' && (
          step === 'phone' ? (
            <form onSubmit={handleSendOTP} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="phone" className="text-xs font-semibold">
                  Safaricom / Airtel Phone Number
                </Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                    +254
                  </span>
                  <Input
                    id="phone"
                    type="tel"
                    placeholder="0712 345 678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="pl-14 text-sm"
                    maxLength={12}
                    autoComplete="tel"
                    inputMode="tel"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  We'll send a 6-digit OTP code to your phone
                </p>
              </div>

              <Button
                type="submit"
                className="w-full font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90"
                disabled={loading || !phone}
              >
                {loading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="mr-2 h-4 w-4" />
                )}
                Send Code via SMS
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOTP} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="otp" className="text-xs font-semibold">
                  6-Digit SMS Code
                </Label>
                <Input
                  id="otp"
                  type="text"
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="text-center text-xl tracking-[0.4em] font-mono"
                  maxLength={6}
                  autoComplete="one-time-code"
                  inputMode="numeric"
                />
                <p className="text-[11px] text-muted-foreground">
                  Sent to {phone}
                </p>
              </div>

              <Button
                type="submit"
                className="w-full font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90"
                disabled={loading || otp.length !== 6}
              >
                {loading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  'Verify & Enter Portal'
                )}
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="w-full text-xs"
                onClick={() => {
                  setStep('phone');
                  setOtp('');
                }}
              >
                Change phone number
              </Button>
            </form>
          )
        )}

        {/* 2. Email / Password Flow */}
        {authMethod === 'email' && signupDone && (
          <div className="text-center space-y-3 py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-secondary/30">
              <Mail className="h-6 w-6 text-primary" />
            </div>
            <h2 className="text-sm font-bold text-foreground">Check your email</h2>
            <p className="text-xs text-muted-foreground">
              We sent a confirmation link to <span className="font-semibold text-foreground">{email}</span>.
                Click it once to activate your account. The link will open Pata Parcel and sign you in.
            </p>
            {repeatSignup && (
              <p role="status" className="rounded-lg border border-border bg-muted p-3 text-left text-xs text-foreground">
                This email was already registered earlier. Use only the newest email we sent — older links no longer work.
                Your password is still the one you chose the first time. If you are not sure of it, tap
                “Forgot password?” on the sign-in page to set a new one.
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              className="w-full text-xs font-semibold"
              onClick={() => {
                setSignupDone(false);
                setEmailMode('signin');
                setPassword('');
              }}
            >
              Back to Sign In
            </Button>
          </div>
        )}
        {authMethod === 'email' && !signupDone && emailMode !== 'forgot' && (
          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {emailMode === 'signup' && (
              <>
                <div className="space-y-1">
                  <Label htmlFor="em_owner" className="text-xs font-medium">Owner Full Name *</Label>
                  <Input
                    id="em_owner"
                    placeholder="e.g. Grace Njeri"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    required
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="em_biz" className="text-xs font-medium">Business Name (TikTok / IG)</Label>
                  <Input
                    id="em_biz"
                    placeholder="e.g. Trendy Closets"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="em_phone" className="text-xs font-medium">Phone Number *</Label>
                  <Input
                    id="em_phone"
                    placeholder="0712 345 678"
                    value={sellerPhone}
                    onChange={(e) => setSellerPhone(e.target.value)}
                    required
                    className="h-9 text-xs"
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <Label htmlFor="em_email" className="text-xs font-medium">Email Address</Label>
              <Input
                id="em_email"
                type="email"
                placeholder="seller@pataparcel.co.ke"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="em_pass" className="text-xs font-medium">Password</Label>
              <div className="relative">
                <Input
                  id="em_pass"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-9 text-xs pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-0 top-0 h-full px-3 flex items-center text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {emailMode === 'signup' && (
              <div className="space-y-1">
                <Label htmlFor="em_pass2" className="text-xs font-medium">Confirm Password</Label>
                <Input
                  id="em_pass2"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  className="h-9 text-xs"
                />
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90 mt-2"
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : emailMode === 'signup' ? (
                'Create Account'
              ) : (
                'Sign In'
              )}
            </Button>

            <div className="text-center pt-1 space-y-0.5">
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  setEmailMode(emailMode === 'signin' ? 'signup' : 'signin');
                  setLocalError(null);
                  setNotice(null);
                  setProblem(null);
                }}
                className="h-auto whitespace-normal text-xs text-primary font-semibold"
              >
                {emailMode === 'signin'
                  ? "Don't have an account? Sign up"
                  : 'Already registered? Sign in'}
              </Button>
              {emailMode === 'signin' && (
                <div>
                  <Button
                    type="button"
                    variant="link"
                    onClick={openForgot}
                    className="h-auto text-xs text-muted-foreground hover:text-primary"
                  >
                    Forgot password?
                  </Button>
                </div>
              )}
            </div>
          </form>
        )}

        {/* 3. Forgot Password Flow */}
        {authMethod === 'email' && emailMode === 'forgot' && !resetSent && (
          <form onSubmit={handleForgotPassword} className="space-y-4">
            <div className="text-center space-y-1 pb-1">
              <h2 className="text-sm font-bold text-foreground">Reset your password</h2>
              <p className="text-xs text-muted-foreground">
                Enter the email address on your account and we'll send you a reset link.
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="forgot_email" className="text-xs font-medium">Email Address</Label>
              <Input
                id="forgot_email"
                type="email"
                placeholder="seller@pataparcel.co.ke"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                required
                autoFocus
                className="h-9 text-xs"
              />
            </div>
            <Button
              type="submit"
              disabled={loading}
              className="w-full font-bold bg-primary text-primary-foreground shadow-md hover:bg-primary/90"
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                'Send Reset Link'
              )}
            </Button>
            <div className="text-center">
              <Button
                type="button"
                variant="link"
                onClick={() => {
                  setEmailMode('signin');
                  setLocalError(null);
                }}
                className="h-auto text-xs text-muted-foreground hover:text-primary"
              >
                ← Back to Sign In
              </Button>
            </div>
          </form>
        )}

        {/* Reset link sent confirmation */}
        {authMethod === 'email' && emailMode === 'forgot' && resetSent && (
          <div className="text-center space-y-3 py-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-secondary/30">
              <Mail className="h-6 w-6 text-primary" />
            </div>
            <h2 className="text-sm font-bold text-foreground">Check your email</h2>
            <p className="text-xs text-muted-foreground">
              If <span className="font-semibold text-foreground">{forgotEmail}</span> is registered,
              you'll receive a password reset link shortly. Check your spam folder too.
            </p>
            <Button
              type="button"
              variant="outline"
              className="w-full text-xs font-semibold"
              onClick={() => {
                setEmailMode('signin');
                setResetSent(false);
                setForgotEmail('');
              }}
            >
              Back to Sign In
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

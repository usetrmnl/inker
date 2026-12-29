import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Button, Input } from '../../components/common';
import { authService } from '../../services/api';

const PASSWORD_MIN_LENGTH = 8;

/**
 * Login page. At first start there is no account yet: the page then asks to
 * create it, with the setup code from the container log (or, on an install
 * upgraded from the PIN days, the old ADMIN_PIN).
 */
export function Login() {
  const [mode, setMode] = useState<'checking' | 'setup' | 'login'>('checking');
  const [pinAccepted, setPinAccepted] = useState(false);
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const { login, setup, isLoading, error, clearError } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    authService
      .status()
      .then((status) => {
        setPinAccepted(status.pinAccepted);
        setMode(status.setupRequired ? 'setup' : 'login');
      })
      .catch(() => setMode('login'));
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    clearError();

    if (mode === 'setup') {
      if (password.length < PASSWORD_MIN_LENGTH) {
        setFormError(`The password needs at least ${PASSWORD_MIN_LENGTH} characters`);
        return;
      }
      if (password !== confirm) {
        setFormError('The two passwords are not the same');
        return;
      }
    }

    const result = mode === 'setup' ? await setup(code, username, password) : await login(username, password);
    if (result.success) {
      navigate('/dashboard');
    } else if (mode === 'setup' && /already exists/i.test(result.error ?? '')) {
      setMode('login');
    }
  };

  const shownError = formError ?? error;
  const isSetup = mode === 'setup';

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-sidebar-bg relative overflow-hidden">
        {/* Content */}
        <div className="relative z-10 flex flex-col justify-center px-12 xl:px-20">
          <div className="mb-8">
            <div className="inline-flex items-center gap-3 px-4 py-2 bg-white/10 rounded-full backdrop-blur-sm mb-8">
              <div className="w-2 h-2 rounded-full bg-status-success-dot animate-pulse" />
              <span className="text-white/90 text-sm font-medium">E-ink Device Management</span>
            </div>
            <h1 className="text-5xl xl:text-6xl font-bold text-white mb-6 leading-tight">
              Welcome to<br />
              <span className="text-accent">
                Inker
              </span>
            </h1>
            <p className="text-xl text-white/70 max-w-md leading-relaxed">
              Manage your TRMNL e-ink devices, screens, and playlists from a single, powerful dashboard.
            </p>
          </div>

          {/* Feature List */}
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-white/90">
              <div className="p-2 bg-white/10 rounded-lg backdrop-blur-sm">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              </div>
              <span>Centralized device management</span>
            </div>
            <div className="flex items-center gap-4 text-white/90">
              <div className="p-2 bg-white/10 rounded-lg backdrop-blur-sm">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <span>Custom screen designer</span>
            </div>
            <div className="flex items-center gap-4 text-white/90">
              <div className="p-2 bg-white/10 rounded-lg backdrop-blur-sm">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
              <span>Automated playlists and scheduling</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="flex-1 flex items-center justify-center px-6 py-12 lg:px-8 bg-bg-page">
        <div className="w-full max-w-md">
          {/* Mobile Logo */}
          <div className="lg:hidden mb-10 text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-sidebar-bg rounded-2xl shadow-theme-xl mb-4">
              <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
                <defs>
                  <linearGradient id="dropGradientLogin" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff"/>
                    <stop offset="100%" stopColor="#e0e0e0"/>
                  </linearGradient>
                </defs>
                <path d="M20 4 C20 4 10 14 10 23 C10 29 14.5 34 20 34 C25.5 34 30 29 30 23 C30 14 20 4 20 4Z" fill="url(#dropGradientLogin)"/>
                <g opacity="0.15">
                  <rect x="16" y="26" width="3" height="3" rx="0.5" fill="#1a1a1a"/>
                  <rect x="21" y="26" width="3" height="3" rx="0.5" fill="#1a1a1a"/>
                  <rect x="18.5" y="29.5" width="3" height="3" rx="0.5" fill="#1a1a1a"/>
                </g>
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-text-primary">Inker</h1>
          </div>

          {/* Form Header */}
          <div className="mb-8">
            <h2 className="text-3xl font-bold text-text-primary mb-2">
              {isSetup ? 'Create your account' : 'Welcome back'}
            </h2>
            <p className="text-text-muted">
              {mode === 'checking'
                ? 'One moment…'
                : isSetup
                  ? 'Inker has no account yet. Choose the username and password you will sign in with.'
                  : 'Sign in to access the dashboard'}
            </p>
          </div>

          {/* Login / Setup Form */}
          {mode !== 'checking' && (
          <form onSubmit={handleSubmit} className="space-y-6">
            {isSetup && (
              <Input
                id="setup-code"
                label={pinAccepted ? 'Setup code or current PIN' : 'Setup code'}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                autoComplete="off"
                placeholder="ABCD-EFGH-JKMN"
                helperText={
                  pinAccepted
                    ? 'The setup code is in the container log (docker logs inker). The ADMIN_PIN Inker was started with works too.'
                    : 'Find it in the container log: docker logs inker'
                }
              />
            )}
            <Input
              id="username"
              label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              placeholder={isSetup ? 'e.g. admin' : 'Username'}
            />
            <Input
              id="password"
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete={isSetup ? 'new-password' : 'current-password'}
              placeholder={isSetup ? `At least ${PASSWORD_MIN_LENGTH} characters` : 'Password'}
            />
            {isSetup && (
              <Input
                id="password-confirm"
                label="Repeat password"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
                autoComplete="new-password"
              />
            )}

            {/* Error Message */}
            {shownError && (
              <div className="p-4 rounded-xl bg-status-error-bg border border-status-error-border">
                <div className="flex items-center gap-3">
                  <div className="flex-shrink-0 p-1.5 bg-status-error-border/30 rounded-lg">
                    <svg className="h-5 w-5 text-status-error-text" viewBox="0 0 20 20" fill="currentColor">
                      <path
                        fillRule="evenodd"
                        d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-status-error-text">{shownError}</p>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <Button
              type="submit"
              fullWidth
              isLoading={isLoading}
              disabled={isLoading}
              className="py-3"
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  {isSetup ? 'Creating the account...' : 'Signing in...'}
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  {isSetup ? 'Create account' : 'Sign in'}
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </span>
              )}
            </Button>
          </form>
          )}

          {mode === 'login' && (
            <p className="mt-6 text-sm text-text-muted text-center">
              Forgot the password? Run <code className="font-mono">docker exec -it inker inker-reset-password</code>
            </p>
          )}

        </div>
      </div>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { checkInviteCode, createUserProfile } from '../services/dbService';
import { extractSurname, normalizeLogin, toPseudoEmail } from '../utils/auth';
import { ResolvedTheme, ThemePreference } from '../hooks/useTheme';
import ThemeToggle from './ThemeToggle';
import { AlertCircle, KeyRound, LogIn, UserPlus } from 'lucide-react';

interface LoginProps {
  onAuthSuccess?: () => void;
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onChangeTheme: (theme: ThemePreference) => void;
}

const SURNAME_TAKEN_HINT =
  'Такая фамилия уже зарегистрирована, добавь первую букву имени (например: Иванов А)';

export default function Login({
  onAuthSuccess,
  theme,
  resolvedTheme,
  onChangeTheme,
}: LoginProps) {
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [inviteCode, setInviteCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [loginInput, setLoginInput] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [collidedSurname, setCollidedSurname] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const surname = useMemo(() => extractSurname(fullName), [fullName]);
  const normalizedSurname = useMemo(() => normalizeLogin(surname), [surname]);
  const useFullString = Boolean(collidedSurname && collidedSurname === normalizedSurname);

  const switchTab = (tab: 'login' | 'register') => {
    setActiveTab(tab);
    setError('');
    setInfoMessage('');
  };

  const handleFullNameChange = (value: string) => {
    setFullName(value);
    const nextSurname = normalizeLogin(extractSurname(value));
    if (collidedSurname && nextSurname !== collidedSurname) {
      setCollidedSurname(null);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const rawLogin = loginInput.trim();
    if (!rawLogin || !password) {
      setError('Введите фамилию и пароль.');
      return;
    }

    const email = toPseudoEmail(rawLogin);
    if (email === '@cns.local') {
      setError('Введите корректную фамилию или email учителя.');
      return;
    }

    setLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        const msg = signInError.message.toLowerCase();
        if (msg.includes('invalid login credentials') || msg.includes('invalid')) {
          setError('Неверная фамилия (email) или пароль.');
        } else if (msg.includes('email not confirmed')) {
          setError('Аккаунт ещё не подтверждён. Обратитесь к учителю.');
        } else {
          setError('Ошибка входа. Проверьте введённые данные.');
        }
        return;
      }

      onAuthSuccess?.();
    } catch (err) {
      console.error('Login error:', err);
      setError('Ошибка подключения к серверу. Попробуйте ещё раз.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');

    const cleanCode = inviteCode.trim().toUpperCase();
    const cleanFullName = fullName.trim().replace(/\s+/g, ' ');

    if (!cleanCode) {
      setError('Введите код класса, который дал учитель.');
      return;
    }

    if (!cleanFullName) {
      setError('Введите ваши Фамилию и Имя.');
      return;
    }

    if (password.length < 6) {
      setError('Пароль должен быть не менее 6 символов.');
      return;
    }

    const currentSurname = extractSurname(cleanFullName);
    const currentSurnameKey = normalizeLogin(currentSurname);
    const shouldUseFullName = Boolean(
      collidedSurname && collidedSurname === currentSurnameKey
    );

    const loginSource = shouldUseFullName ? cleanFullName : currentSurname;
    const generatedLogin = normalizeLogin(loginSource);

    if (!generatedLogin) {
      setError('Используйте буквы в поле «Фамилия и Имя».');
      return;
    }

    const email = `${generatedLogin}@cns.local`;

    setLoading(true);
    try {
      // Step 1: verify invite code via Supabase RPC before creating auth user
      const checkResult = await checkInviteCode(cleanCode);
      if (!checkResult.valid || !checkResult.classId) {
        setError('Неверный код класса или регистрация закрыта учителем');
        return;
      }

      // Step 2: create Supabase Auth user
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            login: generatedLogin,
            full_name: cleanFullName,
            role: 'student',
            class_id: checkResult.classId,
          },
        },
      });

      const isDuplicateIdentity =
        Boolean(signUpData?.user) &&
        Array.isArray(signUpData.user.identities) &&
        signUpData.user.identities.length === 0;

      const signUpMsg = signUpError?.message?.toLowerCase() || '';
      const isAlreadyRegistered =
        isDuplicateIdentity ||
        signUpMsg.includes('already registered') ||
        signUpMsg.includes('already exists') ||
        signUpMsg.includes('user_already_exists');

      if (isAlreadyRegistered) {
        setCollidedSurname(currentSurnameKey);
        if (!shouldUseFullName) {
          setError(SURNAME_TAKEN_HINT);
        } else {
          setError(
            `${SURNAME_TAKEN_HINT}. Если вы уже ввели букву имени, добавьте ещё одну.`
          );
        }
        return;
      }

      if (signUpError) {
        if (signUpMsg.includes('password')) {
          setError('Пароль должен быть не менее 6 символов.');
        } else {
          setError(signUpError.message || 'Ошибка регистрации. Попробуйте ещё раз.');
        }
        return;
      }

      if (!signUpData.user) {
        setError('Не удалось создать аккаунт. Попробуйте ещё раз.');
        return;
      }

      // Step 3: create profile row linked to class_id
      try {
        await createUserProfile({
          id: signUpData.user.id,
          login: generatedLogin,
          full_name: cleanFullName,
          role: 'student',
          class_id: checkResult.classId,
        });
      } catch (profileErr: any) {
        console.error('Profile creation error:', profileErr);
        const profileMsg = String(profileErr?.message || '').toLowerCase();
        if (!profileMsg.includes('duplicate')) {
          setError(
            'Аккаунт создан, но не удалось сохранить профиль ученика. Сообщите учителю.'
          );
          return;
        }
      }

      if (!signUpData.session) {
        setInfoMessage(
          'Аккаунт создан! Если требуется подтверждение почты в Supabase, отключите его в настройках Auth или войдите после подтверждения.'
        );
        return;
      }

      onAuthSuccess?.();
    } catch (err) {
      console.error('Registration error:', err);
      setError('Ошибка регистрации. Попробуйте ещё раз.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex items-center justify-center bg-zinc-50 dark:bg-[#0B0F17] text-zinc-900 dark:text-zinc-100 p-4 transition-colors duration-150">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle
          theme={theme}
          resolvedTheme={resolvedTheme}
          onChange={onChangeTheme}
        />
      </div>

      <div className="w-full max-w-[400px] bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 rounded-xl shadow-sm p-7 sm:p-8">
        <div className="flex flex-col items-center mb-7 text-center">
          <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-semibold text-lg mb-3.5">
            Ц
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Цифровой Навигатор
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Система самообразования
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-zinc-800/80 rounded-lg mb-6">
          <button
            type="button"
            onClick={() => switchTab('login')}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              activeTab === 'login'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <LogIn size={14} />
            Вход
          </button>
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
              activeTab === 'register'
                ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <UserPlus size={14} />
            Регистрация
          </button>
        </div>

        {error && (
          <div
            className="flex items-start gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 px-3.5 py-2.5 rounded-lg mb-4 text-xs leading-relaxed"
            role="alert"
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div
            className="bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/60 text-indigo-700 dark:text-indigo-300 px-3.5 py-2.5 rounded-lg mb-4 text-xs leading-relaxed"
            role="status"
          >
            {infoMessage}
          </div>
        )}

        {activeTab === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label
                className="block text-zinc-700 dark:text-zinc-300 text-xs font-medium mb-1.5"
                htmlFor="login-username"
              >
                Фамилия (или email учителя)
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                className="w-full py-2.5 px-3 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 transition-colors"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                placeholder="Иванов или teacher@school.ru"
                required
              />
            </div>

            <div>
              <label
                className="block text-zinc-700 dark:text-zinc-300 text-xs font-medium mb-1.5"
                htmlFor="login-password"
              >
                Пароль
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                className="w-full py-2.5 px-3 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 transition-colors"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Введите пароль"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-medium py-2.5 px-4 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm mt-1"
            >
              {loading ? 'Вход...' : 'Войти'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label
                className="block text-zinc-700 dark:text-zinc-300 text-xs font-medium mb-1.5"
                htmlFor="register-code"
              >
                Код класса
              </label>
              <div className="relative">
                <KeyRound
                  size={15}
                  className="absolute left-3 top-1/2 -tranzinc-y-1/2 text-zinc-400 dark:text-zinc-500"
                />
                <input
                  id="register-code"
                  type="text"
                  className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm font-mono font-medium uppercase tracking-wider text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 transition-colors"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="PY8B-42"
                  required
                />
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                Код выдаёт учитель
              </p>
            </div>

            <div>
              <label
                className="block text-zinc-700 dark:text-zinc-300 text-xs font-medium mb-1.5"
                htmlFor="register-fullname"
              >
                Фамилия и Имя
              </label>
              <input
                id="register-fullname"
                type="text"
                autoComplete="name"
                className="w-full py-2.5 px-3 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 transition-colors"
                value={fullName}
                onChange={(e) => handleFullNameChange(e.target.value)}
                placeholder={useFullString ? 'Иванов А' : 'Иванов Иван'}
                required
              />
              {fullName.trim() && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                  Логин для входа:{' '}
                  <span className="font-mono text-zinc-700 dark:text-zinc-300">
                    {useFullString
                      ? fullName.trim().replace(/\s+/g, ' ').toLowerCase()
                      : surname.toLowerCase()}
                  </span>
                </p>
              )}
            </div>

            <div>
              <label
                className="block text-zinc-700 dark:text-zinc-300 text-xs font-medium mb-1.5"
                htmlFor="register-password"
              >
                Придумай пароль
              </label>
              <input
                id="register-password"
                type="password"
                autoComplete="new-password"
                className="w-full py-2.5 px-3 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 transition-colors"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Минимум 6 символов"
                minLength={6}
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-medium py-2.5 px-4 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm mt-1"
            >
              {loading ? 'Проверка...' : 'Зарегистрироваться'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

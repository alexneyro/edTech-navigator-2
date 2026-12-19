/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState, useCallback } from 'react';
import { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { getUserProfile, getClassById } from './services/dbService';
import { ClassGroup, UserProfile, UserRole } from './types';
import { useTheme } from './hooks/useTheme';
import { ToastProvider } from './components/Toast';
import ThemeToggle from './components/ThemeToggle';
import Login from './components/Login';
import TeacherDashboard from './components/TeacherDashboard';
import StudentWorkspace from './components/StudentWorkspace';
import ConfirmModal from './components/ConfirmModal';
import { Settings, LogOut } from 'lucide-react';

export default function App() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [userClass, setUserClass] = useState<ClassGroup | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  const loadProfileData = useCallback(async (userId: string) => {
    try {
      const userProfile = await getUserProfile(userId);
      setProfile(userProfile);

      if (userProfile?.class_id) {
        const cls = await getClassById(userProfile.class_id);
        setUserClass(cls);
      } else {
        setUserClass(null);
      }
    } catch (error) {
      console.error('Error loading user profile:', error);
      setProfile(null);
      setUserClass(null);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      setSession(data.session);
      if (!data.session) {
        setLoading(false);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setUserClass(null);
        setShowAdminPanel(false);
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;

    let cancelled = false;
    setLoading(true);
    loadProfileData(userId).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, loadProfileData]);

  const handleSignOut = async () => {
    setIsLogoutModalOpen(false);
    await supabase.auth.signOut();
  };

  if (!isSupabaseConfigured) {
    return (
      <ToastProvider>
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B0F17] p-4">
          <div className="bg-white dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-white/10 p-8 rounded-xl shadow-sm max-w-xl w-full">
            <h1 className="text-xl font-semibold text-red-600 dark:text-red-400 mb-3">
              Supabase не настроен
            </h1>
            <p className="text-zinc-700 dark:text-zinc-300 text-sm leading-relaxed">
              Задайте переменные окружения <code className="font-mono">VITE_SUPABASE_URL</code> и{' '}
              <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>.
            </p>
          </div>
        </div>
      </ToastProvider>
    );
  }

  if (loading) {
    return (
      <ToastProvider>
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B0F17]">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-zinc-200 dark:border-white/10 border-t-indigo-600 dark:border-t-indigo-400" />
        </div>
      </ToastProvider>
    );
  }

  if (!session?.user) {
    return (
      <ToastProvider>
        <Login
          theme={theme}
          resolvedTheme={resolvedTheme}
          onChangeTheme={setTheme}
          onAuthSuccess={() => {
            if (session?.user?.id) {
              loadProfileData(session.user.id);
            }
          }}
        />
      </ToastProvider>
    );
  }

  const role: UserRole =
    profile?.role ||
    (session.user.user_metadata?.role === 'admin' ? 'admin' : 'student');
  const displayName =
    profile?.full_name ||
    session.user.user_metadata?.full_name ||
    profile?.login ||
    session.user.email?.split('@')[0] ||
    'Пользователь';
  const roleLabel =
    role === 'admin'
      ? 'Учитель'
      : userClass
      ? `${userClass.name} · Ученик`
      : 'Ученик';

  const isTeacherView = showAdminPanel && role === 'admin';

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B0F17] flex flex-col text-zinc-900 dark:text-zinc-100 transition-colors duration-150">
        <header className="h-14 flex-shrink-0 bg-white/95 dark:bg-[#0B0F17]/90 backdrop-blur-md z-50 border-b border-zinc-200/80 dark:border-white/10 sticky top-0">
          <div
            className={`h-full mx-auto px-4 sm:px-5 flex justify-between items-center gap-4 ${
              isTeacherView ? 'max-w-[1440px] lg:px-8' : 'w-full'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-semibold text-xs shadow-xs shrink-0">
                Ц
              </div>
              <h1 className="text-sm sm:text-[15px] font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight whitespace-nowrap truncate">
                Цифровой Навигатор
              </h1>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden md:flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-900 dark:text-zinc-100">
                  {displayName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {roleLabel}
                </span>
              </div>

              <div className="hidden md:block h-4 w-px bg-zinc-200 dark:bg-white/10" />

              <div className="flex items-center gap-1.5">
                {role === 'admin' && (
                  <button
                    onClick={() => setShowAdminPanel(!showAdminPanel)}
                    className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${
                      showAdminPanel
                        ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                        : 'bg-white dark:bg-zinc-900/90 text-zinc-700 dark:text-zinc-200 border border-zinc-200/80 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10'
                    }`}
                  >
                    <Settings size={14} />
                    <span className="hidden sm:inline">
                      {showAdminPanel ? 'К доске' : 'Управление'}
                    </span>
                  </button>
                )}

                <ThemeToggle
                  theme={theme}
                  resolvedTheme={resolvedTheme}
                  onChange={setTheme}
                />

                <button
                  type="button"
                  onClick={() => setIsLogoutModalOpen(true)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-zinc-200/80 dark:border-white/10 text-zinc-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:border-red-200 dark:hover:border-red-900/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40"
                  title="Выйти"
                  aria-label="Выйти"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col min-h-0">
          {isTeacherView ? (
            <div className="max-w-[1440px] mx-auto w-full flex-1 flex flex-col">
              <TeacherDashboard currentUserId={session.user.id} />
            </div>
          ) : (
            <div className="w-full flex-1 flex flex-col min-h-0">
              <StudentWorkspace
                userId={session.user.id}
                role={role}
                classId={profile?.class_id}
                userClass={userClass}
              />
            </div>
          )}
        </main>

        <ConfirmModal
          isOpen={isLogoutModalOpen}
          title="Выйти из аккаунта?"
          message="Вы сможете войти снова по своей фамилии (или email) и паролю."
          confirmText="Выйти"
          cancelText="Отмена"
          isDanger={false}
          onConfirm={handleSignOut}
          onCancel={() => setIsLogoutModalOpen(false)}
        />
      </div>
    </ToastProvider>
  );
}

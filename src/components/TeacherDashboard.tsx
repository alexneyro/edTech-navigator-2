import React, { useState, useEffect, useCallback } from 'react';
import AISettingsPanel from './AISettingsPanel';
import LessonManager from './LessonManager';
import StudentList from './StudentList';
import ClassManager from './ClassManager';
import AnalyticsPanel from './AnalyticsPanel';
import KanbanBoard from './KanbanBoard';
import MarkdownReport from './MarkdownReport';
import { getLessons, getStudentAILogs, getUserTasks } from '../services/dbService';
import {
  Users,
  Settings,
  BookOpen,
  ArrowLeft,
  GraduationCap,
  BarChart3,
  MessageSquare,
  LayoutDashboard,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { StudentAILogRow, UserProfile } from '../types';

interface TeacherDashboardProps {
  currentUserId?: string;
}

type DashboardTab = 'classes' | 'users' | 'lessons' | 'analytics' | 'ai';
type StudentViewTab = 'kanban' | 'ai_logs';

function formatLogTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TeacherDashboard({ currentUserId }: TeacherDashboardProps) {
  const [activeTab, setActiveTab] = useState<DashboardTab>('classes');
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [studentViewTab, setStudentViewTab] = useState<StudentViewTab>('kanban');

  const [studentLogs, setStudentLogs] = useState<StudentAILogRow[]>([]);
  const [lessonTitles, setLessonTitles] = useState<Map<string, string>>(new Map());
  const [taskTitles, setTaskTitles] = useState<Map<string, string>>(new Map());
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState('');

  const handleUserSelect = (student: UserProfile) => {
    setSelectedStudent(student);
    setStudentViewTab('kanban');
    setStudentLogs([]);
    setLogsError('');
  };

  const handleBackToUsers = () => {
    setSelectedStudent(null);
    setStudentViewTab('kanban');
  };

  const loadStudentChatHistory = useCallback(async (userId: string) => {
    setLogsLoading(true);
    setLogsError('');
    try {
      const [logs, lessons, tasks] = await Promise.all([
        getStudentAILogs(userId),
        getLessons(),
        getUserTasks(userId),
      ]);

      setStudentLogs(logs);
      setLessonTitles(new Map(lessons.map((l) => [l.id, l.title])));
      setTaskTitles(new Map(tasks.map((t) => [t.id, t.title])));
    } catch (error) {
      console.error('Error loading student AI logs:', error);
      setLogsError('Не удалось загрузить историю диалогов с ИИ-наставником.');
    } finally {
      setLogsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedStudent && studentViewTab === 'ai_logs') {
      loadStudentChatHistory(selectedStudent.id);
    }
  }, [selectedStudent, studentViewTab, loadStudentChatHistory]);

  const tabs: { id: DashboardTab; label: string; icon: React.ReactNode }[] = [
    { id: 'classes', label: 'Классы', icon: <GraduationCap size={18} /> },
    { id: 'users', label: 'Ученики', icon: <Users size={18} /> },
    { id: 'lessons', label: 'Уроки', icon: <BookOpen size={18} /> },
    { id: 'analytics', label: 'Аналитика и экспорт', icon: <BarChart3 size={18} /> },
    { id: 'ai', label: 'Настройки ИИ', icon: <Settings size={18} /> },
  ];

  return (
    <div className="flex flex-col md:flex-row min-h-full">
      {/* Desktop Sidebar */}
      <aside className="w-60 bg-white dark:bg-zinc-900 border-r border-zinc-200/80 dark:border-white/10 hidden md:flex flex-col flex-shrink-0 sticky top-16 h-[calc(100vh-64px)] overflow-y-auto custom-scrollbar">
        <nav className="p-3 space-y-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id);
                setSelectedStudent(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* Mobile Navigation Tabs */}
      <div className="md:hidden flex border-b border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 overflow-x-auto px-2 py-2 gap-1 sticky top-16 z-30">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              setSelectedStudent(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1 bg-zinc-50 dark:bg-[#0B0F17] p-4 sm:p-6 min-w-0">
        {activeTab === 'classes' && <ClassManager />}

        {activeTab === 'users' && (
          <div className="flex flex-col">
            {selectedStudent ? (
              <div className="flex flex-col space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleBackToUsers}
                      className="p-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      aria-label="Назад к списку учеников"
                    >
                      <ArrowLeft size={18} />
                    </button>
                    <div>
                      <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
                        {selectedStudent.full_name || selectedStudent.login}
                      </h2>
                      <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                        {selectedStudent.login}
                      </p>
                    </div>
                  </div>

                  {/* Student View Switch */}
                  <div className="inline-flex gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setStudentViewTab('kanban')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        studentViewTab === 'kanban'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <LayoutDashboard size={14} />
                      Kanban-доска
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudentViewTab('ai_logs')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        studentViewTab === 'ai_logs'
                          ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      <MessageSquare size={14} />
                      История ИИ-чата
                    </button>
                  </div>
                </div>

                {studentViewTab === 'kanban' ? (
                  <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 p-4 sm:p-5">
                    <h3 className="text-sm font-semibold flex items-center gap-2 text-zinc-900 dark:text-zinc-100 mb-4">
                      <BookOpen size={16} className="text-indigo-600 dark:text-indigo-400" />
                      Прогресс обучения
                    </h3>
                    <KanbanBoard userId={selectedStudent.id} readOnly={true} />
                  </div>
                ) : (
                  <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden">
                    <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between gap-3">
                      <h3 className="text-sm font-semibold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
                        <MessageSquare
                          size={16}
                          className="text-indigo-600 dark:text-indigo-400"
                        />
                        История диалогов с ИИ-наставником
                      </h3>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                          Сообщений: {studentLogs.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => loadStudentChatHistory(selectedStudent.id)}
                          disabled={logsLoading}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200/80 dark:border-zinc-700 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50"
                        >
                          <RefreshCw
                            size={13}
                            className={logsLoading ? 'animate-spin' : ''}
                          />
                          Обновить
                        </button>
                      </div>
                    </div>

                    {logsLoading ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-500 dark:text-zinc-400">
                        <RefreshCw
                          size={18}
                          className="animate-spin text-indigo-600 dark:text-indigo-400"
                        />
                        Загрузка истории переписки...
                      </div>
                    ) : logsError ? (
                      <div className="p-5">
                        <div className="flex items-start gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 px-3.5 py-2.5 rounded-lg text-xs">
                          <AlertCircle size={15} className="shrink-0 mt-0.5" />
                          <span>{logsError}</span>
                        </div>
                      </div>
                    ) : studentLogs.length === 0 ? (
                      <div className="text-center py-12 px-4 text-zinc-500 dark:text-zinc-400 text-sm">
                        <MessageSquare
                          size={34}
                          className="mx-auto mb-2.5 text-zinc-300 dark:text-zinc-700"
                        />
                        <p>Этот ученик ещё не задавал вопросов ИИ-наставнику.</p>
                      </div>
                    ) : (
                      <div className="divide-y divide-zinc-200 dark:divide-white/10 max-h-[68vh] overflow-y-auto custom-scrollbar">
                        {studentLogs.map((log, idx) => {
                          const isUser = log.role === 'user';
                          const lessonName = log.lesson_id
                            ? lessonTitles.get(log.lesson_id) || 'Урок удалён'
                            : 'Без урока';
                          const taskName = log.task_id
                            ? taskTitles.get(log.task_id) || 'Задача удалена'
                            : null;

                          return (
                            <div
                              key={log.id ?? `${log.created_at ?? idx}-${idx}`}
                              className={`px-5 py-4 ${
                                isUser
                                  ? 'bg-white dark:bg-zinc-900'
                                  : 'bg-zinc-50/70 dark:bg-[#0B0F17]/40'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`font-semibold ${
                                      isUser
                                        ? 'text-zinc-900 dark:text-zinc-100'
                                        : 'text-indigo-700 dark:text-indigo-400'
                                    }`}
                                  >
                                    {isUser ? 'Ученик' : 'ИИ-наставник'}
                                  </span>
                                  <span className="text-zinc-300 dark:text-zinc-700">
                                    ·
                                  </span>
                                  <span className="text-zinc-500 dark:text-zinc-400">
                                    {lessonName}
                                  </span>
                                  {taskName && (
                                    <>
                                      <span className="text-zinc-300 dark:text-zinc-700">
                                        ·
                                      </span>
                                      <span className="text-zinc-500 dark:text-zinc-400">
                                        Задача: {taskName}
                                      </span>
                                    </>
                                  )}
                                </div>
                                <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                                  {formatLogTimestamp(log.created_at)}
                                </span>
                              </div>

                              {isUser ? (
                                <p className="text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed">
                                  {log.content}
                                </p>
                              ) : (
                                <MarkdownReport content={log.content} />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <StudentList
                currentUserId={currentUserId}
                onSelectStudent={handleUserSelect}
              />
            )}
          </div>
        )}

        {activeTab === 'lessons' && <LessonManager />}

        {activeTab === 'analytics' && <AnalyticsPanel />}

        {activeTab === 'ai' && <AISettingsPanel />}
      </main>
    </div>
  );
}

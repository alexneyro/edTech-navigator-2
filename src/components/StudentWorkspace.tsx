import React, { useState, useEffect, useMemo } from 'react';
import {
  getClassById,
  getLessons,
  markLessonInstructionsOpened,
  subscribeToAISettings,
} from '../services/dbService';
import {
  AISettings,
  ClassGroup,
  Lesson,
  SubjectType,
  Task,
  UserRole,
} from '../types';
import { isSafeUrl } from '../utils/auth';
import KanbanBoard from './KanbanBoard';
import AIChat from './AIChat';
import {
  BookOpen,
  ExternalLink,
  ChevronRight,
  Lightbulb,
  CheckCircle2,
  ArrowUpRight,
  Circle,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
} from 'lucide-react';

interface StudentWorkspaceProps {
  userId: string;
  role?: UserRole;
  classId?: string | null;
  userClass?: ClassGroup | null;
}

interface ModuleGroup {
  key: string;
  title: string;
  lessons: Lesson[];
}

const DEFAULT_MODULE_TITLE = 'Без темы';
const LEFT_PANEL_STORAGE_KEY = 'cns-left-panel-open';
const RIGHT_PANEL_STORAGE_KEY = 'cns-right-panel-open';

function readBooleanPreference(key: string, fallback: boolean): boolean {
  try {
    const saved = window.localStorage.getItem(key);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export default function StudentWorkspace({
  userId,
  role = 'student',
  classId,
  userClass,
}: StudentWorkspaceProps) {
  const [resolvedClass, setResolvedClass] = useState<ClassGroup | null>(
    userClass ?? null
  );
  const [adminTrack, setAdminTrack] = useState<SubjectType>('word');
  const [allLessons, setAllLessons] = useState<Lesson[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<string>('');
  const [expandedModules, setExpandedModules] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AISettings | null>(null);
  const [openedInstructionLessonIds, setOpenedInstructionLessonIds] = useState<string[]>(
    []
  );

  // Collapsible panels persisted in localStorage for 1366x768 comfort
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState<boolean>(() =>
    readBooleanPreference(LEFT_PANEL_STORAGE_KEY, true)
  );
  const [isRightPanelOpen, setIsRightPanelOpen] = useState<boolean>(() =>
    readBooleanPreference(RIGHT_PANEL_STORAGE_KEY, false)
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(LEFT_PANEL_STORAGE_KEY, String(isLeftPanelOpen));
    } catch {
      // ignore storage errors
    }
  }, [isLeftPanelOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RIGHT_PANEL_STORAGE_KEY, String(isRightPanelOpen));
    } catch {
      // ignore storage errors
    }
  }, [isRightPanelOpen]);

  const isAdmin = role === 'admin';

  useEffect(() => {
    setResolvedClass(userClass ?? null);
  }, [userClass]);

  useEffect(() => {
    if (userClass || !classId) return;
    let active = true;
    getClassById(classId)
      .then((cls) => {
        if (active) setResolvedClass(cls);
      })
      .catch((error) => {
        console.error('Error loading class data:', error);
      });
    return () => {
      active = false;
    };
  }, [classId, userClass]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getLessons()
      .then((data) => {
        if (active) setAllLessons(data);
      })
      .catch((error) => {
        console.error('Error loading lessons:', error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubSettings = subscribeToAISettings(setSettings);
    return () => {
      active = false;
      unsubSettings();
    };
  }, [userId]);

  const activeTrack: SubjectType | null = isAdmin
    ? adminTrack
    : resolvedClass?.subject_type ?? null;

  const lessons = useMemo(() => {
    if (!activeTrack) return [];
    return allLessons
      .filter((l) => {
        if (l.subject_type !== activeTrack) return false;
        if (!isAdmin && l.is_visible === false) return false;
        return true;
      })
      .sort((a, b) => a.order_index - b.order_index);
  }, [allLessons, activeTrack, isAdmin]);

  const moduleGroups = useMemo<ModuleGroup[]>(() => {
    const map = new Map<string, Lesson[]>();
    for (const lesson of lessons) {
      const title = lesson.module_title?.trim() || DEFAULT_MODULE_TITLE;
      const existing = map.get(title);
      if (existing) {
        existing.push(lesson);
      } else {
        map.set(title, [lesson]);
      }
    }
    return Array.from(map.entries()).map(([title, items]) => ({
      key: `${activeTrack ?? 'none'}::${title}`,
      title,
      lessons: items,
    }));
  }, [lessons, activeTrack]);

  const completedLessonIds = useMemo(() => {
    const set = new Set<string>();
    for (const task of tasks) {
      if (task.status === 'done' && task.lesson_id) {
        set.add(task.lesson_id);
      }
    }
    return set;
  }, [tasks]);

  useEffect(() => {
    if (lessons.length > 0) {
      setSelectedLessonId((prev) =>
        lessons.some((l) => l.id === prev) ? prev : lessons[0].id
      );
    } else {
      setSelectedLessonId('');
    }
  }, [lessons]);

  // Auto-expand the module containing the selected lesson
  useEffect(() => {
    if (!selectedLessonId || moduleGroups.length === 0) return;
    const ownerGroup = moduleGroups.find((group) =>
      group.lessons.some((l) => l.id === selectedLessonId)
    );
    if (!ownerGroup) return;
    setExpandedModules((prev) => {
      if (prev.has(ownerGroup.key)) return prev;
      const next = new Set(prev);
      next.add(ownerGroup.key);
      return next;
    });
  }, [selectedLessonId, moduleGroups]);

  const toggleModule = (key: string) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const selectedLesson = lessons.find((l) => l.id === selectedLessonId);
  const activeTask = tasks.find((t) => t.id === activeTaskId);

  const handleInstructionOpened = async () => {
    if (!selectedLesson) return;
    const targetLessonId = selectedLesson.id;

    setOpenedInstructionLessonIds((prev) =>
      prev.includes(targetLessonId) ? prev : [...prev, targetLessonId]
    );
    setTasks((prev) =>
      prev.map((t) =>
        t.lesson_id === targetLessonId ? { ...t, instruction_opened: true } : t
      )
    );

    try {
      await markLessonInstructionsOpened(userId, targetLessonId);
    } catch (error) {
      console.error('Error marking instruction_opened:', error);
    }
  };

  const handleAskAI = (taskId: string) => {
    setActiveTaskId(taskId);
    setIsRightPanelOpen(true);
  };

  if (!userId) {
    return (
      <div className="p-8 text-sm text-zinc-600 dark:text-zinc-400">
        Пожалуйста, войдите в систему.
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100vh-56px)] bg-[#F8FAFC] dark:bg-[#0B0F17] flex-col md:flex-row relative">
      {/* Collapsible Left Panel: Study Plan */}
      <aside
        className={`flex-shrink-0 flex flex-col bg-white dark:bg-zinc-900/90 border-b md:border-b-0 border-zinc-200/80 dark:border-white/10 z-10 md:sticky md:top-14 md:h-[calc(100vh-56px)] transition-all duration-200 ease-out overflow-hidden ${
          isLeftPanelOpen
            ? 'w-full md:w-[276px] xl:w-[296px] md:border-r'
            : 'h-0 md:h-[calc(100vh-56px)] w-full md:w-0 md:border-r-0 border-b-0 opacity-0 pointer-events-none'
        }`}
      >
        <div className="w-full md:w-[276px] xl:w-[296px] h-full overflow-y-auto custom-scrollbar">
          <div className="p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-zinc-900 dark:text-zinc-100 min-w-0">
                <BookOpen size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h2 className="font-semibold text-[13px] truncate">Учебный план</h2>
                {!isAdmin && resolvedClass && (
                  <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 shrink-0">
                    {resolvedClass.name}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsLeftPanelOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0"
                title="Свернуть панель уроков"
                aria-label="Свернуть панель уроков"
              >
                <PanelLeftClose size={15} />
              </button>
            </div>

            {/* Admin Track Preview Switcher */}
            {isAdmin && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 dark:bg-white/5 border border-zinc-200/60 dark:border-white/[0.06] rounded-lg">
                <button
                  type="button"
                  onClick={() => setAdminTrack('word')}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    adminTrack === 'word'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  MS Word
                </button>
                <button
                  type="button"
                  onClick={() => setAdminTrack('python_stepik')}
                  className={`py-1.5 px-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    adminTrack === 'python_stepik'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Python
                </button>
              </div>
            )}

            {!isAdmin && !activeTrack ? (
              <div className="p-3.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                Класс ещё не назначен. Обратитесь к учителю, чтобы получить доступ к урокам.
              </div>
            ) : loading ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-500 dark:text-zinc-400">
                <RefreshCw size={15} className="animate-spin text-indigo-600 dark:text-indigo-400" />
                Загрузка уроков...
              </div>
            ) : moduleGroups.length === 0 ? (
              <div className="p-3.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] text-xs text-zinc-500 dark:text-zinc-400 text-center">
                Доступных уроков пока нет
              </div>
            ) : (
              <div className="space-y-4">
                {/* Collapsible Module Accordion with Progress Bars */}
                <div className="border border-zinc-200/80 dark:border-white/10 rounded-xl divide-y divide-zinc-200/80 dark:divide-white/10 overflow-hidden">
                  {moduleGroups.map((group) => {
                    const isExpanded = expandedModules.has(group.key);
                    const doneInModule = group.lessons.filter((l) =>
                      completedLessonIds.has(l.id)
                    ).length;
                    const totalInModule = group.lessons.length;
                    const progressPct =
                      totalInModule > 0
                        ? Math.round((doneInModule / totalInModule) * 100)
                        : 0;
                    const isModuleComplete =
                      totalInModule > 0 && doneInModule === totalInModule;

                    return (
                      <div key={group.key} className="bg-white dark:bg-zinc-900/60">
                        <button
                          type="button"
                          onClick={() => toggleModule(group.key)}
                          className="w-full px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-white/[0.04] transition-colors space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <ChevronRight
                                size={14}
                                className={`text-zinc-400 shrink-0 transition-transform duration-150 ${
                                  isExpanded ? 'rotate-90' : ''
                                }`}
                              />
                              <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                                {group.title}
                              </span>
                            </div>
                            <span
                              className={`text-[11px] font-mono tabular-nums shrink-0 ${
                                isModuleComplete
                                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {doneInModule} / {totalInModule}
                            </span>
                          </div>
                          <div className="h-1 w-full bg-zinc-200/80 dark:bg-white/10 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isModuleComplete
                                  ? 'bg-emerald-500'
                                  : 'bg-indigo-600 dark:bg-indigo-500'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </button>

                        {isExpanded && (
                          <div className="p-1.5 space-y-0.5 bg-zinc-50/70 dark:bg-[#0B0F17]/50 border-t border-zinc-100 dark:border-white/[0.06]">
                            {group.lessons.map((lesson) => {
                              const isSelected = lesson.id === selectedLessonId;
                              const isDone = completedLessonIds.has(lesson.id);
                              const isHiddenPreview = isAdmin && lesson.is_visible === false;

                              return (
                                <button
                                  key={lesson.id}
                                  type="button"
                                  onClick={() => setSelectedLessonId(lesson.id)}
                                  className={`w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left text-xs transition-colors ${
                                    isSelected
                                      ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-medium'
                                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                                  }`}
                                >
                                  {isDone ? (
                                    <CheckCircle2
                                      size={14}
                                      className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                                    />
                                  ) : (
                                    <Circle
                                      size={14}
                                      className={`shrink-0 mt-0.5 ${
                                        isSelected
                                          ? 'text-indigo-500 dark:text-indigo-400'
                                          : 'text-zinc-300 dark:text-zinc-600'
                                      }`}
                                    />
                                  )}
                                  <span className="min-w-0 flex-1 leading-snug">
                                    {lesson.title}
                                    {isHiddenPreview && (
                                      <span className="ml-1.5 text-[10px] font-normal text-zinc-400 dark:text-zinc-500">
                                        (скрыт)
                                      </span>
                                    )}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Selected Lesson Actions */}
                {selectedLesson && (
                  <div className="space-y-3 pt-3 border-t border-zinc-200/80 dark:border-white/10">
                    <div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-1">
                        {activeTrack === 'python_stepik'
                          ? 'Поколение Python · 8 класс'
                          : 'MS Word · 7 класс'}
                        {selectedLesson.module_title?.trim()
                          ? ` · ${selectedLesson.module_title.trim()}`
                          : ''}
                      </p>
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                        {selectedLesson.title}
                      </h3>
                    </div>

                    {activeTrack === 'word' ? (
                      <div className="flex flex-col gap-2">
                        {isSafeUrl(selectedLesson.assignment_url) && (
                          <a
                            href={selectedLesson.assignment_url!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-colors font-medium text-xs shadow-xs whitespace-nowrap"
                          >
                            <ExternalLink size={13} />
                            Открыть задание
                          </a>
                        )}

                        {isSafeUrl(selectedLesson.instruction_url) && (
                          <a
                            href={selectedLesson.instruction_url!}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={handleInstructionOpened}
                            className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-200 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors font-medium text-xs border border-zinc-200/80 dark:border-white/10 whitespace-nowrap"
                          >
                            <ExternalLink size={13} />
                            Инструкция-метод
                          </a>
                        )}
                      </div>
                    ) : (
                      isSafeUrl(selectedLesson.stepik_url) && (
                        <a
                          href={selectedLesson.stepik_url!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-colors font-medium text-xs shadow-xs whitespace-nowrap"
                        >
                          Открыть задачу на Stepik
                          <ArrowUpRight size={14} />
                        </a>
                      )
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Student Tips Section */}
            {settings?.student_tips && (
              <div className="pt-4 border-t border-zinc-200/80 dark:border-white/10">
                <div className="bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/10 rounded-xl p-3.5">
                  <div className="flex items-center gap-2 mb-2.5">
                    <Lightbulb className="text-indigo-600 dark:text-indigo-400" size={14} />
                    <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Важно помнить
                    </h3>
                  </div>
                  <ul className="space-y-2">
                    {settings.student_tips
                      .split('\n')
                      .filter((tip) => tip.trim())
                      .map((tip, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2
                            className="text-zinc-400 dark:text-zinc-500 mt-0.5 shrink-0"
                            size={13}
                          />
                          <span className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                            {tip.trim()}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Center Panel: Kanban Board */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F8FAFC] dark:bg-[#0B0F17] transition-all duration-200 ease-out">
        <KanbanBoard
          userId={userId}
          lessonId={selectedLessonId}
          openedInstructionLessonIds={openedInstructionLessonIds}
          onAskAI={handleAskAI}
          onTasksUpdate={setTasks}
          leftToolbarSlot={
            !isLeftPanelOpen ? (
              <button
                type="button"
                onClick={() => setIsLeftPanelOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900/90 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap"
                title="Показать учебный план"
              >
                <PanelLeftOpen size={14} className="text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline">Уроки</span>
              </button>
            ) : null
          }
          rightToolbarSlot={
            !isRightPanelOpen ? (
              <button
                type="button"
                onClick={() => setIsRightPanelOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900/90 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:border-indigo-200 dark:hover:border-indigo-500/30 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors whitespace-nowrap"
                title="Открыть ИИ-наставника"
              >
                <PanelRightOpen size={14} className="text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline">ИИ-наставник</span>
              </button>
            ) : null
          }
        />
      </div>

      {/* Collapsible Right Panel: AI Mentor */}
      <AIChat
        userId={userId}
        selectedLesson={selectedLesson ?? null}
        activeTask={activeTask ?? null}
        settings={settings}
        isOpen={isRightPanelOpen}
        onToggleOpen={setIsRightPanelOpen}
        onClearActiveTask={() => setActiveTaskId(null)}
        onAIRequestLogged={(taskId, nextCount) => {
          setTasks((prev) =>
            prev.map((t) =>
              t.id === taskId ? { ...t, ai_requests_count: nextCount } : t
            )
          );
        }}
      />
    </div>
  );
}

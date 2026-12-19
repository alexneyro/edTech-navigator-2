import React, { useState, useEffect, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
  getLessons,
  addLesson,
  addLessonsBulk,
  updateLesson,
  deleteLesson,
  reorderLessons,
  toggleLessonVisibility,
  toggleModuleVisibility,
  deleteLessonsByModule,
} from '../services/dbService';
import {
  GradeLevel,
  Lesson,
  StepikCourseLesson,
  StepikCourseModule,
  StepikImportedTask,
  SubjectType,
} from '../types';
import { isSafeUrl } from '../utils/auth';
import {
  Plus,
  Trash2,
  FileText,
  ExternalLink,
  Pencil,
  Save,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  ChevronRight,
  Download,
  Check,
  X,
  AlertCircle,
  Eye,
  EyeOff,
  FolderOpen,
  Link2,
  BookOpen,
} from 'lucide-react';
import Modal from './Modal';
import ConfirmModal from './ConfirmModal';
import { useToast } from './Toast';

interface LessonFormState {
  title: string;
  description: string;
  module_title: string;
  is_visible: boolean;
  subject_type: SubjectType;
  grade: GradeLevel;
  assignment_url: string;
  instruction_url: string;
  stepik_url: string;
  stepik_lesson_id: string;
  stepik_step_id: string;
  hidden_context: string;
  order_index: number;
}

interface ModuleGroup {
  rawTitle: string;
  displayTitle: string;
  lessons: Lesson[];
}

type ImportMode = 'course' | 'lesson';

const DEFAULT_MODULE_LABEL = 'Без темы';

const emptyForm = (track: SubjectType, nextOrder = 1): LessonFormState => ({
  title: '',
  description: '',
  module_title: '',
  is_visible: true,
  subject_type: track,
  grade: track === 'python_stepik' ? 8 : 7,
  assignment_url: '',
  instruction_url: '',
  stepik_url: '',
  stepik_lesson_id: '',
  stepik_step_id: '',
  hidden_context: '',
  order_index: nextOrder,
});

function parseNumericOrString(value: string): number | string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function isStepikUrl(url: string): boolean {
  if (!isSafeUrl(url)) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.hostname === 'stepik.org' || parsed.hostname.endsWith('.stepik.org');
  } catch {
    return false;
  }
}

function normalizeStepikTasks(raw: unknown): StepikImportedTask[] {
  const list: unknown = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && 'tasks' in raw
    ? (raw as { tasks: unknown }).tasks
    : null;

  if (!Array.isArray(list)) return [];

  return list.map((item, idx) => {
    const row = (item ?? {}) as Record<string, unknown>;
    return {
      title:
        typeof row.title === 'string' && row.title.trim()
          ? row.title.trim()
          : `Задача ${idx + 1}`,
      description: typeof row.description === 'string' ? row.description : '',
      stepik_lesson_id:
        typeof row.stepik_lesson_id === 'number' || typeof row.stepik_lesson_id === 'string'
          ? row.stepik_lesson_id
          : null,
      stepik_step_id:
        typeof row.stepik_step_id === 'number' || typeof row.stepik_step_id === 'string'
          ? row.stepik_step_id
          : null,
      stepik_url:
        typeof row.stepik_url === 'string' && row.stepik_url.trim()
          ? row.stepik_url.trim()
          : null,
      hidden_context: typeof row.hidden_context === 'string' ? row.hidden_context : null,
    };
  });
}

function normalizeStepikCourseModules(raw: unknown): StepikCourseModule[] {
  const rawList: unknown = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && 'modules' in raw
    ? (raw as { modules: unknown }).modules
    : raw && typeof raw === 'object' && 'sections' in raw
    ? (raw as { sections: unknown }).sections
    : null;

  if (!Array.isArray(rawList)) return [];

  return rawList
    .map((modItem, modIdx) => {
      const mod = (modItem ?? {}) as Record<string, unknown>;
      const modId =
        typeof mod.id === 'number' || typeof mod.id === 'string'
          ? mod.id
          : `mod-${modIdx}`;
      const modTitle =
        typeof mod.title === 'string' && mod.title.trim()
          ? mod.title.trim()
          : `Модуль ${modIdx + 1}`;
      const rawLessons = Array.isArray(mod.lessons) ? mod.lessons : [];
      const lessons: StepikCourseLesson[] = rawLessons
        .map((lessonItem, lIdx) => {
          const l = (lessonItem ?? {}) as Record<string, unknown>;
          const id =
            typeof l.id === 'number' || typeof l.id === 'string'
              ? l.id
              : `${modId}-l-${lIdx}`;
          const title =
            typeof l.title === 'string' && l.title.trim()
              ? l.title.trim()
              : `Урок ${lIdx + 1}`;
          const rawUrl =
            typeof l.url === 'string' && l.url.trim()
              ? l.url.trim()
              : typeof l.stepik_url === 'string' && l.stepik_url.trim()
              ? l.stepik_url.trim()
              : typeof l.id === 'number' || (typeof l.id === 'string' && /^\d+$/.test(l.id))
              ? `https://stepik.org/lesson/${l.id}`
              : '';
          return { id, title, url: rawUrl };
        })
        .filter((l) => Boolean(l.url));

      return { id: modId, title: modTitle, lessons };
    })
    .filter((mod) => mod.lessons.length > 0);
}

interface ModuleCheckboxProps {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  disabled?: boolean;
}

function ModuleCheckbox({
  checked,
  indeterminate,
  onChange,
  disabled,
}: ModuleCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      onClick={(e) => e.stopPropagation()}
      className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500/30 cursor-pointer shrink-0"
    />
  );
}

export default function LessonManager() {
  const { showToast } = useToast();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [activeTrack, setActiveTrack] = useState<SubjectType>('word');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  // Saved lessons accordion state
  const [collapsedSavedModules, setCollapsedSavedModules] = useState<Set<string>>(
    new Set()
  );
  const [togglingVisibilityKey, setTogglingVisibilityKey] = useState<string | null>(null);
  const [moduleToDelete, setModuleToDelete] = useState<ModuleGroup | null>(null);

  // Manual lesson modal
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonToDelete, setLessonToDelete] = useState<string | null>(null);
  const [formData, setFormData] = useState<LessonFormState>(emptyForm('word'));

  // Stepik import mode switch
  const [importMode, setImportMode] = useState<ImportMode>('course');

  // Single-lesson Stepik import state
  const [stepikInputUrl, setStepikInputUrl] = useState('');
  const [singleLessonModuleTitle, setSingleLessonModuleTitle] = useState('');
  const [importing, setImporting] = useState(false);
  const [savingBulk, setSavingBulk] = useState(false);
  const [importError, setImportError] = useState('');
  const [importedTasks, setImportedTasks] = useState<StepikImportedTask[]>([]);
  const [selectedImportIndexes, setSelectedImportIndexes] = useState<Set<number>>(
    new Set()
  );

  // Full course Stepik import state
  const [courseUrl, setCourseUrl] = useState('');
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [courseError, setCourseError] = useState('');
  const [courseModules, setCourseModules] = useState<StepikCourseModule[]>([]);
  const [expandedCourseModules, setExpandedCourseModules] = useState<Set<string>>(
    new Set()
  );
  const [selectedCourseLessonUrls, setSelectedCourseLessonUrls] = useState<Set<string>>(
    new Set()
  );
  const [courseImportProgress, setCourseImportProgress] = useState<{
    done: number;
    total: number;
    currentTitle: string;
  } | null>(null);

  useEffect(() => {
    loadLessons();
  }, []);

  const showFeedback = (text: string, type: 'success' | 'error') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadLessons = async () => {
    setLoading(true);
    try {
      const data = await getLessons();
      setLessons(data);
    } catch (error) {
      console.error('Error loading lessons:', error);
      showFeedback('Не удалось загрузить список уроков.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const filteredLessons = useMemo(
    () =>
      lessons
        .filter((l) => l.subject_type === activeTrack)
        .sort((a, b) => a.order_index - b.order_index),
    [lessons, activeTrack]
  );

  const groupedLessons = useMemo<ModuleGroup[]>(() => {
    const map = new Map<string, Lesson[]>();
    for (const lesson of filteredLessons) {
      const rawTitle = lesson.module_title?.trim() || '';
      const existing = map.get(rawTitle);
      if (existing) {
        existing.push(lesson);
      } else {
        map.set(rawTitle, [lesson]);
      }
    }
    return Array.from(map.entries()).map(([rawTitle, items]) => ({
      rawTitle,
      displayTitle: rawTitle || DEFAULT_MODULE_LABEL,
      lessons: items,
    }));
  }, [filteredLessons]);

  const existingModuleTitles = useMemo(() => {
    const titles = new Set<string>();
    for (const lesson of filteredLessons) {
      const title = lesson.module_title?.trim();
      if (title) titles.add(title);
    }
    return Array.from(titles);
  }, [filteredLessons]);

  const wordCount = useMemo(
    () => lessons.filter((l) => l.subject_type === 'word').length,
    [lessons]
  );
  const pythonCount = useMemo(
    () => lessons.filter((l) => l.subject_type === 'python_stepik').length,
    [lessons]
  );

  // ---------- Course Import Handlers ----------
  const handleLoadCourseStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    setCourseError('');

    const cleanUrl = courseUrl.trim();
    if (!cleanUrl) {
      setCourseError('Вставьте ссылку на курс Stepik.');
      return;
    }

    if (!isStepikUrl(cleanUrl)) {
      setCourseError(
        'Укажите корректную ссылку на stepik.org (например: https://stepik.org/course/58852).'
      );
      return;
    }

    setLoadingCourse(true);
    try {
      const { data, error } = await supabase.functions.invoke('stepik-course', {
        body: { url: cleanUrl },
      });

      if (error) {
        console.error('stepik-course function error:', error);
        setCourseError(
          error.message ||
            'Не удалось загрузить структуру курса. Проверьте Edge Function stepik-course.'
        );
        return;
      }

      const modules = normalizeStepikCourseModules(data);
      if (modules.length === 0) {
        const msg =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error: unknown }).error)
            : '';
        setCourseError(
          msg || 'Не удалось найти модули и уроки по указанной ссылке на курс.'
        );
        setCourseModules([]);
        setExpandedCourseModules(new Set());
        setSelectedCourseLessonUrls(new Set());
        return;
      }

      setCourseModules(modules);
      setExpandedCourseModules(new Set([String(modules[0].id)]));
      setSelectedCourseLessonUrls(new Set());
    } catch (err) {
      console.error('Course structure load error:', err);
      setCourseError('Ошибка при обращении к серверной функции stepik-course.');
    } finally {
      setLoadingCourse(false);
    }
  };

  const toggleCourseModuleExpanded = (modId: string) => {
    setExpandedCourseModules((prev) => {
      const next = new Set(prev);
      if (next.has(modId)) {
        next.delete(modId);
      } else {
        next.add(modId);
      }
      return next;
    });
  };

  const toggleCourseModuleSelection = (mod: StepikCourseModule) => {
    setSelectedCourseLessonUrls((prev) => {
      const next = new Set(prev);
      const allInModSelected = mod.lessons.every((l) => next.has(l.url));
      if (allInModSelected) {
        mod.lessons.forEach((l) => next.delete(l.url));
      } else {
        mod.lessons.forEach((l) => next.add(l.url));
      }
      return next;
    });
  };

  const toggleCourseLessonSelection = (lessonUrl: string) => {
    setSelectedCourseLessonUrls((prev) => {
      const next = new Set(prev);
      if (next.has(lessonUrl)) {
        next.delete(lessonUrl);
      } else {
        next.add(lessonUrl);
      }
      return next;
    });
  };

  const allCourseLessons = useMemo(
    () =>
      courseModules.flatMap((mod) =>
        mod.lessons.map((lesson) => ({ moduleTitle: mod.title, lesson }))
      ),
    [courseModules]
  );

  const selectedCourseItems = useMemo(
    () => allCourseLessons.filter((item) => selectedCourseLessonUrls.has(item.lesson.url)),
    [allCourseLessons, selectedCourseLessonUrls]
  );

  const toggleAllCourseLessons = () => {
    if (
      allCourseLessons.length > 0 &&
      selectedCourseLessonUrls.size === allCourseLessons.length
    ) {
      setSelectedCourseLessonUrls(new Set());
    } else {
      setSelectedCourseLessonUrls(new Set(allCourseLessons.map((i) => i.lesson.url)));
    }
  };

  const handleImportSelectedCourseLessons = async () => {
    if (selectedCourseItems.length === 0) return;

    setCourseError('');
    const total = selectedCourseItems.length;
    setCourseImportProgress({
      done: 0,
      total,
      currentTitle: selectedCourseItems[0].lesson.title,
    });

    let nextOrder =
      filteredLessons.reduce((max, item) => Math.max(max, item.order_index || 0), 0) + 1;
    let totalTasksSaved = 0;
    let failedLessonsCount = 0;
    let emptyLessonsCount = 0;

    for (let i = 0; i < total; i++) {
      const { moduleTitle, lesson } = selectedCourseItems[i];
      setCourseImportProgress({
        done: i,
        total,
        currentTitle: lesson.title,
      });

      try {
        const { data, error } = await supabase.functions.invoke('stepik-import', {
          body: { url: lesson.url },
        });

        if (error) {
          console.error(`Error importing lesson ${lesson.url}:`, error);
          failedLessonsCount++;
          continue;
        }

        const tasks = normalizeStepikTasks(data);
        if (tasks.length === 0) {
          emptyLessonsCount++;
          continue;
        }

        const payload: Omit<Lesson, 'id'>[] = tasks.map((task) => ({
          title: task.title,
          description: task.description || '',
          subject_type: 'python_stepik',
          grade: 8,
          order_index: nextOrder++,
          module_title: moduleTitle,
          is_visible: true,
          assignment_url: null,
          instruction_url: null,
          stepik_lesson_id: task.stepik_lesson_id ?? null,
          stepik_step_id: task.stepik_step_id ?? null,
          stepik_url: task.stepik_url || null,
          hidden_context: task.hidden_context || null,
        }));

        await addLessonsBulk(payload);
        totalTasksSaved += payload.length;
      } catch (err) {
        console.error(`Unexpected error importing ${lesson.url}:`, err);
        failedLessonsCount++;
      } finally {
        setCourseImportProgress({
          done: i + 1,
          total,
          currentTitle: lesson.title,
        });
      }
    }

    await loadLessons();
    setCourseImportProgress(null);

    if (totalTasksSaved > 0) {
      const details: string[] = [];
      if (emptyLessonsCount > 0) details.push(`пустых уроков: ${emptyLessonsCount}`);
      if (failedLessonsCount > 0) details.push(`ошибок: ${failedLessonsCount}`);
      showFeedback(
        `Импортировано задач: ${totalTasksSaved} из ${total} уроков${
          details.length ? ` (${details.join(', ')})` : ''
        }.`,
        failedLessonsCount > 0 ? 'error' : 'success'
      );
      showToast(
        failedLessonsCount > 0
          ? `Задачи импортированы (${totalTasksSaved}), ошибок: ${failedLessonsCount}`
          : 'Задачи импортированы',
        failedLessonsCount > 0 ? 'info' : 'success'
      );
      setSelectedCourseLessonUrls(new Set());
    } else {
      setCourseError(
        failedLessonsCount > 0
          ? `Не удалось загрузить выбранные уроки (ошибок: ${failedLessonsCount}).`
          : 'В выбранных уроках не найдено задач для импорта.'
      );
    }
  };

  const handleResetCourseImport = () => {
    setCourseModules([]);
    setExpandedCourseModules(new Set());
    setSelectedCourseLessonUrls(new Set());
    setCourseError('');
    setCourseUrl('');
  };

  // ---------- Single-Lesson Stepik Import Handlers ----------
  const handleLoadFromStepik = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError('');

    const cleanUrl = stepikInputUrl.trim();
    if (!cleanUrl) {
      setImportError('Вставьте ссылку на урок Stepik.');
      return;
    }

    if (!isStepikUrl(cleanUrl)) {
      setImportError(
        'Укажите корректную ссылку на stepik.org (например: https://stepik.org/lesson/265081).'
      );
      return;
    }

    setImporting(true);
    try {
      const { data, error } = await supabase.functions.invoke('stepik-import', {
        body: { url: cleanUrl },
      });

      if (error) {
        console.error('Stepik import function error:', error);
        setImportError(
          error.message ||
            'Не удалось загрузить задачи. Проверьте Edge Function stepik-import.'
        );
        return;
      }

      const normalized = normalizeStepikTasks(data);
      if (normalized.length === 0) {
        const messageFromFn =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error: unknown }).error)
            : '';
        setImportError(
          messageFromFn || 'По этой ссылке не найдено задач для импорта.'
        );
        setImportedTasks([]);
        setSelectedImportIndexes(new Set());
        return;
      }

      setImportedTasks(normalized);
      setSelectedImportIndexes(new Set(normalized.map((_, idx) => idx)));
    } catch (err) {
      console.error('Stepik import error:', err);
      setImportError('Ошибка при обращении к серверной функции stepik-import.');
    } finally {
      setImporting(false);
    }
  };

  const toggleImportIndex = (idx: number) => {
    setSelectedImportIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const toggleAllImportTasks = () => {
    if (selectedImportIndexes.size === importedTasks.length) {
      setSelectedImportIndexes(new Set());
    } else {
      setSelectedImportIndexes(new Set(importedTasks.map((_, idx) => idx)));
    }
  };

  const handleSaveSelectedTasks = async () => {
    const selected = importedTasks.filter((_, idx) => selectedImportIndexes.has(idx));
    if (selected.length === 0) return;

    const baseOrder =
      filteredLessons.reduce((max, item) => Math.max(max, item.order_index || 0), 0) + 1;
    const trimmedModule = singleLessonModuleTitle.trim() || null;

    const payload: Omit<Lesson, 'id'>[] = selected.map((task, idx) => ({
      title: task.title,
      description: task.description || '',
      subject_type: 'python_stepik',
      grade: 8,
      order_index: baseOrder + idx,
      module_title: trimmedModule,
      is_visible: true,
      assignment_url: null,
      instruction_url: null,
      stepik_lesson_id: task.stepik_lesson_id ?? null,
      stepik_step_id: task.stepik_step_id ?? null,
      stepik_url: task.stepik_url || null,
      hidden_context: task.hidden_context || null,
    }));

    setSavingBulk(true);
    setImportError('');
    try {
      await addLessonsBulk(payload);
      setImportedTasks([]);
      setSelectedImportIndexes(new Set());
      setStepikInputUrl('');
      setSingleLessonModuleTitle('');
      await loadLessons();
      showFeedback(`Импортировано задач: ${payload.length}`, 'success');
      showToast('Задачи импортированы', 'success');
    } catch (error) {
      console.error('Error bulk saving Stepik tasks:', error);
      setImportError('Не удалось сохранить выбранные задачи в базу данных.');
    } finally {
      setSavingBulk(false);
    }
  };

  const handleClearImport = () => {
    setImportedTasks([]);
    setSelectedImportIndexes(new Set());
    setImportError('');
  };

  // ---------- Saved Modules & Lessons Handlers ----------
  const toggleSavedModule = (rawTitle: string) => {
    const key = `${activeTrack}::${rawTitle}`;
    setCollapsedSavedModules((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleToggleModuleVisibility = async (group: ModuleGroup) => {
    const allVisible = group.lessons.every((l) => l.is_visible !== false);
    const nextVisible = !allVisible;
    const key = `mod::${group.rawTitle}`;

    setTogglingVisibilityKey(key);
    setLessons((prev) =>
      prev.map((l) =>
        l.subject_type === activeTrack && (l.module_title?.trim() || '') === group.rawTitle
          ? { ...l, is_visible: nextVisible }
          : l
      )
    );

    try {
      await toggleModuleVisibility(group.rawTitle, activeTrack, nextVisible);
      showFeedback(
        nextVisible
          ? `Тема «${group.displayTitle}» открыта для учеников.`
          : `Тема «${group.displayTitle}» скрыта от учеников.`,
        'success'
      );
    } catch (error) {
      console.error('Error toggling module visibility:', error);
      showFeedback('Не удалось изменить видимость темы.', 'error');
      await loadLessons();
    } finally {
      setTogglingVisibilityKey(null);
    }
  };

  const handleToggleLessonVisibility = async (lesson: Lesson) => {
    const nextVisible = lesson.is_visible === false;
    const key = `lesson::${lesson.id}`;

    setTogglingVisibilityKey(key);
    setLessons((prev) =>
      prev.map((l) => (l.id === lesson.id ? { ...l, is_visible: nextVisible } : l))
    );

    try {
      await toggleLessonVisibility(lesson.id, nextVisible);
    } catch (error) {
      console.error('Error toggling lesson visibility:', error);
      showFeedback('Не удалось изменить видимость урока.', 'error');
      await loadLessons();
    } finally {
      setTogglingVisibilityKey(null);
    }
  };

  const confirmDeleteModule = async () => {
    if (!moduleToDelete) return;
    const target = moduleToDelete;
    setModuleToDelete(null);

    try {
      await deleteLessonsByModule(target.rawTitle, activeTrack);
      await loadLessons();
      showFeedback(`Тема «${target.displayTitle}» удалена.`, 'success');
    } catch (error) {
      console.error('Error deleting module:', error);
      showFeedback('Не удалось удалить тему.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title.trim()) return;

    const payload: Omit<Lesson, 'id'> = {
      title: formData.title.trim(),
      description: formData.description,
      module_title: formData.module_title.trim() || null,
      is_visible: formData.is_visible,
      subject_type: formData.subject_type,
      grade: formData.grade,
      order_index: Number.isFinite(Number(formData.order_index))
        ? Number(formData.order_index)
        : 1,
      assignment_url: formData.assignment_url.trim() || null,
      instruction_url: formData.instruction_url.trim() || null,
      stepik_lesson_id: parseNumericOrString(formData.stepik_lesson_id),
      stepik_step_id: parseNumericOrString(formData.stepik_step_id),
      stepik_url: formData.stepik_url.trim() || null,
      hidden_context: formData.hidden_context.trim() || null,
    };

    try {
      if (editingLessonId) {
        await updateLesson(editingLessonId, payload);
        showFeedback('Урок обновлён.', 'success');
        setEditingLessonId(null);
      } else {
        await addLesson(payload);
        showFeedback('Урок добавлен.', 'success');
      }

      setFormData(emptyForm(activeTrack, filteredLessons.length + 2));
      setIsFormModalOpen(false);
      await loadLessons();
    } catch (error) {
      console.error('Error saving lesson:', error);
      showFeedback('Ошибка при сохранении урока.', 'error');
    }
  };

  const handleEdit = (lesson: Lesson) => {
    setEditingLessonId(lesson.id);
    setFormData({
      title: lesson.title,
      description: lesson.description || '',
      module_title: lesson.module_title || '',
      is_visible: lesson.is_visible !== false,
      subject_type: lesson.subject_type || activeTrack,
      grade: ([7, 8, 9].includes(Number(lesson.grade))
        ? Number(lesson.grade)
        : lesson.subject_type === 'python_stepik'
        ? 8
        : 7) as GradeLevel,
      assignment_url: lesson.assignment_url || '',
      instruction_url: lesson.instruction_url || '',
      stepik_url: lesson.stepik_url || '',
      stepik_lesson_id:
        lesson.stepik_lesson_id !== null && lesson.stepik_lesson_id !== undefined
          ? String(lesson.stepik_lesson_id)
          : '',
      stepik_step_id:
        lesson.stepik_step_id !== null && lesson.stepik_step_id !== undefined
          ? String(lesson.stepik_step_id)
          : '',
      hidden_context: lesson.hidden_context || '',
      order_index: lesson.order_index,
    });
    setIsFormModalOpen(true);
  };

  const handleAddNew = () => {
    setEditingLessonId(null);
    const nextOrder =
      filteredLessons.reduce((max, item) => Math.max(max, item.order_index || 0), 0) + 1;
    setFormData(emptyForm(activeTrack, nextOrder));
    setIsFormModalOpen(true);
  };

  const handleCancelForm = () => {
    setIsFormModalOpen(false);
    setEditingLessonId(null);
  };

  const confirmDelete = async () => {
    if (!lessonToDelete) return;
    try {
      await deleteLesson(lessonToDelete);
      setLessonToDelete(null);
      await loadLessons();
      showFeedback('Запись удалена.', 'success');
    } catch (error) {
      console.error('Error deleting lesson:', error);
      showFeedback('Не удалось удалить урок.', 'error');
    }
  };

  const handleMove = async (lessonId: string, direction: 'up' | 'down') => {
    const index = filteredLessons.findIndex((l) => l.id === lessonId);
    if (index === -1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= filteredLessons.length) return;

    const reorderedTrack = [...filteredLessons];
    [reorderedTrack[index], reorderedTrack[targetIndex]] = [
      reorderedTrack[targetIndex],
      reorderedTrack[index],
    ];

    const updatedOrderItems = reorderedTrack.map((lesson, idx) => ({
      id: lesson.id,
      order_index: idx + 1,
    }));

    const orderMap = new Map(updatedOrderItems.map((i) => [i.id, i.order_index]));
    setLessons((prev) =>
      prev.map((lesson) =>
        orderMap.has(lesson.id)
          ? { ...lesson, order_index: orderMap.get(lesson.id)! }
          : lesson
      )
    );

    try {
      await reorderLessons(updatedOrderItems);
    } catch (error) {
      console.error('Error reordering lessons:', error);
      loadLessons();
    }
  };

  const inputClass =
    'w-full p-2.5 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none transition-colors';

  const isPythonTrack = activeTrack === 'python_stepik';
  const allSingleTasksSelected =
    importedTasks.length > 0 && selectedImportIndexes.size === importedTasks.length;
  const allCourseLessonsSelected =
    allCourseLessons.length > 0 &&
    selectedCourseLessonUrls.size === allCourseLessons.length;
  const isCourseImporting = courseImportProgress !== null;
  const progressPercent = courseImportProgress
    ? Math.round((courseImportProgress.done / courseImportProgress.total) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            Управление уроками
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Организуйте темы, видимость материалов для учеников и импорт со Stepik
          </p>
        </div>

        <button
          onClick={handleAddNew}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-colors text-xs font-medium whitespace-nowrap shrink-0"
        >
          <Plus size={16} />
          {isPythonTrack ? 'Добавить задачу вручную' : 'Добавить урок'}
        </button>
      </div>

      {/* Track Switcher */}
      <div className="inline-flex flex-wrap gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 rounded-lg">
        <button
          type="button"
          onClick={() => setActiveTrack('word')}
          className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            activeTrack === 'word'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          MS Word (7 класс)
          <span className="ml-1.5 text-[11px] opacity-60 tabular-nums">{wordCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTrack('python_stepik')}
          className={`px-3.5 py-2 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
            activeTrack === 'python_stepik'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          Поколение Python / Stepik (8 класс)
          <span className="ml-1.5 text-[11px] opacity-60 tabular-nums">{pythonCount}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Stepik Import Block (Python Track only) */}
      {isPythonTrack && (
        <section className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Download size={16} className="text-indigo-600 dark:text-indigo-400" />
                Импорт со Stepik
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                {importMode === 'course'
                  ? 'Загрузите дерево модулей целого курса и выберите нужные уроки'
                  : 'Вставьте ссылку на отдельный урок Stepik для предпросмотра задач'}
              </p>
            </div>

            {/* Import Mode Switch */}
            <div className="inline-flex gap-1 p-1 bg-zinc-100 dark:bg-zinc-800 rounded-lg self-start sm:self-auto shrink-0">
              <button
                type="button"
                disabled={isCourseImporting}
                onClick={() => setImportMode('course')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  importMode === 'course'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <BookOpen size={13} />
                По ссылке на курс
              </button>
              <button
                type="button"
                disabled={isCourseImporting}
                onClick={() => setImportMode('lesson')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  importMode === 'lesson'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Link2 size={13} />
                По ссылке на урок
              </button>
            </div>
          </div>

          {importMode === 'course' ? (
            <div className="space-y-4">
              <form
                onSubmit={handleLoadCourseStructure}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="url"
                  value={courseUrl}
                  onChange={(e) => setCourseUrl(e.target.value)}
                  placeholder="https://stepik.org/course/58852"
                  className={`${inputClass} flex-1 font-mono text-xs sm:text-sm`}
                  disabled={loadingCourse || isCourseImporting}
                  required
                />
                <button
                  type="submit"
                  disabled={loadingCourse || isCourseImporting || !courseUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 shrink-0"
                >
                  {loadingCourse ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      Загрузка курса...
                    </>
                  ) : (
                    <>
                      <FolderOpen size={15} />
                      Загрузить программу курса
                    </>
                  )}
                </button>
              </form>

              {courseError && (
                <div
                  className="flex items-start gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 px-3.5 py-2.5 rounded-lg text-xs"
                  role="alert"
                >
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{courseError}</span>
                </div>
              )}

              {courseImportProgress && (
                <div className="p-4 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-indigo-900 dark:text-indigo-200 tabular-nums">
                      Загружено {courseImportProgress.done} из {courseImportProgress.total}{' '}
                      уроков...
                    </span>
                    <span className="font-mono text-indigo-700 dark:text-indigo-300 tabular-nums">
                      {progressPercent}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-indigo-200/70 dark:bg-indigo-900/60 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80 truncate">
                    Текущий урок: {courseImportProgress.currentTitle}
                  </p>
                </div>
              )}

              {courseModules.length > 0 && (
                <div className="border border-zinc-200/80 dark:border-zinc-700 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200/80 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isCourseImporting}
                      onClick={toggleAllCourseLessons}
                      className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white disabled:opacity-50"
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                          allCourseLessonsSelected
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900'
                        }`}
                      >
                        {allCourseLessonsSelected && <Check size={11} strokeWidth={2.5} />}
                      </span>
                      <span className="tabular-nums">
                        Выбрано уроков: {selectedCourseLessonUrls.size} из{' '}
                        {allCourseLessons.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isCourseImporting}
                      onClick={handleResetCourseImport}
                      className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 disabled:opacity-50"
                    >
                      <X size={13} />
                      Сбросить
                    </button>
                  </div>

                  <div className="divide-y divide-zinc-200 dark:divide-white/10 max-h-96 overflow-y-auto custom-scrollbar">
                    {courseModules.map((mod) => {
                      const modKey = String(mod.id);
                      const isExpanded = expandedCourseModules.has(modKey);
                      const selectedInMod = mod.lessons.filter((l) =>
                        selectedCourseLessonUrls.has(l.url)
                      ).length;
                      const allModChecked =
                        mod.lessons.length > 0 && selectedInMod === mod.lessons.length;
                      const someModChecked =
                        selectedInMod > 0 && selectedInMod < mod.lessons.length;

                      return (
                        <div key={modKey} className="bg-white dark:bg-zinc-900">
                          <div
                            onClick={() => toggleCourseModuleExpanded(modKey)}
                            className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ModuleCheckbox
                                checked={allModChecked}
                                indeterminate={someModChecked}
                                onChange={() => toggleCourseModuleSelection(mod)}
                                disabled={isCourseImporting}
                              />
                              <ChevronRight
                                size={15}
                                className={`text-zinc-400 shrink-0 transition-transform duration-150 ${
                                  isExpanded ? 'rotate-90' : ''
                                }`}
                              />
                              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                                {mod.title}
                              </span>
                            </div>
                            <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                              {selectedInMod}/{mod.lessons.length}
                            </span>
                          </div>

                          {isExpanded && (
                            <div className="divide-y divide-zinc-100 dark:divide-white/10/70 bg-zinc-50/50 dark:bg-[#0B0F17]/40 border-t border-zinc-100 dark:border-white/10/80">
                              {mod.lessons.map((lesson) => {
                                const checked = selectedCourseLessonUrls.has(lesson.url);
                                return (
                                  <label
                                    key={`${modKey}-${lesson.id}`}
                                    className="flex items-center gap-3 pl-11 pr-4 py-2.5 cursor-pointer hover:bg-zinc-100/70 dark:hover:bg-zinc-800/40 transition-colors"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={isCourseImporting}
                                      onChange={() =>
                                        toggleCourseLessonSelection(lesson.url)
                                      }
                                      className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500/30 shrink-0"
                                    />
                                    <span className="text-xs text-zinc-700 dark:text-zinc-300 flex-1 min-w-0 truncate">
                                      {lesson.title}
                                    </span>
                                    {isSafeUrl(lesson.url) && (
                                      <a
                                        href={lesson.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        className="text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 shrink-0"
                                        title="Открыть урок на Stepik"
                                      >
                                        <ExternalLink size={13} />
                                      </a>
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="px-4 py-3 bg-zinc-50 dark:bg-zinc-800/60 border-t border-zinc-200/80 dark:border-zinc-700 flex items-center justify-between gap-3">
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Импортированные задачи сохранятся с названиями модулей и будут видны
                      ученикам
                    </p>
                    <button
                      type="button"
                      onClick={handleImportSelectedCourseLessons}
                      disabled={isCourseImporting || selectedCourseLessonUrls.size === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isCourseImporting ? (
                        <>
                          <RefreshCw size={14} className="animate-spin" />
                          Импорт...
                        </>
                      ) : (
                        <>
                          <Download size={14} />
                          Импортировать выбранные уроки
                          {selectedCourseLessonUrls.size > 0
                            ? ` (${selectedCourseLessonUrls.size})`
                            : ''}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <form
                onSubmit={handleLoadFromStepik}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="url"
                  value={stepikInputUrl}
                  onChange={(e) => setStepikInputUrl(e.target.value)}
                  placeholder="https://stepik.org/lesson/265081"
                  className={`${inputClass} flex-1 font-mono text-xs sm:text-sm`}
                  disabled={importing || savingBulk}
                  required
                />
                <button
                  type="submit"
                  disabled={importing || savingBulk || !stepikInputUrl.trim()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 shrink-0"
                >
                  {importing ? (
                    <>
                      <RefreshCw size={15} className="animate-spin" />
                      Загрузка...
                    </>
                  ) : (
                    <>
                      <Download size={15} />
                      Загрузить задачи со Stepik
                    </>
                  )}
                </button>
              </form>

              {importError && (
                <div
                  className="flex items-start gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 px-3.5 py-2.5 rounded-lg text-xs"
                  role="alert"
                >
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {importedTasks.length > 0 && (
                <div className="border border-zinc-200/80 dark:border-zinc-700 rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-200/80 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={toggleAllImportTasks}
                      className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-white"
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border transition-colors ${
                          allSingleTasksSelected
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900'
                        }`}
                      >
                        {allSingleTasksSelected && <Check size={11} strokeWidth={2.5} />}
                      </span>
                      <span className="tabular-nums">
                        Выбрано {selectedImportIndexes.size} из {importedTasks.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleClearImport}
                      className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                    >
                      <X size={13} />
                      Сбросить
                    </button>
                  </div>

                  <div className="px-4 py-3 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-white/10">
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Тема / модуль (необязательно)
                    </label>
                    <input
                      type="text"
                      value={singleLessonModuleTitle}
                      onChange={(e) => setSingleLessonModuleTitle(e.target.value)}
                      list="existing-module-titles"
                      placeholder="Например: Условный оператор"
                      className={`${inputClass} py-2 text-xs`}
                    />
                  </div>

                  <div className="divide-y divide-zinc-200 dark:divide-white/10 max-h-80 overflow-y-auto custom-scrollbar">
                    {importedTasks.map((task, idx) => {
                      const checked = selectedImportIndexes.has(idx);
                      return (
                        <label
                          key={`${task.stepik_step_id ?? idx}-${idx}`}
                          className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                            checked
                              ? 'bg-white dark:bg-zinc-900'
                              : 'bg-zinc-50/70 dark:bg-[#0B0F17]/50 opacity-65'
                          } hover:bg-zinc-50 dark:hover:bg-zinc-800/40`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleImportIndex(idx)}
                            className="mt-0.5 h-4 w-4 rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500/30"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-sm">
                              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                {task.title}
                              </span>
                              {task.stepik_step_id && (
                                <span className="text-xs font-mono text-zinc-400 dark:text-zinc-500">
                                  step {task.stepik_step_id}
                                </span>
                              )}
                            </div>
                            {task.hidden_context && (
                              <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                                {task.hidden_context}
                              </p>
                            )}
                            {isSafeUrl(task.stepik_url) && (
                              <a
                                href={task.stepik_url!}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                              >
                                <ExternalLink size={11} />
                                Открыть шаг на Stepik
                              </a>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="px-4 py-3 bg-zinc-50 dark:bg-zinc-800/60 border-t border-zinc-200/80 dark:border-zinc-700 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleSaveSelectedTasks}
                      disabled={savingBulk || selectedImportIndexes.size === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
                    >
                      {savingBulk ? (
                        <>
                          <RefreshCw size={14} className="animate-spin" />
                          Сохранение...
                        </>
                      ) : (
                        <>
                          <Save size={14} />
                          Сохранить выбранные в базу ({selectedImportIndexes.size})
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Saved Lessons Grouped by Module */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
            <FileText size={17} className="text-indigo-600 dark:text-indigo-400" />
            {isPythonTrack ? 'Задачи Stepik (8 класс)' : 'Уроки MS Word (7 класс)'}
          </h3>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            Тем: {groupedLessons.length} · Всего: {filteredLessons.length}
          </span>
        </div>

        {loading ? (
          <div className="flex justify-center p-10">
            <RefreshCw className="animate-spin text-indigo-600 dark:text-indigo-400" size={22} />
          </div>
        ) : filteredLessons.length === 0 ? (
          <div className="text-center py-12 px-4 text-zinc-500 dark:text-zinc-400 text-sm">
            <FileText size={36} className="mx-auto mb-2.5 text-zinc-300 dark:text-zinc-700" />
            <p>
              {isPythonTrack
                ? 'Задач Stepik пока нет. Импортируйте курс или урок по ссылке выше, либо добавьте задачу вручную.'
                : 'Уроков MS Word пока нет. Нажмите «Добавить урок», чтобы начать.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-white/10">
            {groupedLessons.map((group) => {
              const collapseKey = `${activeTrack}::${group.rawTitle}`;
              const isExpanded = !collapsedSavedModules.has(collapseKey);
              const visibleCount = group.lessons.filter(
                (l) => l.is_visible !== false
              ).length;
              const allVisible = visibleCount === group.lessons.length;
              const isModuleBusy = togglingVisibilityKey === `mod::${group.rawTitle}`;

              return (
                <div key={collapseKey}>
                  {/* Module Header */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-5 py-3 bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200/80/80 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => toggleSavedModule(group.rawTitle)}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <ChevronRight
                        size={16}
                        className={`text-zinc-400 shrink-0 transition-transform duration-150 ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                      />
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {group.displayTitle}
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                        · {group.lessons.length}
                      </span>
                      {!allVisible && (
                        <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          · видно {visibleCount}
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isModuleBusy}
                        onClick={() => handleToggleModuleVisibility(group)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap disabled:opacity-50 ${
                          allVisible
                            ? 'bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-700 text-emerald-700 dark:text-emerald-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            : 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                        }`}
                        title={
                          allVisible
                            ? 'Скрыть всю тему от учеников'
                            : 'Показать всю тему ученикам'
                        }
                      >
                        {allVisible ? <Eye size={13} /> : <EyeOff size={13} />}
                        {allVisible ? 'Видно ученикам' : 'Скрыто'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setModuleToDelete(group)}
                        className="p-1.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                        title="Удалить всю тему"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Module Lessons */}
                  {isExpanded && (
                    <div className="divide-y divide-zinc-200/80 dark:divide-white/10/80">
                      {group.lessons.map((lesson) => {
                        const globalIndex = filteredLessons.findIndex(
                          (item) => item.id === lesson.id
                        );
                        const isVisible = lesson.is_visible !== false;
                        const isLessonBusy =
                          togglingVisibilityKey === `lesson::${lesson.id}`;

                        return (
                          <div
                            key={lesson.id}
                            className={`flex items-center justify-between px-5 pl-9 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors gap-4 ${
                              isVisible ? '' : 'opacity-65'
                            }`}
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                                  #{lesson.order_index}
                                </span>
                                <h4 className="font-medium text-zinc-900 dark:text-zinc-100">
                                  {lesson.title}
                                </h4>
                                <span
                                  className="text-zinc-300 dark:text-zinc-700"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                                  {lesson.grade} кл.
                                </span>
                                {!isVisible && (
                                  <>
                                    <span
                                      className="text-zinc-300 dark:text-zinc-700"
                                      aria-hidden="true"
                                    >
                                      ·
                                    </span>
                                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                                      Скрыт
                                    </span>
                                  </>
                                )}
                              </div>

                              {lesson.description && (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-xl mt-0.5">
                                  {lesson.description}
                                </p>
                              )}

                              {lesson.hidden_context && (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-1 max-w-xl">
                                  Контекст для ИИ: {lesson.hidden_context}
                                </p>
                              )}

                              <div className="flex flex-wrap gap-3 mt-1.5">
                                {isSafeUrl(lesson.assignment_url) && (
                                  <a
                                    href={lesson.assignment_url!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <ExternalLink size={12} /> Задание
                                  </a>
                                )}
                                {isSafeUrl(lesson.instruction_url) && (
                                  <a
                                    href={lesson.instruction_url!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <ExternalLink size={12} /> Инструкция
                                  </a>
                                )}
                                {isSafeUrl(lesson.stepik_url) && (
                                  <a
                                    href={lesson.stepik_url!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    <ExternalLink size={12} /> Stepik
                                  </a>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <div className="flex flex-col">
                                <button
                                  type="button"
                                  onClick={() => handleMove(lesson.id, 'up')}
                                  disabled={globalIndex <= 0}
                                  className="p-0.5 text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 disabled:opacity-30 transition-colors"
                                  title="Переместить вверх"
                                >
                                  <ChevronUp size={15} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMove(lesson.id, 'down')}
                                  disabled={
                                    globalIndex === -1 ||
                                    globalIndex >= filteredLessons.length - 1
                                  }
                                  className="p-0.5 text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 disabled:opacity-30 transition-colors"
                                  title="Переместить вниз"
                                >
                                  <ChevronDown size={15} />
                                </button>
                              </div>
                              <div className="w-px h-7 bg-zinc-200 dark:bg-zinc-800 mx-1" />
                              <button
                                type="button"
                                disabled={isLessonBusy}
                                onClick={() => handleToggleLessonVisibility(lesson)}
                                className={`p-2 rounded-lg transition-colors disabled:opacity-50 ${
                                  isVisible
                                    ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                    : 'text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                }`}
                                title={
                                  isVisible ? 'Скрыть от учеников' : 'Показать ученикам'
                                }
                              >
                                {isVisible ? <Eye size={16} /> : <EyeOff size={16} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEdit(lesson)}
                                className="p-2 text-zinc-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors"
                                title="Редактировать"
                              >
                                <Pencil size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setLessonToDelete(lesson.id)}
                                className="p-2 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                                title="Удалить"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Datalist for module title suggestions */}
      <datalist id="existing-module-titles">
        {existingModuleTitles.map((title) => (
          <option key={title} value={title} />
        ))}
      </datalist>

      <Modal
        isOpen={isFormModalOpen}
        onClose={handleCancelForm}
        title={
          editingLessonId
            ? 'Редактировать материал'
            : isPythonTrack
            ? 'Добавить задачу Stepik'
            : 'Добавить урок MS Word'
        }
        footer={
          <>
            <button
              onClick={handleCancelForm}
              className="px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
            >
              Отмена
            </button>
            <button
              onClick={handleSubmit}
              disabled={!formData.title.trim()}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 rounded-lg inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {editingLessonId ? <Save size={15} /> : <Plus size={15} />}
              {editingLessonId ? 'Сохранить' : 'Добавить'}
            </button>
          </>
        }
      >
        <form
          onSubmit={handleSubmit}
          className="space-y-4 max-h-[65vh] overflow-y-auto pr-1 custom-scrollbar"
        >
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Название
            </label>
            <input
              autoFocus
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className={inputClass}
              placeholder={
                formData.subject_type === 'python_stepik'
                  ? 'Например: Задача 1 — Привет, мир!'
                  : 'Урок 1: Введение'
              }
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Тема / модуль
              </label>
              <input
                type="text"
                list="existing-module-titles"
                value={formData.module_title}
                onChange={(e) =>
                  setFormData({ ...formData, module_title: e.target.value })
                }
                className={inputClass}
                placeholder="Например: Введение в Python"
              />
            </div>
            <label className="flex items-center gap-2.5 h-[42px] px-3 rounded-lg border border-zinc-200/80 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formData.is_visible}
                onChange={(e) =>
                  setFormData({ ...formData, is_visible: e.target.checked })
                }
                className="h-4 w-4 rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500/30"
              />
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                Видно ученикам
              </span>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Трек
              </label>
              <select
                value={formData.subject_type}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    subject_type: e.target.value as SubjectType,
                  })
                }
                className={inputClass}
              >
                <option value="word">MS Word</option>
                <option value="python_stepik">Python / Stepik</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Класс
              </label>
              <select
                value={formData.grade}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    grade: Number(e.target.value) as GradeLevel,
                  })
                }
                className={inputClass}
              >
                <option value={7}>7 класс</option>
                <option value={8}>8 класс</option>
                <option value={9}>9 класс</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Порядок
              </label>
              <input
                type="number"
                min={1}
                value={formData.order_index}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    order_index: Number(e.target.value) || 1,
                  })
                }
                className={`${inputClass} tabular-nums`}
              />
            </div>
          </div>

          {formData.subject_type === 'word' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Ссылка на файл задания
                </label>
                <input
                  type="url"
                  value={formData.assignment_url}
                  onChange={(e) =>
                    setFormData({ ...formData, assignment_url: e.target.value })
                  }
                  className={inputClass}
                  placeholder="https://..."
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Ссылка на инструкцию (PDF)
                </label>
                <input
                  type="url"
                  value={formData.instruction_url}
                  onChange={(e) =>
                    setFormData({ ...formData, instruction_url: e.target.value })
                  }
                  className={inputClass}
                  placeholder="https://..."
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Ссылка на задачу Stepik
                </label>
                <input
                  type="url"
                  value={formData.stepik_url}
                  onChange={(e) =>
                    setFormData({ ...formData, stepik_url: e.target.value })
                  }
                  className={`${inputClass} font-mono text-xs`}
                  placeholder="https://stepik.org/lesson/.../step/..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    ID урока Stepik
                  </label>
                  <input
                    type="text"
                    value={formData.stepik_lesson_id}
                    onChange={(e) =>
                      setFormData({ ...formData, stepik_lesson_id: e.target.value })
                    }
                    className={`${inputClass} font-mono text-xs`}
                    placeholder="265081"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    ID шага Stepik
                  </label>
                  <input
                    type="text"
                    value={formData.stepik_step_id}
                    onChange={(e) =>
                      setFormData({ ...formData, stepik_step_id: e.target.value })
                    }
                    className={`${inputClass} font-mono text-xs`}
                    placeholder="1"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Описание
            </label>
            <textarea
              value={formData.description}
              onChange={(e) =>
                setFormData({ ...formData, description: e.target.value })
              }
              className={inputClass}
              rows={2}
              placeholder="Краткое описание для списка..."
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Скрытый контекст для ИИ (не виден ученикам)
            </label>
            <textarea
              value={formData.hidden_context}
              onChange={(e) =>
                setFormData({ ...formData, hidden_context: e.target.value })
              }
              className={inputClass}
              rows={4}
              placeholder="Условие задачи и методические подсказки для ИИ-помощника..."
            />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={!!lessonToDelete}
        title="Удалить урок?"
        message="Это действие нельзя отменить. Задачи, привязанные к этому уроку, останутся в базе."
        onConfirm={confirmDelete}
        onCancel={() => setLessonToDelete(null)}
      />

      <ConfirmModal
        isOpen={!!moduleToDelete}
        title={`Удалить тему «${moduleToDelete?.displayTitle ?? ''}»?`}
        message={`Будут удалены все уроки в этой теме (${moduleToDelete?.lessons.length ?? 0} шт.). Это действие нельзя отменить.`}
        confirmText="Удалить тему"
        onConfirm={confirmDeleteModule}
        onCancel={() => setModuleToDelete(null)}
      />
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { supabase } from '../lib/supabase';
import {
  deleteClassAnalyticsReport,
  getAllTasks,
  getAllUsers,
  getClassAnalyticsReports,
  getClasses,
  getLessons,
  getUserQuestionLogs,
  saveClassAnalyticsReport,
} from '../services/dbService';
import {
  ClassAnalyticsReport,
  ClassGroup,
  Lesson,
  ReflectionHelpType,
  Task,
  UserProfile,
} from '../types';
import MarkdownReport from './MarkdownReport';
import ConfirmModal from './ConfirmModal';
import { useToast } from './Toast';
import {
  AlertCircle,
  BarChart3,
  Bot,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

const HELP_TYPE_LABELS: Record<ReflectionHelpType, string> = {
  self: 'Сам',
  ai: 'Помог ИИ',
  teacher: 'Звал учителя',
};

const EXPORT_COLUMNS = [
  'student_id',
  'task_id',
  'planning_time_sec',
  'checklist_count',
  'checklist_text',
  'instruction_opened',
  'ai_requests_count',
  'reflection_help_type',
  'reflection_difficulty_text',
  'completed_at',
] as const;

const SUMMARY_COLUMNS = [
  'student_id',
  'completed_tasks',
  'avg_planning_sec',
  'avg_checklist_count',
  'total_ai_requests',
  'self_solved_pct',
] as const;

type ExportColumnKey = (typeof EXPORT_COLUMNS)[number];
type SummaryColumnKey = (typeof SUMMARY_COLUMNS)[number];

interface ExportRow {
  user_id: string;
  student_id: string;
  task_id: string;
  planning_time_sec: number;
  checklist_count: number;
  checklist_text: string;
  instruction_opened: 0 | 1;
  ai_requests_count: number;
  reflection_help_type: string;
  reflection_difficulty_text: string;
  completed_at: string;
}

interface StudentSummaryRow {
  student_id: string;
  completed_tasks: number;
  avg_planning_sec: number;
  avg_checklist_count: number;
  total_ai_requests: number;
  self_solved_pct: number;
}

interface AnonymizedStudentInfo {
  code: string;
  login: string;
  fullName: string;
  className: string;
}

const CYRILLIC_MAP: Record<string, string> = {
  а: 'A',
  б: 'B',
  в: 'V',
  г: 'G',
  д: 'D',
  е: 'E',
  ё: 'E',
  ж: 'ZH',
  з: 'Z',
  и: 'I',
  й: 'Y',
  к: 'K',
  л: 'L',
  м: 'M',
  н: 'N',
  о: 'O',
  п: 'P',
  р: 'R',
  с: 'S',
  т: 'T',
  у: 'U',
  ф: 'F',
  х: 'KH',
  ц: 'TS',
  ч: 'CH',
  ш: 'SH',
  щ: 'SHCH',
  ъ: '',
  ы: 'Y',
  ь: '',
  э: 'E',
  ю: 'YU',
  я: 'YA',
};

function sanitizeClassPrefix(className?: string): string {
  if (!className || !className.trim()) return 'NOCLS';
  // Use the leading token (e.g. "8А" from "8А класс") before transliterating
  const firstToken = className.trim().split(/[\s(,/]+/)[0] || className.trim();
  const translit = firstToken
    .toLowerCase()
    .split('')
    .map((ch) => (ch in CYRILLIC_MAP ? CYRILLIC_MAP[ch] : ch.toUpperCase()))
    .join('')
    .replace(/[^A-Z0-9]/g, '');

  return translit.slice(0, 8) || 'CLS';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function escapeCsvCell(value: string | number): string {
  let str = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[;"\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildExportFilename(ext: 'csv' | 'xlsx', anonymized: boolean): string {
  const now = new Date();
  const datePart = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(
    now.getDate()
  )}`;
  const suffix = anonymized ? '_anon' : '';
  return `digital_footprint${suffix}_${datePart}.${ext}`;
}

function extractReportMarkdown(data: unknown): string | null {
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }
  if (!data || typeof data !== 'object') {
    return null;
  }
  const record = data as Record<string, unknown>;
  const candidates = [
    record.report_markdown,
    record.report,
    record.markdown,
    record.content,
    record.reply,
    record.message,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

export default function AnalyticsPanel() {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reports, setReports] = useState<ClassAnalyticsReport[]>([]);

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [selectedLessonId, setSelectedLessonId] = useState<string>('all');
  const [anonymize, setAnonymize] = useState(false);

  // AI Class Summary state
  const [generatingAI, setGeneratingAI] = useState(false);
  const [aiError, setAiError] = useState('');
  const [activeReport, setActiveReport] = useState<ClassAnalyticsReport | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [reportToDelete, setReportToDelete] = useState<ClassAnalyticsReport | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const [classesData, usersData, lessonsData, tasksData] = await Promise.all([
        getClasses(),
        getAllUsers(),
        getLessons(),
        getAllTasks(),
      ]);
      setClasses(classesData);
      setUsers(usersData);
      setLessons(lessonsData);
      setTasks(tasksData);
    } catch (error) {
      console.error('Error loading analytics data:', error);
      setErrorMessage('Не удалось загрузить данные для аналитики.');
    } finally {
      setLoading(false);
    }

    try {
      const reportsData = await getClassAnalyticsReports();
      setReports(reportsData);
    } catch (reportsError) {
      console.error('Error loading class_analytics history:', reportsError);
    }
  };

  const classMap = useMemo(
    () => new Map<string, ClassGroup>(classes.map((c) => [c.id, c])),
    [classes]
  );
  const userMap = useMemo(
    () => new Map<string, UserProfile>(users.map((u) => [u.id, u])),
    [users]
  );
  const lessonMap = useMemo(
    () => new Map<string, Lesson>(lessons.map((l) => [l.id, l])),
    [lessons]
  );

  // Stable anonymized code map across all users, sorted by login inside each class
  const anonymizationMap = useMemo(() => {
    const map = new Map<string, AnonymizedStudentInfo>();
    const classBuckets = new Map<string, UserProfile[]>();

    for (const user of users) {
      const key = user.class_id || '__none__';
      const bucket = classBuckets.get(key);
      if (bucket) {
        bucket.push(user);
      } else {
        classBuckets.set(key, [user]);
      }
    }

    // Ensure unique class prefixes even if two classes sanitize to the same string
    const prefixCounts = new Map<string, number>();
    const orderedKeys = Array.from(classBuckets.keys()).sort((a, b) =>
      a.localeCompare(b, 'ru')
    );

    for (const classKey of orderedKeys) {
      const cls = classKey !== '__none__' ? classMap.get(classKey) : undefined;
      const basePrefix = sanitizeClassPrefix(cls?.name);
      const count = (prefixCounts.get(basePrefix) ?? 0) + 1;
      prefixCounts.set(basePrefix, count);
      const uniquePrefix = count > 1 ? `${basePrefix}_${count}` : basePrefix;

      const sortedUsers = [...(classBuckets.get(classKey) || [])].sort((a, b) => {
        const cmp = (a.login || '').localeCompare(b.login || '', 'ru');
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      });

      sortedUsers.forEach((user, idx) => {
        map.set(user.id, {
          code: `S_${uniquePrefix}_${pad2(idx + 1)}`,
          login: user.login || user.id.slice(0, 8),
          fullName: user.full_name || user.login || '',
          className: cls?.name || 'Без класса',
        });
      });
    }

    return map;
  }, [users, classMap]);

  const getStudentIdLabel = (userId: string): string => {
    if (anonymize) {
      const info = anonymizationMap.get(userId);
      if (info) return info.code;
      return `S_UNK_${userId.slice(0, 6).toUpperCase()}`;
    }

    const student = userMap.get(userId);
    const cls = student?.class_id ? classMap.get(student.class_id) : undefined;
    const studentLogin = student?.login || userId.slice(0, 8);
    return cls ? `${studentLogin} (${cls.name})` : studentLogin;
  };

  const filteredUserIds = useMemo(() => {
    if (selectedClassId === 'all') return undefined;
    if (selectedClassId === 'none') {
      return users.filter((u) => !u.class_id).map((u) => u.id);
    }
    return users.filter((u) => u.class_id === selectedClassId).map((u) => u.id);
  }, [users, selectedClassId]);

  const filteredTasks = useMemo<Task[]>(() => {
    return tasks.filter((task) => {
      const student = userMap.get(task.user_id);
      if (selectedClassId === 'none') {
        if (student?.class_id) return false;
      } else if (selectedClassId !== 'all') {
        if (student?.class_id !== selectedClassId) return false;
      }

      if (selectedLessonId !== 'all') {
        if (task.lesson_id !== selectedLessonId) return false;
      }

      return true;
    });
  }, [tasks, userMap, selectedClassId, selectedLessonId]);

  const filteredRows = useMemo<ExportRow[]>(() => {
    return filteredTasks.map((task) => {
      const lesson = task.lesson_id ? lessonMap.get(task.lesson_id) : undefined;

      const taskIdLabel =
        lesson?.subject_type === 'python_stepik' &&
        lesson.stepik_step_id !== null &&
        lesson.stepik_step_id !== undefined &&
        String(lesson.stepik_step_id).trim() !== ''
          ? String(lesson.stepik_step_id)
          : lesson?.title || task.title;

      const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
      const checklistText = subtasks
        .map((s) => (s?.text || '').trim())
        .filter(Boolean)
        .join('; ');

      const helpType = task.reflection_help_type
        ? HELP_TYPE_LABELS[task.reflection_help_type] || ''
        : '';

      return {
        user_id: task.user_id,
        student_id: getStudentIdLabel(task.user_id),
        task_id: taskIdLabel,
        planning_time_sec: Number(task.planning_time_sec ?? 0),
        checklist_count: subtasks.length,
        checklist_text: checklistText,
        instruction_opened: task.instruction_opened ? 1 : 0,
        ai_requests_count: Number(task.ai_requests_count ?? 0),
        reflection_help_type: helpType,
        reflection_difficulty_text: task.reflection_difficulty_text || '',
        completed_at: formatDateTime(task.completed_at),
      };
    });
  }, [filteredTasks, lessonMap, userMap, classMap, anonymize, anonymizationMap]);

  // Per-student aggregated summary for SPSS (Mann-Whitney / Spearman)
  const studentSummaryRows = useMemo<StudentSummaryRow[]>(() => {
    const byUser = new Map<string, Task[]>();
    for (const task of filteredTasks) {
      const list = byUser.get(task.user_id);
      if (list) {
        list.push(task);
      } else {
        byUser.set(task.user_id, [task]);
      }
    }

    return Array.from(byUser.entries())
      .map(([userId, userTasks]) => {
        const completedTasks = userTasks.filter((t) => t.status === 'done');
        const completedCount = completedTasks.length;

        const totalPlanning = userTasks.reduce(
          (sum, t) => sum + Number(t.planning_time_sec ?? 0),
          0
        );
        const avgPlanning =
          userTasks.length > 0
            ? Math.round((totalPlanning / userTasks.length) * 10) / 10
            : 0;

        const totalChecklist = userTasks.reduce(
          (sum, t) => sum + (Array.isArray(t.subtasks) ? t.subtasks.length : 0),
          0
        );
        const avgChecklist =
          userTasks.length > 0
            ? Math.round((totalChecklist / userTasks.length) * 100) / 100
            : 0;

        const totalAI = userTasks.reduce(
          (sum, t) => sum + Number(t.ai_requests_count ?? 0),
          0
        );

        const selfSolvedCount = userTasks.filter(
          (t) => t.status === 'done' && t.reflection_help_type === 'self'
        ).length;
        const selfSolvedPct =
          completedCount > 0
            ? Math.round((selfSolvedCount / completedCount) * 1000) / 10
            : 0;

        return {
          student_id: getStudentIdLabel(userId),
          completed_tasks: completedCount,
          avg_planning_sec: avgPlanning,
          avg_checklist_count: avgChecklist,
          total_ai_requests: totalAI,
          self_solved_pct: selfSolvedPct,
        };
      })
      .sort((a, b) => a.student_id.localeCompare(b.student_id, 'ru'));
  }, [filteredTasks, userMap, classMap, anonymize, anonymizationMap]);

  const completedCount = useMemo(
    () => filteredRows.filter((r) => Boolean(r.completed_at)).length,
    [filteredRows]
  );

  const avgPlanningSec = useMemo(() => {
    if (filteredRows.length === 0) return 0;
    const total = filteredRows.reduce((sum, r) => sum + r.planning_time_sec, 0);
    return Math.round(total / filteredRows.length);
  }, [filteredRows]);

  const canGenerateAI =
    !generatingAI &&
    !loading &&
    ((selectedClassId !== 'all' && selectedClassId !== 'none') ||
      filteredRows.length > 0);

  const handleGenerateAIAnalysis = async () => {
    if (!canGenerateAI) return;
    setGeneratingAI(true);
    setAiError('');

    const selectedClassObj =
      selectedClassId !== 'all' && selectedClassId !== 'none'
        ? classMap.get(selectedClassId)
        : undefined;
    const selectedLessonObj =
      selectedLessonId !== 'all' ? lessonMap.get(selectedLessonId) : undefined;

    const className = selectedClassObj
      ? `${selectedClassObj.name} (${selectedClassObj.grade} класс)`
      : selectedClassId === 'none'
      ? 'Ученики без класса'
      : 'Все классы';
    const lessonTitle = selectedLessonObj ? selectedLessonObj.title : 'Все уроки';

    try {
      const tasksSummaryLines = filteredRows.slice(0, 80).map((row) => {
        const parts = [
          `Ученик: ${row.student_id}`,
          `Задача: ${row.task_id}`,
          `Планирование: ${row.planning_time_sec}с`,
          `Чек-лист (${row.checklist_count}): ${row.checklist_text || 'нет'}`,
          `Инструкция: ${row.instruction_opened ? 'да' : 'нет'}`,
          `Запросов к ИИ: ${row.ai_requests_count}`,
        ];
        if (row.reflection_help_type) {
          parts.push(`Помощь: ${row.reflection_help_type}`);
        }
        if (row.reflection_difficulty_text) {
          parts.push(`Затруднение: ${row.reflection_difficulty_text}`);
        }
        return parts.join(' | ');
      });

      const tasksSummary =
        tasksSummaryLines.length > 0
          ? tasksSummaryLines.join('\n')
          : 'Задач по выбранному фильтру пока нет.';

      // Pull up to last 40 student questions from ai_logs
      let chatLogsSummary = 'Вопросы учеников в чате отсутствуют.';
      try {
        const logs = await getUserQuestionLogs({
          userIds: filteredUserIds,
          lessonId: selectedLessonId !== 'all' ? selectedLessonId : null,
          limit: 40,
        });
        if (logs.length > 0) {
          chatLogsSummary = logs
            .map((log, idx) => {
              const label = anonymize
                ? getStudentIdLabel(log.user_id)
                : userMap.get(log.user_id)?.login || 'ученик';
              return `${idx + 1}. [${label}]: ${log.content}`;
            })
            .join('\n');
        }
      } catch (logsErr) {
        console.error('Error fetching ai_logs for summary:', logsErr);
      }

      const { data, error } = await supabase.functions.invoke('class-analytics', {
        body: {
          className,
          lessonTitle,
          tasksSummary,
          chatLogsSummary,
        },
      });

      if (error) {
        console.error('class-analytics invocation error:', error);
        setAiError(
          error.message || 'Не удалось сформировать ИИ-анализ по классу.'
        );
        return;
      }

      const reportMarkdown = extractReportMarkdown(data);
      if (!reportMarkdown) {
        const fnError =
          data && typeof data === 'object' && 'error' in data
            ? String((data as { error: unknown }).error)
            : '';
        setAiError(fnError || 'Серверная функция вернула пустой отчёт.');
        return;
      }

      const reportClassId =
        selectedClassId !== 'all' && selectedClassId !== 'none'
          ? selectedClassId
          : null;
      const reportLessonId =
        selectedLessonId !== 'all' ? selectedLessonId : null;

      try {
        const saved = await saveClassAnalyticsReport({
          class_id: reportClassId,
          lesson_id: reportLessonId,
          report_markdown: reportMarkdown,
        });
        setReports((prev) => [saved, ...prev]);
        setActiveReport(saved);
      } catch (saveErr) {
        console.error('Error saving class_analytics report:', saveErr);
        const fallbackReport: ClassAnalyticsReport = {
          id: `temp-${Date.now()}`,
          class_id: reportClassId,
          lesson_id: reportLessonId,
          report_markdown: reportMarkdown,
          created_at: new Date().toISOString(),
        };
        setActiveReport(fallbackReport);
        setAiError(
          'Отчёт сформирован, но не удалось сохранить его в историю class_analytics.'
        );
      }
    } catch (err) {
      console.error('Error generating class analytics:', err);
      setAiError('Ошибка при обращении к функции class-analytics.');
    } finally {
      setGeneratingAI(false);
    }
  };

  const handleCopyReport = async () => {
    if (!activeReport?.report_markdown) return;
    try {
      await navigator.clipboard.writeText(activeReport.report_markdown);
      setCopiedReport(true);
      showToast('Отчёт скопирован', 'success');
      setTimeout(() => setCopiedReport(false), 2000);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
      showToast('Не удалось скопировать отчёт', 'error');
    }
  };

  const handleDeleteReportConfirm = async () => {
    if (!reportToDelete) return;
    try {
      await deleteClassAnalyticsReport(reportToDelete.id);
      setReports((prev) => prev.filter((r) => r.id !== reportToDelete.id));
      if (activeReport?.id === reportToDelete.id) {
        setActiveReport(null);
      }
      setReportToDelete(null);
    } catch (err) {
      console.error('Error deleting class_analytics report:', err);
      setAiError('Не удалось удалить сохранённый отчёт.');
      setReportToDelete(null);
    }
  };

  const handleExportCSV = () => {
    if (filteredRows.length === 0) return;

    const header = EXPORT_COLUMNS.join(';');
    const bodyLines = filteredRows.map((row) =>
      EXPORT_COLUMNS.map((col) => escapeCsvCell(row[col])).join(';')
    );

    const csvContent = `\uFEFF${[header, ...bodyLines].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildExportFilename('csv', anonymize);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Файл CSV сформирован', 'success');
  };

  const handleExportXLSX = () => {
    if (filteredRows.length === 0) return;

    const workbook = XLSX.utils.book_new();

    // Sheet 1: Raw digital footprint per task
    const orderedData = filteredRows.map((row) => {
      const record: Record<ExportColumnKey, string | number> = {
        student_id: row.student_id,
        task_id: row.task_id,
        planning_time_sec: row.planning_time_sec,
        checklist_count: row.checklist_count,
        checklist_text: row.checklist_text,
        instruction_opened: row.instruction_opened,
        ai_requests_count: row.ai_requests_count,
        reflection_help_type: row.reflection_help_type,
        reflection_difficulty_text: row.reflection_difficulty_text,
        completed_at: row.completed_at,
      };
      return record;
    });

    const analyticsSheet = XLSX.utils.json_to_sheet(orderedData, {
      header: [...EXPORT_COLUMNS],
    });
    analyticsSheet['!cols'] = [
      { wch: 22 },
      { wch: 28 },
      { wch: 18 },
      { wch: 16 },
      { wch: 44 },
      { wch: 18 },
      { wch: 18 },
      { wch: 20 },
      { wch: 40 },
      { wch: 21 },
    ];
    XLSX.utils.book_append_sheet(workbook, analyticsSheet, 'Analytics');

    // Sheet 2: Per-student SPSS summary (always included)
    const orderedSummary = studentSummaryRows.map((row) => {
      const record: Record<SummaryColumnKey, string | number> = {
        student_id: row.student_id,
        completed_tasks: row.completed_tasks,
        avg_planning_sec: row.avg_planning_sec,
        avg_checklist_count: row.avg_checklist_count,
        total_ai_requests: row.total_ai_requests,
        self_solved_pct: row.self_solved_pct,
      };
      return record;
    });
    const summarySheet = XLSX.utils.json_to_sheet(orderedSummary, {
      header: [...SUMMARY_COLUMNS],
    });
    summarySheet['!cols'] = [
      { wch: 22 },
      { wch: 18 },
      { wch: 18 },
      { wch: 20 },
      { wch: 18 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Сводка по ученикам');

    // Sheet 3: Decoding key (only when anonymization is enabled)
    if (anonymize) {
      const uniqueUserIds: string[] = Array.from(
        new Set<string>(filteredTasks.map((t) => t.user_id))
      );
      const keyRows = uniqueUserIds
        .map((userId) => {
          const info = anonymizationMap.get(userId);
          return {
            'Код ученика': info?.code || getStudentIdLabel(userId),
            Логин: info?.login || userMap.get(userId)?.login || '',
            ФИО: info?.fullName || userMap.get(userId)?.full_name || '',
            Класс: info?.className || 'Без класса',
          };
        })
        .sort((a, b) => a['Код ученика'].localeCompare(b['Код ученика'], 'ru'));

      const keySheet = XLSX.utils.json_to_sheet(keyRows, {
        header: ['Код ученика', 'Логин', 'ФИО', 'Класс'],
      });
      keySheet['!cols'] = [
        { wch: 16 },
        { wch: 22 },
        { wch: 30 },
        { wch: 18 },
      ];
      XLSX.utils.book_append_sheet(workbook, keySheet, 'Ключ дешифровки');
    }

    XLSX.writeFile(workbook, buildExportFilename('xlsx', anonymize));
    showToast('Файл Excel сформирован', 'success');
  };

  const getReportClassName = (classId: string | null) => {
    if (!classId) return 'Все классы';
    const cls = classMap.get(classId);
    return cls ? cls.name : 'Класс удалён';
  };

  const getReportLessonTitle = (lessonId: string | null) => {
    if (!lessonId) return 'Все уроки';
    const lesson = lessonMap.get(lessonId);
    return lesson ? lesson.title : 'Урок удалён';
  };

  const selectClass =
    'px-3 py-2 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            Аналитика и экспорт
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Цифровой след учеников, методические ИИ-сводки и экспорт в Excel/SPSS
          </p>
        </div>

        <button
          onClick={loadData}
          className="p-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors self-start sm:self-auto"
          title="Обновить данные"
          aria-label="Обновить данные"
        >
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {errorMessage && (
        <div
          className="px-4 py-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-medium rounded-lg"
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      {/* Filters & Export Toolbar */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
            <div>
              <label
                htmlFor="analytics-class-filter"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
              >
                Класс
              </label>
              <select
                id="analytics-class-filter"
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className={`${selectClass} w-full`}
              >
                <option value="all">Все классы</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name} ({cls.grade} кл. ·{' '}
                    {cls.subject_type === 'python_stepik' ? 'Python' : 'Word'})
                  </option>
                ))}
                <option value="none">Без класса</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="analytics-lesson-filter"
                className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5"
              >
                Урок / задача
              </label>
              <select
                id="analytics-lesson-filter"
                value={selectedLessonId}
                onChange={(e) => setSelectedLessonId(e.target.value)}
                className={`${selectClass} w-full`}
              >
                <option value="all">Все уроки</option>
                {lessons.map((lesson) => (
                  <option key={lesson.id} value={lesson.id}>
                    [{lesson.subject_type === 'python_stepik' ? 'Python' : 'Word'}]{' '}
                    {lesson.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportXLSX}
              disabled={loading || filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <FileSpreadsheet size={15} />
              Скачать Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={loading || filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Download size={15} />
              Скачать CSV (.csv)
            </button>
          </div>
        </div>

        {/* 152-FZ Anonymization Toggle Row */}
        <div className="pt-3 border-t border-zinc-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={anonymize}
            onClick={() => setAnonymize((prev) => !prev)}
            className="inline-flex items-center gap-2.5 text-left group self-start"
          >
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors ${
                anonymize
                  ? 'bg-indigo-600 border-indigo-600'
                  : 'bg-zinc-200 dark:bg-zinc-700 border-zinc-300 dark:border-zinc-600'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-xs transform transition-transform mt-[1px] ${
                  anonymize ? 'tranzinc-x-[17px]' : 'tranzinc-x-[1px]'
                }`}
              />
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
              <ShieldCheck
                size={15}
                className={
                  anonymize
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-zinc-400 dark:text-zinc-500'
                }
              />
              Обезличить данные (152-ФЗ)
            </span>
          </button>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {anonymize
              ? 'Вместо логинов подставлены стабильные коды вида S_8A_01; в .xlsx добавлен отдельный лист «Ключ дешифровки».'
              : 'В Excel (.xlsx) всегда добавляется второй лист «Сводка по ученикам» для SPSS (Манн-Уитни / Спирмен).'}
          </p>
        </div>
      </div>

      {/* AI Class Summary Block */}
      <section className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Bot size={17} className="text-indigo-600 dark:text-indigo-400" />
              ИИ-сводка по классу
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Методический разбор типичных ошибок по задачам и последним 40 вопросам учеников
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerateAIAnalysis}
            disabled={!canGenerateAI}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-zinc-900 dark:bg-indigo-600 hover:bg-zinc-800 dark:hover:bg-indigo-500 text-white rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
          >
            {generatingAI ? (
              <>
                <RefreshCw size={14} className="animate-spin" />
                Анализ данных...
              </>
            ) : (
              <>
                <Bot size={14} />
                Сформировать ИИ-анализ
              </>
            )}
          </button>
        </div>

        <div className="p-5 space-y-5">
          {aiError && (
            <div
              className="flex items-start gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 px-3.5 py-2.5 rounded-lg text-xs"
              role="alert"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          )}

          {activeReport ? (
            <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#0B0F17]/50 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-zinc-700 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-zinc-900">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <FileText size={14} className="text-indigo-600 dark:text-indigo-400" />
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {getReportClassName(activeReport.class_id)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{getReportLessonTitle(activeReport.lesson_id)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {formatDateTime(activeReport.created_at)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200/80 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
                >
                  {copiedReport ? (
                    <>
                      <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                      Скопировано
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      Копировать отчёт
                    </>
                  )}
                </button>
              </div>
              <div className="p-4 sm:p-5">
                <MarkdownReport content={activeReport.report_markdown} />
              </div>
            </div>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Нажмите «Сформировать ИИ-анализ», чтобы получить методическую сводку по текущему фильтру, или выберите готовый отчёт из истории ниже.
            </p>
          )}

          {/* Saved Reports History */}
          <div className="pt-4 border-t border-zinc-200/80 dark:border-white/10">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                <History size={14} className="text-zinc-400" />
                История сохранённых сводок
              </h4>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {reports.length}
              </span>
            </div>

            {reports.length === 0 ? (
              <p className="text-xs text-zinc-400 dark:text-zinc-500">
                Сохранённых сводок пока нет.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-white/10 border border-zinc-200/80 dark:border-white/10 rounded-lg overflow-hidden">
                {reports.map((rep) => {
                  const isActive = activeReport?.id === rep.id;
                  return (
                    <div
                      key={rep.id}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                        isActive
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                          : 'bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveReport(rep)}
                        className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left"
                      >
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {getReportClassName(rep.class_id)}
                        </span>
                        <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-zinc-600 dark:text-zinc-300 truncate max-w-[260px]">
                          {getReportLessonTitle(rep.lesson_id)}
                        </span>
                        <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                          {formatDateTime(rep.created_at)}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveReport(rep)}
                          className="px-2 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded transition-colors"
                        >
                          Открыть
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportToDelete(rep)}
                          className="p-1.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors"
                          title="Удалить отчёт"
                          aria-label="Удалить отчёт"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Preview Table */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <BarChart3 size={17} className="text-indigo-600 dark:text-indigo-400" />
            Предпросмотр выгрузки
            {anonymize && (
              <span className="text-xs font-normal text-indigo-600 dark:text-indigo-400">
                · Обезличено
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span>Записей: {filteredRows.length}</span>
            <span aria-hidden="true">·</span>
            <span>Учеников: {studentSummaryRows.length}</span>
            <span aria-hidden="true">·</span>
            <span>Завершено: {completedCount}</span>
            <span aria-hidden="true">·</span>
            <span>Среднее планирование: {avgPlanningSec} с</span>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <RefreshCw
              className="animate-spin text-indigo-600 dark:text-indigo-400"
              size={22}
            />
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="text-center py-12 px-4 text-sm text-zinc-500 dark:text-zinc-400">
            <BarChart3
              size={36}
              className="mx-auto mb-2.5 text-zinc-300 dark:text-zinc-700"
            />
            По выбранным фильтрам записей пока нет.
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200/80 dark:border-white/10 bg-zinc-50/70 dark:bg-[#0B0F17]/50">
                  {EXPORT_COLUMNS.map((col) => (
                    <th
                      key={col}
                      className="px-3.5 py-2.5 font-mono font-medium text-[11px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap"
                    >
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-white/10">
                {filteredRows.map((row, idx) => (
                  <tr
                    key={`${row.user_id}-${row.task_id}-${idx}`}
                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                  >
                    <td className="px-3.5 py-2.5 font-mono text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      {row.student_id}
                    </td>
                    <td
                      className="px-3.5 py-2.5 text-zinc-800 dark:text-zinc-200 whitespace-nowrap max-w-[200px] truncate"
                      title={row.task_id}
                    >
                      {row.task_id}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {row.planning_time_sec}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {row.checklist_count}
                    </td>
                    <td
                      className="px-3.5 py-2.5 text-zinc-600 dark:text-zinc-300 max-w-[260px] truncate"
                      title={row.checklist_text}
                    >
                      {row.checklist_text || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {row.instruction_opened}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                      {row.ai_requests_count}
                    </td>
                    <td className="px-3.5 py-2.5 text-zinc-800 dark:text-zinc-200 whitespace-nowrap">
                      {row.reflection_help_type || '—'}
                    </td>
                    <td
                      className="px-3.5 py-2.5 text-zinc-600 dark:text-zinc-300 max-w-[240px] truncate"
                      title={row.reflection_difficulty_text}
                    >
                      {row.reflection_difficulty_text || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                      {row.completed_at || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!reportToDelete}
        title="Удалить сохранённую сводку?"
        message="Отчёт будет удалён из истории без возможности восстановления."
        onConfirm={handleDeleteReportConfirm}
        onCancel={() => setReportToDelete(null)}
      />
    </div>
  );
}

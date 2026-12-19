import React, { useState, useEffect } from 'react';
import {
  getClasses,
  addClass,
  updateClass,
  deleteClass,
} from '../services/dbService';
import { ClassGroup, GradeLevel, SubjectType } from '../types';
import { generateInviteCode } from '../utils/auth';
import {
  Plus,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  GraduationCap,
  Lock,
  Unlock,
} from 'lucide-react';
import ConfirmModal from './ConfirmModal';
import { useToast } from './Toast';

const SUBJECT_LABELS: Record<SubjectType, string> = {
  word: 'MS Word',
  python_stepik: 'Поколение Python',
};

export default function ClassManager() {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [classToDelete, setClassToDelete] = useState<ClassGroup | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  const [name, setName] = useState('');
  const [grade, setGrade] = useState<GradeLevel>(8);
  const [subjectType, setSubjectType] = useState<SubjectType>('python_stepik');
  const [inviteCode, setInviteCode] = useState(() =>
    generateInviteCode('8А', 8, 'python_stepik')
  );

  useEffect(() => {
    loadClasses();
  }, []);

  const showFeedback = (text: string, type: 'success' | 'error') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const loadClasses = async () => {
    setLoading(true);
    try {
      const data = await getClasses();
      setClasses(data);
    } catch (error) {
      console.error('Error loading classes:', error);
      showFeedback('Ошибка загрузки списка классов.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerateCode = (
    nextName = name,
    nextGrade = grade,
    nextSubject = subjectType
  ) => {
    setInviteCode(generateInviteCode(nextName, nextGrade, nextSubject));
  };

  const handleGradeChange = (nextGrade: GradeLevel) => {
    setGrade(nextGrade);
    handleRegenerateCode(name, nextGrade, subjectType);
  };

  const handleSubjectChange = (nextSubject: SubjectType) => {
    setSubjectType(nextSubject);
    handleRegenerateCode(name, grade, nextSubject);
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanCode = inviteCode.trim().toUpperCase();

    if (!cleanName || !cleanCode) {
      showFeedback('Укажите название класса и инвайт-код.', 'error');
      return;
    }

    setSaving(true);
    try {
      const created = await addClass({
        name: cleanName,
        grade,
        subject_type: subjectType,
        invite_code: cleanCode,
        is_registration_open: true,
      });

      setClasses((prev) =>
        [...prev, created].sort(
          (a, b) => a.grade - b.grade || a.name.localeCompare(b.name, 'ru')
        )
      );
      setName('');
      setInviteCode(generateInviteCode('', grade, subjectType));
      showFeedback(`Класс «${created.name}» создан (код: ${created.invite_code})`, 'success');
    } catch (error: any) {
      console.error('Error creating class:', error);
      const msg = String(error?.message || '').toLowerCase();
      if (msg.includes('duplicate') || msg.includes('unique')) {
        showFeedback('Такой инвайт-код уже существует. Сгенерируйте другой.', 'error');
      } else {
        showFeedback('Не удалось создать класс. Проверьте права доступа.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRegistration = async (cls: ClassGroup) => {
    const nextValue = !cls.is_registration_open;
    setClasses((prev) =>
      prev.map((c) => (c.id === cls.id ? { ...c, is_registration_open: nextValue } : c))
    );

    try {
      await updateClass(cls.id, { is_registration_open: nextValue });
      showFeedback(
        nextValue
          ? `Регистрация в «${cls.name}» открыта`
          : `Регистрация в «${cls.name}» закрыта`,
        'success'
      );
    } catch (error) {
      console.error('Error toggling registration:', error);
      setClasses((prev) =>
        prev.map((c) =>
          c.id === cls.id ? { ...c, is_registration_open: cls.is_registration_open } : c
        )
      );
      showFeedback('Не удалось обновить статус регистрации.', 'error');
    }
  };

  const handleCopyCode = async (cls: ClassGroup) => {
    try {
      await navigator.clipboard.writeText(cls.invite_code);
      setCopiedId(cls.id);
      showToast('Код класса скопирован', 'success');
      setTimeout(() => setCopiedId(null), 2000);
    } catch (error) {
      console.error('Clipboard copy failed:', error);
      showToast('Не удалось скопировать код.', 'error');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!classToDelete) return;
    try {
      await deleteClass(classToDelete.id);
      setClasses((prev) => prev.filter((c) => c.id !== classToDelete.id));
      showFeedback(`Класс «${classToDelete.name}» удалён`, 'success');
      setClassToDelete(null);
    } catch (error) {
      console.error('Error deleting class:', error);
      showFeedback(
        'Ошибка при удалении класса. Возможно, к нему привязаны ученики.',
        'error'
      );
    }
  };

  const inputClass =
    'w-full p-2.5 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none transition-colors';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            Классы и инвайт-коды
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Управляйте закрытой регистрацией учеников по коду класса
          </p>
        </div>
        <button
          onClick={loadClasses}
          className="p-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          title="Обновить список"
          aria-label="Обновить список"
        >
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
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

      {/* Create Class Form */}
      <form
        onSubmit={handleCreateClass}
        className="bg-white dark:bg-zinc-900 p-5 rounded-xl border border-zinc-200/80 dark:border-white/10 space-y-4"
      >
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Создать новый класс
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Название
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="8Б"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Параллель
            </label>
            <select
              value={grade}
              onChange={(e) => handleGradeChange(Number(e.target.value) as GradeLevel)}
              className={inputClass}
            >
              <option value={7}>7 класс</option>
              <option value={8}>8 класс</option>
              <option value={9}>9 класс</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Трек обучения
            </label>
            <select
              value={subjectType}
              onChange={(e) => handleSubjectChange(e.target.value as SubjectType)}
              className={inputClass}
            >
              <option value="word">MS Word</option>
              <option value="python_stepik">Поколение Python</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              Инвайт-код
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="PY8B-42"
                className={`${inputClass} font-mono uppercase tracking-wider`}
                required
              />
              <button
                type="button"
                onClick={() => handleRegenerateCode()}
                className="p-2.5 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 rounded-lg transition-colors shrink-0"
                title="Сгенерировать новый код"
              >
                <RefreshCw size={16} />
              </button>
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 dark:hover:bg-indigo-500 text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <Plus size={16} />
              {saving ? 'Создание...' : 'Создать'}
            </button>
          </div>
        </div>
      </form>

      {/* Class List */}
      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-semibold flex items-center gap-2 text-zinc-900 dark:text-zinc-100">
            <GraduationCap size={17} className="text-indigo-600 dark:text-indigo-400" />
            Список классов
          </h3>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            Всего: {classes.length}
          </span>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <RefreshCw className="animate-spin text-indigo-600 dark:text-indigo-400" size={22} />
          </div>
        ) : classes.length === 0 ? (
          <div className="text-center py-12 px-4">
            <GraduationCap
              size={36}
              className="mx-auto text-zinc-300 dark:text-zinc-700 mb-3"
            />
            <p className="text-zinc-500 dark:text-zinc-400 text-sm">
              Классов пока нет. Создайте первый класс выше, чтобы получить инвайт-код.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-white/10">
            {classes.map((cls) => (
              <div
                key={cls.id}
                className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 flex items-center justify-center font-semibold text-sm shrink-0">
                    {cls.name}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {cls.name}
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {cls.grade} класс
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {SUBJECT_LABELS[cls.subject_type] || cls.subject_type}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        Код:
                      </span>
                      <code className="px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 rounded text-xs font-mono font-medium tracking-wider text-zinc-800 dark:text-zinc-200">
                        {cls.invite_code}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(cls)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded transition-colors"
                      >
                        {copiedId === cls.id ? (
                          <>
                            <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Скопировано
                            </span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            Копировать
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 justify-between sm:justify-end">
                  <button
                    type="button"
                    onClick={() => handleToggleRegistration(cls)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border whitespace-nowrap ${
                      cls.is_registration_open
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-700 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {cls.is_registration_open ? (
                      <>
                        <Unlock size={13} />
                        Регистрация открыта
                      </>
                    ) : (
                      <>
                        <Lock size={13} />
                        Регистрация закрыта
                      </>
                    )}
                    <span
                      className={`w-7 h-4 rounded-full relative transition-colors ${
                        cls.is_registration_open
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-zinc-400 dark:bg-zinc-600'
                      }`}
                    >
                      <span
                        className={`w-3 h-3 bg-white rounded-full absolute top-0.5 transition-transform ${
                          cls.is_registration_open ? 'tranzinc-x-3.5' : 'tranzinc-x-0.5'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setClassToDelete(cls)}
                    className="p-2 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                    title="Удалить класс"
                    aria-label="Удалить класс"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!classToDelete}
        title="Удалить класс?"
        message={`Вы уверены, что хотите удалить класс «${classToDelete?.name}»? Инвайт-код ${classToDelete?.invite_code} перестанет работать.`}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setClassToDelete(null)}
      />
    </div>
  );
}

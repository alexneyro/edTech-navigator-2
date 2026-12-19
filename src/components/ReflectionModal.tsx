import React, { useState } from 'react';
import { ReflectionHelpType, ReflectionPayload } from '../types';

interface ReflectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (reflection: ReflectionPayload) => void;
}

const HELP_OPTIONS: { id: ReflectionHelpType; label: string }[] = [
  { id: 'self', label: 'Сам' },
  { id: 'ai', label: 'Помог ИИ' },
  { id: 'teacher', label: 'Звал учителя' },
];

export default function ReflectionModal({
  isOpen,
  onClose,
  onSubmit,
}: ReflectionModalProps) {
  const [helpType, setHelpType] = useState<ReflectionHelpType>('self');
  const [difficultyText, setDifficultyText] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!difficultyText.trim()) return;
    onSubmit({
      reflection_help_type: helpType,
      reflection_difficulty_text: difficultyText.trim(),
    });
    setDifficultyText('');
    setHelpType('self');
  };

  return (
    <div className="fixed inset-0 bg-zinc-950/60 backdrop-blur-[2px] flex items-center justify-center z-[100] p-4">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 rounded-xl p-6 w-full max-w-md shadow-xl">
        <h3 className="text-lg font-semibold mb-1.5 text-zinc-900 dark:text-zinc-100">
          Рефлексия
        </h3>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-5">
          Перед завершением расскажи, как прошла работа над задачей.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
              Как ты справился?
            </label>
            <div className="grid grid-cols-3 gap-2">
              {HELP_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setHelpType(option.id)}
                  className={`py-2 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    helpType === option.id
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-600 dark:border-indigo-500 text-indigo-700 dark:text-indigo-300'
                      : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200/80 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Что было самым сложным?
            </label>
            <textarea
              value={difficultyText}
              onChange={(e) => setDifficultyText(e.target.value)}
              className="w-full p-3 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none resize-none"
              rows={3}
              placeholder="Например: сначала не получилось..."
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg transition-colors"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-colors"
            >
              Готово
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

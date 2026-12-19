import React, { useState, useEffect } from 'react';
import { getAISettings, saveAISettings } from '../services/dbService';
import { Save, Star, Settings2 } from 'lucide-react';
import { useToast } from './Toast';

export default function AISettingsPanel() {
  const { showToast } = useToast();
  const [settingsId, setSettingsId] = useState<string | undefined>(undefined);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [studentTips, setStudentTips] = useState('');
  const [modelPrimary, setModelPrimary] = useState('');
  const [modelFallback, setModelFallback] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);

  useEffect(() => {
    let active = true;
    getAISettings()
      .then((s) => {
        if (!active) return;
        if (s) {
          setSettingsId(s.id);
          setSystemPrompt(s.system_prompt || '');
          setStudentTips(s.student_tips || '');
          setModelPrimary(s.model_primary || '');
          setModelFallback(s.model_fallback || '');
        }
      })
      .catch((error) => {
        console.error('Error loading AI settings:', error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const saved = await saveAISettings({
        id: settingsId,
        system_prompt: systemPrompt,
        student_tips: studentTips,
        model_primary: modelPrimary.trim(),
        model_fallback: modelFallback.trim(),
      });
      setSettingsId(saved.id);
      showToast('Настройки сохранены', 'success');
      setMessage({ text: 'Настройки сохранены', type: 'success' });
      setTimeout(() => setMessage(null), 3000);
    } catch (error) {
      console.error('Error saving AI settings:', error);
      showToast('Ошибка сохранения настроек ИИ', 'error');
      setMessage({ text: 'Ошибка сохранения настроек ИИ', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
        Загрузка...
      </div>
    );
  }

  const inputClass =
    'w-full p-2.5 bg-white dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none transition-colors';

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {message && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Global Student Memo */}
      <div className="bg-white dark:bg-zinc-900 p-5 sm:p-6 rounded-xl border border-zinc-200/80 dark:border-white/10 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Star className="text-indigo-600 dark:text-indigo-400" size={18} />
            Глобальная памятка для учеников
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Советы и важная информация, по одному пункту на строку
          </p>
        </div>
        <textarea
          value={studentTips}
          onChange={(e) => setStudentTips(e.target.value)}
          placeholder="Введите советы, каждый с новой строки..."
          rows={4}
          className={`${inputClass} resize-none custom-scrollbar`}
        />
      </div>

      {/* Model & Prompt Configuration */}
      <div className="bg-white dark:bg-zinc-900 p-5 sm:p-6 rounded-xl border border-zinc-200/80 dark:border-white/10 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Settings2 className="text-indigo-600 dark:text-indigo-400" size={18} />
            Параметры ИИ-помощника
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Модели и системная инструкция
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Основная модель
            </label>
            <input
              type="text"
              value={modelPrimary}
              onChange={(e) => setModelPrimary(e.target.value)}
              placeholder="google/gemini-2.0-flash-exp:free"
              className={`${inputClass} font-mono text-xs`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
              Резервная модель
            </label>
            <input
              type="text"
              value={modelFallback}
              onChange={(e) => setModelFallback(e.target.value)}
              placeholder="llama-3.3-70b-versatile"
              className={`${inputClass} font-mono text-xs`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
            Системный промпт
          </label>
          <textarea
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={5}
            placeholder="Ты — полезный ИИ-репетитор..."
            className={`${inputClass} resize-none`}
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 text-sm font-medium transition-colors disabled:opacity-50"
          >
            <Save size={15} />
            {saving ? 'Сохранение...' : 'Сохранить настройки'}
          </button>
        </div>
      </div>
    </form>
  );
}

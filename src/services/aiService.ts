import { supabase } from '../lib/supabase';
import { Subtask, TaskStatus } from '../types';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AITutorRequest {
  messages: ChatMessage[];
  systemPrompt: string;
  modelPrimary: string;
  modelFallback: string;
  hiddenContext: string;
  taskTitle: string;
  taskStatus: TaskStatus;
  subtasks: Subtask[];
}

function extractReplyText(data: unknown): string | null {
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }

  if (!data || typeof data !== 'object') {
    return null;
  }

  const record = data as Record<string, unknown>;
  const candidates = [
    record.reply,
    record.message,
    record.content,
    record.text,
    record.answer,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }

  const choices = record.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0] as Record<string, unknown> | null;
    const msg = first?.message as Record<string, unknown> | null;
    if (typeof msg?.content === 'string' && msg.content.trim()) {
      return msg.content.trim();
    }
  }

  return null;
}

export async function askAITutor(request: AITutorRequest): Promise<string> {
  const { data, error } = await supabase.functions.invoke('ai-tutor', {
    body: {
      messages: request.messages,
      systemPrompt: request.systemPrompt,
      modelPrimary: request.modelPrimary,
      modelFallback: request.modelFallback,
      hiddenContext: request.hiddenContext,
      taskTitle: request.taskTitle,
      taskStatus: request.taskStatus,
      subtasks: request.subtasks,
    },
  });

  if (error) {
    console.error('ai-tutor invocation error:', error);
    throw new Error(error.message || 'Не удалось связаться с ИИ-наставником.');
  }

  if (data && typeof data === 'object' && 'error' in data && (data as { error?: unknown }).error) {
    const fnError = String((data as { error: unknown }).error);
    throw new Error(fnError);
  }

  const reply = extractReplyText(data);
  if (!reply) {
    throw new Error('ИИ-наставник вернул пустой ответ. Попробуйте переформулировать вопрос.');
  }

  return reply;
}

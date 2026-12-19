import { supabase } from '../lib/supabase';
import {
  AISettings,
  ClassAnalyticsReport,
  ClassGroup,
  Lesson,
  StudentAILogRow,
  SubjectType,
  Task,
  UserProfile,
  UserRole,
} from '../types';

export type Unsubscribe = () => void;

export interface InviteCheckResult {
  valid: boolean;
  classId: string | null;
  className?: string;
}

// ---------- Invite Code Verification (RPC) ----------
export const checkInviteCode = async (code: string): Promise<InviteCheckResult> => {
  const cleanCode = code.trim();
  if (!cleanCode) {
    return { valid: false, classId: null };
  }

  const { data, error } = await supabase.rpc('check_invite_code', {
    p_code: cleanCode,
  });

  if (error || !data) {
    return { valid: false, classId: null };
  }

  if (typeof data === 'string') {
    return { valid: true, classId: data };
  }

  const record = Array.isArray(data) ? data[0] : data;
  if (!record || typeof record !== 'object') {
    return { valid: false, classId: null };
  }

  if (record.valid === false || record.is_registration_open === false) {
    return { valid: false, classId: null };
  }

  const classId = record.id ?? record.class_id ?? null;
  if (!classId || typeof classId !== 'string') {
    return { valid: false, classId: null };
  }

  return {
    valid: true,
    classId,
    className: typeof record.name === 'string' ? record.name : undefined,
  };
};

// ---------- Profiles (Users) ----------
export const getUserProfile = async (id: string): Promise<UserProfile | null> => {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return data as UserProfile | null;
};

export const createUserProfile = async (
  profile: Omit<UserProfile, 'created_at'>
): Promise<UserProfile> => {
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: profile.id,
      login: profile.login,
      full_name: profile.full_name,
      role: profile.role,
      class_id: profile.class_id,
    })
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as UserProfile;
};

export const getAllUsers = async (): Promise<UserProfile[]> => {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .order('role', { ascending: true })
    .order('full_name', { ascending: true });

  if (error) {
    throw error;
  }
  return (data ?? []) as UserProfile[];
};

export const updateUser = async (
  id: string,
  updates: Partial<Omit<UserProfile, 'id' | 'created_at'>>
): Promise<void> => {
  const { error } = await supabase.from('profiles').update(updates).eq('id', id);
  if (error) {
    throw error;
  }
};

export const deleteUser = async (id: string): Promise<void> => {
  const { error } = await supabase.from('profiles').delete().eq('id', id);
  if (error) {
    throw error;
  }
};

// ---------- Classes ----------
export const getClasses = async (): Promise<ClassGroup[]> => {
  const { data, error } = await supabase
    .from('classes')
    .select('*')
    .order('grade', { ascending: true })
    .order('name', { ascending: true });

  if (error) {
    throw error;
  }
  return (data ?? []) as ClassGroup[];
};

export const getClassById = async (id: string): Promise<ClassGroup | null> => {
  const { data, error } = await supabase
    .from('classes')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return data as ClassGroup | null;
};

export const addClass = async (
  classData: Omit<ClassGroup, 'id' | 'created_at'>
): Promise<ClassGroup> => {
  const { data, error } = await supabase
    .from('classes')
    .insert({
      name: classData.name.trim(),
      grade: classData.grade,
      subject_type: classData.subject_type,
      invite_code: classData.invite_code.trim().toUpperCase(),
      is_registration_open: classData.is_registration_open,
    })
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as ClassGroup;
};

export const updateClass = async (
  id: string,
  updates: Partial<Omit<ClassGroup, 'id' | 'created_at'>>
): Promise<ClassGroup> => {
  const payload: Partial<Omit<ClassGroup, 'id' | 'created_at'>> = { ...updates };
  if (typeof payload.name === 'string') {
    payload.name = payload.name.trim();
  }
  if (typeof payload.invite_code === 'string') {
    payload.invite_code = payload.invite_code.trim().toUpperCase();
  }

  const { data, error } = await supabase
    .from('classes')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as ClassGroup;
};

export const deleteClass = async (id: string): Promise<void> => {
  const { error } = await supabase.from('classes').delete().eq('id', id);
  if (error) {
    throw error;
  }
};

// ---------- AI Settings ----------
export const getAISettings = async (): Promise<AISettings | null> => {
  const { data, error } = await supabase
    .from('ai_settings')
    .select('*')
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }
  return data as AISettings | null;
};

export const saveAISettings = async (
  settings: Partial<Omit<AISettings, 'id'>> & { id?: string }
): Promise<AISettings> => {
  if (settings.id) {
    const { data, error } = await supabase
      .from('ai_settings')
      .update({
        system_prompt: settings.system_prompt,
        student_tips: settings.student_tips,
        model_primary: settings.model_primary,
        model_fallback: settings.model_fallback,
      })
      .eq('id', settings.id)
      .select('*')
      .single();

    if (error) {
      throw error;
    }
    return data as AISettings;
  }

  const existing = await getAISettings();
  if (existing) {
    const { data, error } = await supabase
      .from('ai_settings')
      .update({
        system_prompt: settings.system_prompt ?? existing.system_prompt,
        student_tips: settings.student_tips ?? existing.student_tips,
        model_primary: settings.model_primary ?? existing.model_primary,
        model_fallback: settings.model_fallback ?? existing.model_fallback,
      })
      .eq('id', existing.id)
      .select('*')
      .single();

    if (error) {
      throw error;
    }
    return data as AISettings;
  }

  const { data, error } = await supabase
    .from('ai_settings')
    .insert({
      system_prompt: settings.system_prompt ?? '',
      student_tips: settings.student_tips ?? '',
      model_primary: settings.model_primary ?? '',
      model_fallback: settings.model_fallback ?? '',
    })
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as AISettings;
};

export const subscribeToAISettings = (
  callback: (settings: AISettings | null) => void
): Unsubscribe => {
  let active = true;

  const load = async () => {
    try {
      const data = await getAISettings();
      if (active) callback(data);
    } catch (error) {
      console.error('Error loading AI settings:', error);
      if (active) callback(null);
    }
  };

  load();

  const channel = supabase
    .channel(`ai_settings_${Date.now()}_${Math.random().toString(36).slice(2)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'ai_settings' },
      () => {
        load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
};

// ---------- Lessons ----------
export const getLessons = async (): Promise<Lesson[]> => {
  const { data, error } = await supabase
    .from('lessons')
    .select('*')
    .order('order_index', { ascending: true });

  if (error) {
    throw error;
  }
  return (data ?? []) as Lesson[];
};

export const subscribeToLessons = (callback: (lessons: Lesson[]) => void): Unsubscribe => {
  let active = true;

  const load = async () => {
    try {
      const data = await getLessons();
      if (active) callback(data);
    } catch (error) {
      console.error('Error loading lessons:', error);
    }
  };

  load();

  const channel = supabase
    .channel(`lessons_${Date.now()}_${Math.random().toString(36).slice(2)}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'lessons' },
      () => {
        load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
};

export const addLesson = async (lesson: Omit<Lesson, 'id'>): Promise<Lesson> => {
  const { data, error } = await supabase
    .from('lessons')
    .insert({
      title: lesson.title,
      description: lesson.description,
      subject_type: lesson.subject_type,
      grade: lesson.grade,
      order_index: lesson.order_index,
      module_title: lesson.module_title?.trim() || null,
      is_visible: lesson.is_visible ?? true,
      assignment_url: lesson.assignment_url || null,
      instruction_url: lesson.instruction_url || null,
      stepik_lesson_id: lesson.stepik_lesson_id || null,
      stepik_step_id: lesson.stepik_step_id || null,
      stepik_url: lesson.stepik_url || null,
      hidden_context: lesson.hidden_context || null,
    })
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as Lesson;
};

export const addLessonsBulk = async (
  lessons: Omit<Lesson, 'id'>[]
): Promise<Lesson[]> => {
  if (lessons.length === 0) return [];

  const rows = lessons.map((lesson) => ({
    title: lesson.title,
    description: lesson.description ?? '',
    subject_type: lesson.subject_type,
    grade: lesson.grade,
    order_index: lesson.order_index,
    module_title: lesson.module_title?.trim() || null,
    is_visible: lesson.is_visible ?? true,
    assignment_url: lesson.assignment_url || null,
    instruction_url: lesson.instruction_url || null,
    stepik_lesson_id: lesson.stepik_lesson_id ?? null,
    stepik_step_id: lesson.stepik_step_id ?? null,
    stepik_url: lesson.stepik_url || null,
    hidden_context: lesson.hidden_context || null,
  }));

  const { data, error } = await supabase
    .from('lessons')
    .insert(rows)
    .select('*');

  if (error) {
    throw error;
  }
  return (data ?? []) as Lesson[];
};

export const updateLesson = async (
  id: string,
  lesson: Partial<Omit<Lesson, 'id'>>
): Promise<Lesson> => {
  const { data, error } = await supabase
    .from('lessons')
    .update(lesson)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as Lesson;
};

export const reorderLessons = async (
  items: { id: string; order_index: number }[]
): Promise<void> => {
  const results = await Promise.all(
    items.map(({ id, order_index }) =>
      supabase.from('lessons').update({ order_index }).eq('id', id)
    )
  );
  const failed = results.find((res) => res.error);
  if (failed?.error) {
    throw failed.error;
  }
};

export const deleteLesson = async (id: string): Promise<void> => {
  const { error } = await supabase.from('lessons').delete().eq('id', id);
  if (error) {
    throw error;
  }
};

export const toggleLessonVisibility = async (
  lessonId: string,
  isVisible: boolean
): Promise<void> => {
  const { error } = await supabase
    .from('lessons')
    .update({ is_visible: isVisible })
    .eq('id', lessonId);

  if (error) {
    throw error;
  }
};

export const toggleModuleVisibility = async (
  moduleTitle: string,
  subjectType: SubjectType,
  isVisible: boolean
): Promise<void> => {
  const trimmed = moduleTitle.trim();
  let query = supabase
    .from('lessons')
    .update({ is_visible: isVisible })
    .eq('subject_type', subjectType);

  if (!trimmed) {
    query = query.is('module_title', null);
  } else {
    query = query.eq('module_title', trimmed);
  }

  const { error } = await query;
  if (error) {
    throw error;
  }
};

export const deleteLessonsByModule = async (
  moduleTitle: string,
  subjectType: SubjectType
): Promise<void> => {
  const trimmed = moduleTitle.trim();
  let query = supabase
    .from('lessons')
    .delete()
    .eq('subject_type', subjectType);

  if (!trimmed) {
    query = query.is('module_title', null);
  } else {
    query = query.eq('module_title', trimmed);
  }

  const { error } = await query;
  if (error) {
    throw error;
  }
};

// ---------- Tasks (Kanban) ----------
export const getUserTasks = async (userId: string): Promise<Task[]> => {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }
  return ((data ?? []) as Task[]).map((task) => ({
    ...task,
    subtasks: Array.isArray(task.subtasks) ? task.subtasks : [],
    instruction_opened: Boolean(task.instruction_opened),
    ai_requests_count: Number(task.ai_requests_count ?? 0),
  }));
};

export const subscribeToUserTasks = (
  userId: string,
  callback: (tasks: Task[]) => void
): Unsubscribe => {
  let active = true;

  const load = async () => {
    try {
      const data = await getUserTasks(userId);
      if (active) callback(data);
    } catch (error) {
      console.error('Error loading tasks:', error);
      if (active) callback([]);
    }
  };

  load();

  const channel = supabase
    .channel(`tasks_${userId}_${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'tasks',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        load();
      }
    )
    .subscribe();

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
};

export const addTask = async (
  task: Omit<Task, 'id' | 'created_at'> & { created_at?: string }
): Promise<Task> => {
  const { data, error } = await supabase
    .from('tasks')
    .insert({
      user_id: task.user_id,
      lesson_id: task.lesson_id,
      title: task.title,
      status: task.status,
      subtasks: task.subtasks ?? [],
      reflection_help_type: task.reflection_help_type ?? null,
      reflection_difficulty_text: task.reflection_difficulty_text ?? null,
      planning_time_sec: task.planning_time_sec ?? null,
      instruction_opened: task.instruction_opened ?? false,
      ai_requests_count: task.ai_requests_count ?? 0,
      opened_at: task.opened_at ?? new Date().toISOString(),
      in_progress_at: task.in_progress_at ?? null,
      completed_at: task.completed_at ?? null,
    })
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return {
    ...(data as Task),
    subtasks: Array.isArray(data.subtasks) ? data.subtasks : [],
  };
};

export const updateTask = async (
  id: string,
  updates: Partial<Omit<Task, 'id' | 'created_at'>>
): Promise<Task> => {
  const { data, error } = await supabase
    .from('tasks')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return {
    ...(data as Task),
    subtasks: Array.isArray(data.subtasks) ? data.subtasks : [],
  };
};

export const deleteTask = async (id: string): Promise<void> => {
  const { error } = await supabase.from('tasks').delete().eq('id', id);
  if (error) {
    throw error;
  }
};

export const getAllTasks = async (): Promise<Task[]> => {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }

  return ((data ?? []) as Task[]).map((task) => ({
    ...task,
    subtasks: Array.isArray(task.subtasks) ? task.subtasks : [],
    instruction_opened: Boolean(task.instruction_opened),
    ai_requests_count: Number(task.ai_requests_count ?? 0),
  }));
};

export const markLessonInstructionsOpened = async (
  userId: string,
  lessonId: string
): Promise<void> => {
  const { error } = await supabase
    .from('tasks')
    .update({ instruction_opened: true })
    .eq('user_id', userId)
    .eq('lesson_id', lessonId);

  if (error) {
    throw error;
  }
};

export const incrementTaskAIRequests = async (
  taskId: string,
  fallbackCount = 0
): Promise<number> => {
  const { data: currentRow, error: readError } = await supabase
    .from('tasks')
    .select('ai_requests_count')
    .eq('id', taskId)
    .maybeSingle();

  const currentCount =
    !readError && currentRow && typeof currentRow.ai_requests_count === 'number'
      ? currentRow.ai_requests_count
      : fallbackCount;
  const nextCount = currentCount + 1;

  const { error: updateError } = await supabase
    .from('tasks')
    .update({ ai_requests_count: nextCount })
    .eq('id', taskId);

  if (updateError) {
    throw updateError;
  }

  return nextCount;
};

// ---------- AI Logs ----------
export const logAIDialogPair = async (params: {
  userId: string;
  lessonId: string | null;
  taskId: string | null;
  taskStatus: Task['status'];
  userMessage: string;
  assistantMessage: string;
}): Promise<void> => {
  const rows = [
    {
      user_id: params.userId,
      lesson_id: params.lessonId || null,
      task_id: params.taskId || null,
      task_status: params.taskStatus,
      role: 'user' as const,
      content: params.userMessage,
    },
    {
      user_id: params.userId,
      lesson_id: params.lessonId || null,
      task_id: params.taskId || null,
      task_status: params.taskStatus,
      role: 'assistant' as const,
      content: params.assistantMessage,
    },
  ];

  const { error } = await supabase.from('ai_logs').insert(rows);
  if (error) {
    throw error;
  }
};

export interface StudentQuestionLog {
  user_id: string;
  lesson_id: string | null;
  task_id: string | null;
  content: string;
  created_at?: string;
}

export const getUserQuestionLogs = async (params: {
  userIds?: string[];
  lessonId?: string | null;
  limit?: number;
}): Promise<StudentQuestionLog[]> => {
  if (params.userIds && params.userIds.length === 0) {
    return [];
  }

  let query = supabase
    .from('ai_logs')
    .select('user_id, lesson_id, task_id, content, created_at')
    .eq('role', 'user')
    .order('created_at', { ascending: false })
    .limit(params.limit ?? 40);

  if (params.userIds && params.userIds.length > 0) {
    query = query.in('user_id', params.userIds);
  }

  if (params.lessonId) {
    query = query.eq('lesson_id', params.lessonId);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }
  return (data ?? []) as StudentQuestionLog[];
};

export const getStudentAILogs = async (
  userId: string
): Promise<StudentAILogRow[]> => {
  const { data, error } = await supabase
    .from('ai_logs')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }
  return (data ?? []) as StudentAILogRow[];
};

// ---------- Class Analytics Reports ----------
export const getClassAnalyticsReports = async (): Promise<ClassAnalyticsReport[]> => {
  const { data, error } = await supabase
    .from('class_analytics')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw error;
  }
  return (data ?? []) as ClassAnalyticsReport[];
};

export const saveClassAnalyticsReport = async (report: {
  class_id: string | null;
  lesson_id: string | null;
  report_markdown: string;
}): Promise<ClassAnalyticsReport> => {
  const { data, error } = await supabase
    .from('class_analytics')
    .insert({
      class_id: report.class_id || null,
      lesson_id: report.lesson_id || null,
      report_markdown: report.report_markdown,
    })
    .select('*')
    .single();

  if (error) {
    throw error;
  }
  return data as ClassAnalyticsReport;
};

export const deleteClassAnalyticsReport = async (id: string): Promise<void> => {
  const { error } = await supabase.from('class_analytics').delete().eq('id', id);
  if (error) {
    throw error;
  }
};

// ---------- Admin Helpers ----------
export const adminGetAllUsers = getAllUsers;

export const adminUpdateUserRole = async (id: string, role: UserRole): Promise<void> => {
  await updateUser(id, { role });
};

export const adminDeleteUser = deleteUser;

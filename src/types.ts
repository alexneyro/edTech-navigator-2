export type UserRole = 'student' | 'admin';
export type SubjectType = 'word' | 'python_stepik';
export type GradeLevel = 7 | 8 | 9;
export type ReflectionHelpType = 'self' | 'ai' | 'teacher';
export type TaskStatus = 'todo' | 'in-progress' | 'done';

export interface ClassGroup {
  id: string;
  name: string;
  grade: GradeLevel;
  subject_type: SubjectType;
  invite_code: string;
  is_registration_open: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  login: string;
  full_name: string;
  role: UserRole;
  class_id: string | null;
  created_at: string;
}

export interface Subtask {
  id: string;
  text: string;
  completed: boolean;
}

export interface ReflectionPayload {
  reflection_help_type: ReflectionHelpType;
  reflection_difficulty_text: string;
}

export interface Task {
  id: string;
  user_id: string;
  lesson_id: string | null;
  title: string;
  status: TaskStatus;
  subtasks: Subtask[];
  reflection_help_type: ReflectionHelpType | null;
  reflection_difficulty_text: string | null;
  planning_time_sec: number | null;
  instruction_opened: boolean;
  ai_requests_count: number;
  opened_at: string | null;
  in_progress_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface Lesson {
  id: string;
  title: string;
  description: string;
  subject_type: SubjectType;
  grade: GradeLevel | number;
  order_index: number;
  module_title?: string | null;
  is_visible?: boolean;
  assignment_url: string | null;
  instruction_url: string | null;
  stepik_lesson_id: number | string | null;
  stepik_step_id: number | string | null;
  stepik_url: string | null;
  hidden_context: string | null;
}

export interface StepikImportedTask {
  title: string;
  description?: string | null;
  stepik_lesson_id?: number | string | null;
  stepik_step_id?: number | string | null;
  stepik_url?: string | null;
  hidden_context?: string | null;
}

export interface StepikCourseLesson {
  id: string | number;
  title: string;
  url: string;
}

export interface StepikCourseModule {
  id: string | number;
  title: string;
  lessons: StepikCourseLesson[];
}

export interface AISettings {
  id: string;
  system_prompt: string;
  student_tips: string;
  model_primary: string;
  model_fallback: string;
}

export interface AILogEntry {
  user_id: string;
  lesson_id: string | null;
  task_id: string | null;
  task_status: TaskStatus;
  role: 'user' | 'assistant';
  content: string;
}

export interface StudentAILogRow {
  id?: string;
  user_id: string;
  lesson_id: string | null;
  task_id: string | null;
  task_status?: TaskStatus | null;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
}

export interface ClassAnalyticsReport {
  id: string;
  class_id: string | null;
  lesson_id: string | null;
  report_markdown: string;
  created_at: string;
}

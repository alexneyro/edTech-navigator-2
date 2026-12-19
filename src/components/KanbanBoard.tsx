import React, { useState, useEffect, useRef } from 'react';
import { DragDropContext, Droppable, DropResult } from '@hello-pangea/dnd';
import { Task, ReflectionPayload } from '../types';
import {
  subscribeToUserTasks,
  addTask,
  updateTask,
  deleteTask,
} from '../services/dbService';
import { useToast } from './Toast';
import TaskCard from './TaskCard';
import ReflectionModal from './ReflectionModal';
import Modal from './Modal';
import ConfirmModal from './ConfirmModal';
import { Plus, Loader, AlertCircle } from 'lucide-react';

interface KanbanBoardProps {
  userId: string;
  lessonId?: string;
  readOnly?: boolean;
  openedInstructionLessonIds?: string[];
  onAskAI?: (taskId: string) => void;
  onTasksUpdate?: (tasks: Task[]) => void;
  leftToolbarSlot?: React.ReactNode;
  rightToolbarSlot?: React.ReactNode;
}

export default function KanbanBoard({
  userId,
  lessonId,
  readOnly = false,
  openedInstructionLessonIds = [],
  onAskAI,
  onTasksUpdate,
  leftToolbarSlot,
  rightToolbarSlot,
}: KanbanBoardProps) {
  const { showToast } = useToast();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [pendingReflectionTask, setPendingReflectionTask] = useState<Task | null>(null);

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [isLessonAlertOpen, setIsLessonAlertOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Task['status']>('todo');
  const [isMobile, setIsMobile] = useState(false);

  const planningSecondsRef = useRef<Record<string, number>>({});
  const tasksRef = useRef<Task[]>([]);

  useEffect(() => {
    tasksRef.current = tasks;
    for (const task of tasks) {
      if (task.status === 'todo' && !(task.id in planningSecondsRef.current)) {
        planningSecondsRef.current[task.id] = Number(task.planning_time_sec ?? 0);
      }
    }
  }, [tasks]);

  // Active-tab-only planning timer (1s tick while document is visible)
  useEffect(() => {
    if (readOnly) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      for (const task of tasksRef.current) {
        if (task.status === 'todo') {
          planningSecondsRef.current[task.id] =
            (planningSecondsRef.current[task.id] ?? Number(task.planning_time_sec ?? 0)) + 1;
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [readOnly]);

  // Sync optimistic instruction_opened flag when user clicks "Инструкция-метод"
  useEffect(() => {
    if (openedInstructionLessonIds.length === 0) return;
    const openedSet = new Set(openedInstructionLessonIds);
    setTasks((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (t.lesson_id && openedSet.has(t.lesson_id) && !t.instruction_opened) {
          changed = true;
          return { ...t, instruction_opened: true };
        }
        return t;
      });
      if (changed) {
        onTasksUpdate?.(next);
        return next;
      }
      return prev;
    });
  }, [openedInstructionLessonIds]);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    const unsubscribe = subscribeToUserTasks(userId, (data) => {
      setTasks(data);
      onTasksUpdate?.(data);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [userId]);

  const applyTaskUpdateLocally = (updated: Task) => {
    setTasks((prev) => {
      const next = prev.map((t) => (t.id === updated.id ? updated : t));
      onTasksUpdate?.(next);
      return next;
    });
  };

  const getRecordedPlanningTime = (task: Task): number => {
    const fromRef = planningSecondsRef.current[task.id] ?? 0;
    const fromTask = Number(task.planning_time_sec ?? 0);
    return Math.max(fromRef, fromTask);
  };

  const buildStatusUpdates = (
    task: Task,
    newStatus: Task['status']
  ): Partial<Omit<Task, 'id' | 'created_at'>> => {
    const updates: Partial<Omit<Task, 'id' | 'created_at'>> = { status: newStatus };
    if (newStatus === 'in-progress') {
      if (task.status === 'todo' && !task.in_progress_at) {
        updates.planning_time_sec = getRecordedPlanningTime(task);
        updates.in_progress_at = new Date().toISOString();
      } else if (!task.in_progress_at) {
        updates.in_progress_at = new Date().toISOString();
      }
    }
    return updates;
  };

  const handleMoveTask = async (taskId: string, newStatus: Task['status']) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || readOnly) return;

    if (newStatus === 'done' && task.status !== 'done') {
      setPendingReflectionTask(task);
      return;
    }

    const updates = buildStatusUpdates(task, newStatus);
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...updates } : t))
    );

    try {
      const updated = await updateTask(taskId, updates);
      applyTaskUpdateLocally(updated);
    } catch (error) {
      console.error('Error moving task:', error);
      showToast('Не удалось обновить статус задачи', 'error');
    }
  };

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination || readOnly) return;

    const { source, destination, draggableId } = result;

    if (
      source.droppableId === destination.droppableId &&
      source.index === destination.index
    ) {
      return;
    }

    const task = tasks.find((t) => t.id === draggableId);
    if (!task) return;

    const newStatus = destination.droppableId as Task['status'];

    if (newStatus === 'done' && source.droppableId !== 'done') {
      setPendingReflectionTask(task);
      return;
    }

    if (source.droppableId === destination.droppableId) {
      const columnTasks = tasks.filter((t) => t.status === source.droppableId);
      const otherTasks = tasks.filter((t) => t.status !== source.droppableId);

      const reorderedColumn = Array.from(columnTasks);
      const [removed] = reorderedColumn.splice(source.index, 1);
      reorderedColumn.splice(destination.index, 0, removed);

      setTasks([...otherTasks, ...reorderedColumn]);
      return;
    }

    const updates = buildStatusUpdates(task, newStatus);
    setTasks((prev) =>
      prev.map((t) => (t.id === draggableId ? { ...t, ...updates } : t))
    );

    try {
      const updated = await updateTask(draggableId, updates);
      applyTaskUpdateLocally(updated);
    } catch (error) {
      console.error('Error updating task status:', error);
      showToast('Не удалось перенести задачу', 'error');
    }
  };

  const handleReflectionSubmit = async (reflection: ReflectionPayload) => {
    if (!pendingReflectionTask) return;

    const updates: Partial<Omit<Task, 'id' | 'created_at'>> = {
      status: 'done',
      reflection_help_type: reflection.reflection_help_type,
      reflection_difficulty_text: reflection.reflection_difficulty_text,
      completed_at: new Date().toISOString(),
    };

    if (pendingReflectionTask.status === 'todo' && !pendingReflectionTask.in_progress_at) {
      updates.planning_time_sec = getRecordedPlanningTime(pendingReflectionTask);
    }

    try {
      const updated = await updateTask(pendingReflectionTask.id, updates);
      applyTaskUpdateLocally(updated);
      setPendingReflectionTask(null);
      showToast('Рефлексия сохранена — задача завершена!', 'success');
    } catch (error) {
      console.error('Error saving reflection:', error);
      showToast('Не удалось сохранить рефлексию', 'error');
    }
  };

  const handleReflectionCancel = () => {
    setPendingReflectionTask(null);
  };

  const handleCreateTaskClick = () => {
    if (!lessonId) {
      setIsLessonAlertOpen(true);
      return;
    }
    setIsTaskModalOpen(true);
  };

  const handleSaveTask = async () => {
    if (!newTaskTitle.trim() || !lessonId) return;

    const wasInstructionOpened = openedInstructionLessonIds.includes(lessonId);

    try {
      const created = await addTask({
        user_id: userId,
        lesson_id: lessonId,
        title: newTaskTitle.trim(),
        status: 'todo',
        subtasks: [],
        reflection_help_type: null,
        reflection_difficulty_text: null,
        planning_time_sec: 0,
        instruction_opened: wasInstructionOpened,
        ai_requests_count: 0,
        opened_at: new Date().toISOString(),
        in_progress_at: null,
        completed_at: null,
      });

      planningSecondsRef.current[created.id] = 0;

      setTasks((prev) => {
        const next = [created, ...prev];
        onTasksUpdate?.(next);
        return next;
      });
      setIsTaskModalOpen(false);
      setNewTaskTitle('');
    } catch (error) {
      console.error('Error creating task:', error);
      showToast('Не удалось создать задачу', 'error');
    }
  };

  const handleUpdateTask = async (taskId: string, updates: Partial<Task>) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, ...updates } : t))
    );
    try {
      const updated = await updateTask(taskId, updates);
      applyTaskUpdateLocally(updated);
    } catch (error) {
      console.error('Error updating task:', error);
      showToast('Не удалось обновить задачу', 'error');
    }
  };

  const confirmDeleteTask = async () => {
    if (!taskToDelete) return;
    try {
      await deleteTask(taskToDelete);
      setTasks((prev) => {
        const next = prev.filter((t) => t.id !== taskToDelete);
        onTasksUpdate?.(next);
        return next;
      });
      setTaskToDelete(null);
    } catch (error) {
      console.error('Error deleting task:', error);
      showToast('Не удалось удалить задачу', 'error');
    }
  };

  const columns: {
    id: Task['status'];
    title: string;
    shortTitle: string;
    dotClass: string;
    headerColor: string;
    dragOverClass: string;
  }[] = [
    {
      id: 'todo',
      title: 'Нужно сделать',
      shortTitle: 'План',
      dotClass: 'bg-amber-500',
      headerColor: 'text-zinc-800 dark:text-zinc-200',
      dragOverClass:
        'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40',
    },
    {
      id: 'in-progress',
      title: 'В работе',
      shortTitle: 'Работа',
      dotClass: 'bg-indigo-500',
      headerColor: 'text-zinc-900 dark:text-zinc-100',
      dragOverClass:
        'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-300 dark:border-indigo-500/40',
    },
    {
      id: 'done',
      title: 'Готово',
      shortTitle: 'Готово',
      dotClass: 'bg-emerald-500',
      headerColor: 'text-zinc-800 dark:text-zinc-200',
      dragOverClass:
        'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40',
    },
  ];

  if (loading) {
    return (
      <div className="flex justify-center p-10">
        <Loader className="animate-spin text-indigo-600 dark:text-indigo-400" size={22} />
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-col flex-1 min-h-0">
        {!readOnly && (
          <div className="h-[52px] flex-shrink-0 px-4 sm:px-5 border-b border-zinc-200/80 dark:border-white/10 bg-white/85 dark:bg-[#0B0F17]/80 backdrop-blur-md flex justify-between items-center gap-3 z-20 sticky top-14">
            <div className="flex items-center gap-2.5 min-w-0">
              {leftToolbarSlot}
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                Моя доска
              </h2>
              <span className="hidden sm:inline text-xs font-mono text-zinc-400 dark:text-zinc-500 tabular-nums">
                {tasks.length}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {rightToolbarSlot}
              <button
                onClick={handleCreateTaskClick}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 text-xs font-medium whitespace-nowrap shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
              >
                <Plus size={14} />
                <span>Новая задача</span>
              </button>
            </div>
          </div>
        )}

        {/* Mobile Tab Bar */}
        {isMobile && (
          <div className="flex-shrink-0 flex border-b border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 z-20 sticky top-[108px]">
            {columns.map((col) => {
              const count = tasks.filter((t) => t.status === col.id).length;
              const isActive = activeTab === col.id;
              return (
                <button
                  key={col.id}
                  onClick={() => setActiveTab(col.id)}
                  className={`flex-1 py-2.5 text-xs font-medium transition-colors relative whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                    isActive
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${col.dotClass}`} />
                  <span>{col.shortTitle}</span>
                  <span className="text-[11px] font-mono tabular-nums opacity-75">
                    {count}
                  </span>
                  {isActive && (
                    <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600 dark:bg-indigo-400" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col flex-1 overflow-x-auto custom-scrollbar">
          <DragDropContext onDragEnd={handleDragEnd}>
            <div
              className={`p-4 sm:p-5 flex-1 ${
                isMobile
                  ? 'flex flex-col gap-4'
                  : 'grid grid-cols-3 gap-4 min-w-[760px] lg:min-w-0'
              }`}
            >
              {columns
                .filter((col) => !isMobile || col.id === activeTab)
                .map((col) => {
                  const columnTasks = tasks.filter((t) => t.status === col.id);
                  return (
                    <Droppable key={col.id} droppableId={col.id}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`flex flex-col rounded-xl p-3 border transition-colors duration-150 min-h-[280px] ${
                            snapshot.isDraggingOver
                              ? col.dragOverClass
                              : 'bg-zinc-100/75 dark:bg-zinc-900/45 border-zinc-200/80 dark:border-white/[0.08]'
                          }`}
                        >
                          {!isMobile && (
                            <div className="flex items-center justify-between mb-3 px-1">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${col.dotClass}`}
                                  aria-hidden="true"
                                />
                                <h3 className={`font-semibold text-xs ${col.headerColor}`}>
                                  {col.title}
                                </h3>
                              </div>
                              <span className="px-1.5 py-0.5 rounded-md bg-zinc-200/70 dark:bg-white/[0.08] text-[11px] font-mono font-medium text-zinc-600 dark:text-zinc-300 tabular-nums leading-none">
                                {columnTasks.length}
                              </span>
                            </div>
                          )}

                          <div className="space-y-2.5 flex-1">
                            {columnTasks.map((task, index) => (
                              <TaskCard
                                key={task.id}
                                task={task}
                                index={index}
                                onUpdate={handleUpdateTask}
                                onDelete={(id) => setTaskToDelete(id)}
                                onAskAI={onAskAI}
                                readOnly={readOnly}
                                onMove={isMobile ? handleMoveTask : undefined}
                              />
                            ))}
                            {provided.placeholder}
                            {columnTasks.length === 0 && !snapshot.isDraggingOver && (
                              <div className="py-10 text-center text-xs text-zinc-400 dark:text-zinc-500 border border-dashed border-zinc-200 dark:border-white/[0.08] rounded-lg">
                                Пока пусто
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </Droppable>
                  );
                })}
            </div>
          </DragDropContext>
        </div>
      </div>

      <ReflectionModal
        isOpen={!!pendingReflectionTask}
        onClose={handleReflectionCancel}
        onSubmit={handleReflectionSubmit}
      />

      <Modal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        title="Новая задача"
        footer={
          <>
            <button
              onClick={() => setIsTaskModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 rounded-lg transition-colors"
            >
              Отмена
            </button>
            <button
              onClick={handleSaveTask}
              disabled={!newTaskTitle.trim()}
              className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 disabled:opacity-50 transition-colors"
            >
              Сохранить
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Название задачи
          </label>
          <input
            autoFocus
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSaveTask()}
            className="w-full p-2.5 bg-white dark:bg-[#0B0F17]/70 border border-zinc-300 dark:border-white/10 rounded-lg text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 outline-none transition-colors"
            placeholder="Например: Оформить заголовок"
          />
        </div>
      </Modal>

      <Modal
        isOpen={isLessonAlertOpen}
        onClose={() => setIsLessonAlertOpen(false)}
        title="Внимание"
        footer={
          <button
            onClick={() => setIsLessonAlertOpen(false)}
            className="px-4 py-2 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-colors"
          >
            Понятно
          </button>
        }
      >
        <div className="flex items-center gap-3 text-amber-700 dark:text-amber-300">
          <AlertCircle size={20} className="shrink-0" />
          <p className="text-sm font-medium">Сначала выберите урок из списка слева.</p>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={!!taskToDelete}
        title="Удалить задачу?"
        message="Вы уверены, что хотите удалить эту задачу? Это действие нельзя отменить."
        onConfirm={confirmDeleteTask}
        onCancel={() => setTaskToDelete(null)}
      />
    </>
  );
}

import React, { useState } from 'react';
import { Draggable } from '@hello-pangea/dnd';
import { Task, Subtask } from '../types';
import {
  Trash2,
  Edit2,
  Check,
  Plus,
  X,
  Sparkles,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import ConfirmModal from './ConfirmModal';

interface TaskCardProps {
  task: Task;
  index: number;
  onUpdate: (taskId: string, updates: Partial<Task>) => void;
  onDelete: (taskId: string) => void;
  onAskAI?: (taskId: string) => void;
  readOnly?: boolean;
  onMove?: (taskId: string, newStatus: Task['status']) => void;
}

const TaskCard: React.FC<TaskCardProps> = ({
  task,
  index,
  onUpdate,
  onDelete,
  onAskAI,
  readOnly = false,
  onMove,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [newSubtask, setNewSubtask] = useState('');
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editSubtaskText, setEditSubtaskText] = useState('');

  const [showAddSubtask, setShowAddSubtask] = useState(false);
  const [subtaskToDelete, setSubtaskToDelete] = useState<number | null>(null);

  const handleSaveTitle = () => {
    if (editTitle.trim() && editTitle.trim() !== task.title) {
      onUpdate(task.id, { title: editTitle.trim() });
    }
    setIsEditing(false);
  };

  const toggleSubtask = (subtaskId: string) => {
    if (readOnly) return;
    const updatedSubtasks = task.subtasks.map((st) =>
      st.id === subtaskId ? { ...st, completed: !st.completed } : st
    );
    onUpdate(task.id, { subtasks: updatedSubtasks });
  };

  const addSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtask.trim()) return;
    const newSt: Subtask = {
      id: Date.now().toString(),
      text: newSubtask.trim(),
      completed: false,
    };
    onUpdate(task.id, { subtasks: [...task.subtasks, newSt] });
    setNewSubtask('');
    setShowAddSubtask(false);
  };

  const handleDeleteSubtask = (e: React.MouseEvent, idx: number) => {
    e.stopPropagation();
    e.preventDefault();
    if (readOnly) return;
    setSubtaskToDelete(idx);
  };

  const confirmDeleteSubtask = async () => {
    if (subtaskToDelete === null) return;
    const newSubtasks = task.subtasks.filter((_, i) => i !== subtaskToDelete);
    onUpdate(task.id, { subtasks: newSubtasks });
    setSubtaskToDelete(null);
  };

  const startEditingSubtask = (st: Subtask) => {
    if (readOnly) return;
    setEditingSubtaskId(st.id);
    setEditSubtaskText(st.text);
  };

  const saveSubtaskEdit = () => {
    if (!editingSubtaskId) return;
    const updatedSubtasks = task.subtasks.map((st) =>
      st.id === editingSubtaskId ? { ...st, text: editSubtaskText.trim() } : st
    );
    onUpdate(task.id, { subtasks: updatedSubtasks });
    setEditingSubtaskId(null);
  };

  const moveSubtask = (idx: number, direction: 'up' | 'down') => {
    if (readOnly) return;
    const newSubtasks = [...task.subtasks];
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= newSubtasks.length) return;

    [newSubtasks[idx], newSubtasks[targetIdx]] = [
      newSubtasks[targetIdx],
      newSubtasks[idx],
    ];
    onUpdate(task.id, { subtasks: newSubtasks });
  };

  const totalSubtasks = task.subtasks.length;
  const doneSubtasks = task.subtasks.filter((st) => st.completed).length;
  const subtaskProgressPct =
    totalSubtasks > 0 ? Math.round((doneSubtasks / totalSubtasks) * 100) : 0;
  const allSubtasksDone = totalSubtasks > 0 && doneSubtasks === totalSubtasks;

  const reflectionLabel =
    task.reflection_help_type === 'ai'
      ? 'С ИИ'
      : task.reflection_help_type === 'teacher'
      ? 'С учителем'
      : 'Самостоятельно';

  return (
    <Draggable draggableId={task.id} index={index} isDragDisabled={readOnly}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={`bg-white dark:bg-zinc-900/90 p-3.5 rounded-xl border transition-all duration-150 group ${
            snapshot.isDragging
              ? 'border-indigo-500 shadow-[0_12px_28px_-8px_rgba(79,70,229,0.28)] dark:shadow-[0_12px_28px_-8px_rgba(0,0,0,0.65)] scale-[1.01] z-50'
              : 'border-zinc-200/80 dark:border-white/10 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none hover:border-zinc-300 dark:hover:border-white/20 hover:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.08)]'
          }`}
          style={provided.draggableProps.style}
        >
          {/* Card Header */}
          <div className="flex justify-between items-start gap-2 mb-2">
            {isEditing ? (
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onBlur={handleSaveTitle}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveTitle()}
                className="flex-1 px-2 py-1 bg-white dark:bg-[#0B0F17] border border-indigo-500 rounded-md text-xs font-medium text-zinc-900 dark:text-zinc-100 outline-none"
                autoFocus
              />
            ) : (
              <h4 className="font-semibold text-zinc-900 dark:text-zinc-100 text-[13px] leading-snug break-words flex-1">
                {task.title}
              </h4>
            )}

            {!readOnly && (
              <div className="flex gap-0.5 opacity-60 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex-shrink-0">
                <button
                  onClick={() => setIsEditing(!isEditing)}
                  className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 rounded-md transition-colors"
                  title="Изменить название"
                  aria-label="Изменить название"
                >
                  <Edit2 size={13} />
                </button>
                <button
                  onClick={() => onDelete(task.id)}
                  className="p-1 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md transition-colors"
                  title="Удалить задачу"
                  aria-label="Удалить задачу"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            )}
          </div>

          {/* Subtasks Progress Bar */}
          {totalSubtasks > 0 && (
            <div className="mb-2.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="text-zinc-400 dark:text-zinc-500 font-sans">
                  Чек-лист
                </span>
                <span
                  className={
                    allSubtasksDone
                      ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }
                >
                  {doneSubtasks}/{totalSubtasks}
                </span>
              </div>
              <div className="h-1 w-full bg-zinc-200/70 dark:bg-white/10 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    allSubtasksDone ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-indigo-500'
                  }`}
                  style={{ width: `${subtaskProgressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Subtasks List */}
          {totalSubtasks > 0 && (
            <div className="max-h-[168px] overflow-y-auto custom-scrollbar mb-2 space-y-1 pr-1">
              {task.subtasks.map((st, idx) => (
                <div
                  key={st.id}
                  className={`flex items-start gap-2 py-1 px-1.5 rounded-lg transition-colors group/sub ${
                    st.completed
                      ? 'opacity-60'
                      : 'hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {!readOnly && (
                    <div className="flex flex-col opacity-0 group-hover/sub:opacity-100 transition-opacity -ml-0.5">
                      <button
                        onClick={() => moveSubtask(idx, 'up')}
                        disabled={idx === 0}
                        className="p-0.5 text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded disabled:opacity-0 transition-colors"
                      >
                        <ChevronUp size={10} />
                      </button>
                      <button
                        onClick={() => moveSubtask(idx, 'down')}
                        disabled={idx === task.subtasks.length - 1}
                        className="p-0.5 text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded disabled:opacity-0 transition-colors"
                      >
                        <ChevronDown size={10} />
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => toggleSubtask(st.id)}
                    className={`mt-0.5 flex-shrink-0 transition-colors ${
                      readOnly ? 'cursor-default' : 'cursor-pointer'
                    }`}
                  >
                    {st.completed ? (
                      <div className="w-4 h-4 bg-indigo-600 dark:bg-indigo-500 rounded flex items-center justify-center text-white">
                        <Check size={11} strokeWidth={2.5} />
                      </div>
                    ) : (
                      <div className="w-4 h-4 border border-zinc-300 dark:border-zinc-600 rounded hover:border-indigo-500 dark:hover:border-indigo-400 transition-colors" />
                    )}
                  </button>

                  {editingSubtaskId === st.id ? (
                    <textarea
                      autoFocus
                      value={editSubtaskText}
                      onChange={(e) => setEditSubtaskText(e.target.value)}
                      onBlur={saveSubtaskEdit}
                      onKeyDown={(e) =>
                        e.key === 'Enter' &&
                        !e.shiftKey &&
                        (e.preventDefault(), saveSubtaskEdit())
                      }
                      className="flex-1 text-xs py-1 px-1.5 border border-indigo-500 rounded bg-white dark:bg-[#0B0F17] text-zinc-900 dark:text-zinc-100 outline-none resize-none min-h-[38px]"
                    />
                  ) : (
                    <span
                      onClick={() => startEditingSubtask(st)}
                      className={`flex-1 text-xs leading-snug cursor-text break-words ${
                        st.completed
                          ? 'line-through text-zinc-400 dark:text-zinc-500'
                          : 'text-zinc-700 dark:text-zinc-200'
                      }`}
                    >
                      {st.text}
                    </span>
                  )}

                  {!readOnly && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover/sub:opacity-100 transition-opacity">
                      <button
                        onClick={() => startEditingSubtask(st)}
                        className="p-0.5 text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded transition-colors"
                      >
                        <Edit2 size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSubtask(e, idx)}
                        className="p-0.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Add Subtask */}
          {!readOnly && (
            <div className="mt-1">
              {showAddSubtask ? (
                <form onSubmit={addSubtask} className="flex gap-1.5">
                  <input
                    autoFocus
                    type="text"
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onBlur={() => !newSubtask.trim() && setShowAddSubtask(false)}
                    placeholder="Что сделать?"
                    className="flex-1 text-xs py-1.5 px-2.5 bg-zinc-50 dark:bg-[#0B0F17]/70 border border-zinc-200 dark:border-white/10 rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                  />
                  <button
                    type="submit"
                    className="p-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 dark:hover:bg-indigo-500 transition-colors"
                  >
                    <Plus size={14} />
                  </button>
                </form>
              ) : (
                <button
                  onClick={() => setShowAddSubtask(true)}
                  className="w-full py-1.5 border border-dashed border-zinc-200 dark:border-white/10 rounded-lg text-[11px] text-zinc-500 dark:text-zinc-400 font-medium hover:text-indigo-600 dark:hover:text-indigo-400 hover:border-indigo-300 dark:hover:border-indigo-500/40 hover:bg-zinc-50 dark:hover:bg-white/[0.03] transition-colors flex items-center justify-center gap-1"
                >
                  <Plus size={12} />
                  <span>Добавить подзадачу</span>
                </button>
              )}
            </div>
          )}

          {/* Reflection summary */}
          {task.reflection_help_type && (
            <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-white/[0.07] flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                {reflectionLabel}
              </span>
              {task.reflection_difficulty_text && (
                <span
                  className="truncate max-w-[160px]"
                  title={task.reflection_difficulty_text}
                >
                  {task.reflection_difficulty_text}
                </span>
              )}
            </div>
          )}

          {/* Clear "Спросить ИИ" CTA button */}
          {!readOnly && onAskAI && (
            <div className="mt-2.5 pt-2.5 border-t border-zinc-100 dark:border-white/[0.07] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onAskAI(task.id)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-zinc-200/90 dark:border-white/10 bg-zinc-50/80 dark:bg-white/[0.04] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 hover:border-indigo-200 dark:hover:border-indigo-500/30 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
              >
                <Sparkles size={13} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Спросить ИИ</span>
              </button>
            </div>
          )}

          {/* Mobile Move Buttons */}
          {onMove && !readOnly && (
            <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-white/[0.07] flex gap-2">
              {task.status !== 'todo' && (
                <button
                  onClick={() => onMove(task.id, 'todo')}
                  className="flex-1 py-1.5 bg-zinc-100 dark:bg-white/[0.06] text-zinc-700 dark:text-zinc-200 rounded-lg text-xs font-medium hover:bg-zinc-200 dark:hover:bg-white/10 transition-colors"
                >
                  В план
                </button>
              )}
              {task.status !== 'in-progress' && (
                <button
                  onClick={() => onMove(task.id, 'in-progress')}
                  className="flex-1 py-1.5 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-medium hover:bg-indigo-100 dark:hover:bg-indigo-500/25 transition-colors"
                >
                  В работу
                </button>
              )}
              {task.status !== 'done' && (
                <button
                  onClick={() => onMove(task.id, 'done')}
                  className="flex-1 py-1.5 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-500/25 transition-colors"
                >
                  Готово
                </button>
              )}
            </div>
          )}

          <ConfirmModal
            isOpen={subtaskToDelete !== null}
            title="Удалить этот пункт плана?"
            message="Это действие нельзя будет отменить."
            onConfirm={confirmDeleteSubtask}
            onCancel={() => setSubtaskToDelete(null)}
          />
        </div>
      )}
    </Draggable>
  );
};

export default TaskCard;

import React, { useState, useEffect } from 'react';
import { getAllUsers, getClasses, deleteUser } from '../services/dbService';
import { ClassGroup, UserProfile } from '../types';
import { Users, User, Trash2, Eye, ShieldCheck, GraduationCap } from 'lucide-react';
import ConfirmModal from './ConfirmModal';

interface StudentListProps {
  currentUserId?: string;
  onSelectStudent?: (student: UserProfile) => void;
}

export default function StudentList({ currentUserId, onSelectStudent }: StudentListProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    user: UserProfile | null;
  }>({
    isOpen: false,
    user: null,
  });

  useEffect(() => {
    loadData();
  }, [currentUserId]);

  const loadData = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const [usersData, classesData] = await Promise.all([
        getAllUsers(),
        getClasses(),
      ]);
      setUsers(usersData.filter((u) => u.id !== currentUserId));
      setClasses(classesData);
    } catch (error) {
      console.error('Error loading users/classes:', error);
      setErrorMessage('Ошибка загрузки списка пользователей.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.user) return;
    setErrorMessage('');
    try {
      await deleteUser(deleteModal.user.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteModal.user?.id));
      setDeleteModal({ isOpen: false, user: null });
    } catch (error) {
      console.error('Error deleting user:', error);
      setErrorMessage('Ошибка при удалении пользователя.');
      setDeleteModal({ isOpen: false, user: null });
    }
  };

  const classMap = new Map<string, ClassGroup>(classes.map((c) => [c.id, c]));

  const filteredUsers = users.filter((u) => {
    if (selectedClassId === 'all') return true;
    if (selectedClassId === 'none') return !u.class_id;
    return u.class_id === selectedClassId;
  });

  return (
    <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden flex flex-col">
      <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users size={17} className="text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Ученики и пользователи
          </h3>
          <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            {filteredUsers.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <GraduationCap size={15} className="text-zinc-400 shrink-0" />
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="px-3 py-1.5 bg-zinc-50 dark:bg-[#0B0F17]/60 border border-zinc-300 dark:border-zinc-700 rounded-lg text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none"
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
      </div>

      {errorMessage && (
        <div className="m-4 mb-0 px-4 py-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs font-medium rounded-lg">
          {errorMessage}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-7 w-7 border-2 border-zinc-200/80 dark:border-zinc-700 border-t-indigo-600 dark:border-t-indigo-500"></div>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="text-center py-12 px-4">
          <Users size={36} className="mx-auto text-zinc-300 dark:text-zinc-700 mb-3" />
          <p className="text-zinc-500 dark:text-zinc-400 text-sm">
            {selectedClassId === 'all'
              ? 'Пользователей пока нет.'
              : 'В выбранном классе пока нет учеников.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 dark:divide-white/10">
          {filteredUsers.map((user) => {
            const userClass = user.class_id ? classMap.get(user.class_id) : undefined;
            return (
              <div
                key={user.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      user.role === 'admin'
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {user.role === 'admin' ? <ShieldCheck size={17} /> : <User size={17} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <p className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {user.full_name || user.login}
                      </p>
                      <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">
                        {user.role === 'admin'
                          ? 'Учитель'
                          : userClass
                          ? userClass.name
                          : 'Без класса'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-zinc-400 dark:text-zinc-500 truncate mt-0.5">
                      {user.login}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {user.role === 'student' && (
                    <button
                      onClick={() => onSelectStudent?.(user)}
                      className="p-2 text-zinc-500 dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors"
                      title="Просмотр доски"
                      aria-label="Просмотр доски"
                    >
                      <Eye size={16} />
                    </button>
                  )}

                  <button
                    onClick={() => setDeleteModal({ isOpen: true, user })}
                    className="p-2 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                    title="Удалить"
                    aria-label="Удалить"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        isOpen={deleteModal.isOpen}
        title="Удаление пользователя"
        message={`Вы уверены, что хотите удалить пользователя ${
          deleteModal.user?.full_name || deleteModal.user?.login
        }?`}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteModal({ isOpen: false, user: null })}
      />
    </div>
  );
}

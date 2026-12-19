import React, { useState, useEffect } from 'react';
import {
  adminGetAllUsers,
  adminUpdateUserRole,
  adminDeleteUser,
  getClasses,
} from '../services/dbService';
import { ClassGroup, UserProfile } from '../types';
import { User, Shield, Trash2, Layout, RefreshCw, Search } from 'lucide-react';
import ConfirmModal from './ConfirmModal';

interface UserManagerProps {
  onViewBoard: (userId: string) => void;
}

export default function UserManager({ onViewBoard }: UserManagerProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<ClassGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [message, setMessage] = useState<{
    text: string;
    type: 'success' | 'error';
  } | null>(null);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const [usersData, classesData] = await Promise.all([
        adminGetAllUsers(),
        getClasses(),
      ]);
      setUsers(usersData);
      setClasses(classesData);
    } catch (error) {
      console.error('Error loading users:', error);
      setMessage({ text: 'Ошибка при загрузке пользователей', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleRole = async (user: UserProfile) => {
    const newRole = user.role === 'admin' ? 'student' : 'admin';
    try {
      await adminUpdateUserRole(user.id, newRole);
      setUsers(users.map((u) => (u.id === user.id ? { ...u, role: newRole } : u)));
      setMessage({ text: `Роль пользователя ${user.login} обновлена`, type: 'success' });
      setTimeout(() => setMessage(null), 3000);
    } catch (error) {
      console.error('Error updating role:', error);
      setMessage({ text: 'Ошибка при обновлении роли', type: 'error' });
    }
  };

  const handleDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      await adminDeleteUser(userToDelete.id);
      setUsers(users.filter((u) => u.id !== userToDelete.id));
      setMessage({ text: `Пользователь ${userToDelete.login} удален`, type: 'success' });
      setUserToDelete(null);
      setTimeout(() => setMessage(null), 3000);
    } catch (error) {
      console.error('Error deleting user:', error);
      setMessage({ text: 'Ошибка при удалении пользователя', type: 'error' });
    }
  };

  const classMap = new Map<string, ClassGroup>(classes.map((c) => [c.id, c]));

  const filteredUsers = users.filter(
    (u) =>
      u.login.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (u.full_name && u.full_name.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
            Управление учениками
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Список всех пользователей системы
          </p>
        </div>
        <button
          onClick={loadUsers}
          className="p-2 rounded-lg border border-zinc-200/80 dark:border-white/10 bg-white dark:bg-zinc-900 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          title="Обновить список"
        >
          <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {message && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium border ${
            message.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/60'
              : 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200/80 dark:border-white/10 overflow-hidden">
        <div className="p-4 border-b border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-[#0B0F17]/40">
          <div className="relative">
            <Search
              className="absolute left-3 top-1/2 -tranzinc-y-1/2 text-zinc-400"
              size={16}
            />
            <input
              type="text"
              placeholder="Поиск по имени или логину..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 rounded-lg focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-600 dark:focus:border-indigo-500 outline-none text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200/80 dark:border-white/10 bg-zinc-50/60 dark:bg-[#0B0F17]/40">
                <th className="px-5 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Пользователь
                </th>
                <th className="px-5 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Класс
                </th>
                <th className="px-5 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Роль
                </th>
                <th className="px-5 py-3 text-xs font-medium text-zinc-500 dark:text-zinc-400 text-right">
                  Действия
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-white/10">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center">
                    <RefreshCw
                      className="animate-spin text-indigo-600 dark:text-indigo-400 mx-auto"
                      size={22}
                    />
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                    <User size={32} className="mx-auto mb-2 text-zinc-300 dark:text-zinc-700" />
                    Пользователи не найдены
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const userClass = user.class_id ? classMap.get(user.class_id) : undefined;
                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-700 dark:text-zinc-200 font-semibold text-xs shrink-0">
                            {(user.full_name || user.login)[0]?.toUpperCase()}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {user.full_name || 'Без имени'}
                            </span>
                            <span className="text-xs font-mono text-zinc-400 dark:text-zinc-500 truncate">
                              {user.login}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-sm text-zinc-600 dark:text-zinc-300">
                        {userClass ? userClass.name : '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        <button
                          onClick={() => handleToggleRole(user)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                            user.role === 'admin'
                              ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900/60'
                              : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200/80 dark:border-zinc-700'
                          }`}
                        >
                          <Shield size={12} />
                          {user.role === 'admin' ? 'Учитель' : 'Ученик'}
                        </button>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => onViewBoard(user.id)}
                            className="p-2 text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors"
                            title="Просмотр доски"
                          >
                            <Layout size={16} />
                          </button>
                          <button
                            onClick={() => setUserToDelete(user)}
                            className="p-2 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors"
                            title="Удалить ученика"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        isOpen={!!userToDelete}
        title="Удалить пользователя?"
        message={`Вы уверены, что хотите полностью удалить пользователя ${userToDelete?.login}?`}
        onConfirm={handleDeleteUser}
        onCancel={() => setUserToDelete(null)}
        confirmText="Удалить навсегда"
        isDanger={true}
      />
    </div>
  );
}

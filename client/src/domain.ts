export type UserRole = 'student' | 'teacher' | 'editor' | 'admin';
export type User = { id: string; email: string; name: string; role: UserRole };
export type Status = 'draft' | 'review' | 'published';
export type Post = {
  id: string; title: string; content: string; excerpt: string;
  role: 'all' | 'student' | 'teacher' | 'city' | 'form'; role_context: string[];
  status: Status; category: string; author: string; date_created: string;
  updated_at: string; image_path: string | null; version: number;
};
export type PostsResult = { posts: Post[]; total: number; page: number; pages: number };
export type Reference = { id: string; name: string };
export type References = Record<'cities' | 'groups' | 'specialities' | 'roles', Reference[]>;
export type Revision = { id: string; version: number; created_at: string; author?: string; post: Post };
export const categories = [
  { id: 'all', name: 'Все материалы' }, { id: 'onboarding', name: 'Первые шаги' },
  { id: 'study', name: 'Учеба' }, { id: 'career', name: 'Карьера' }, { id: 'tools', name: 'Инструменты' },
];
export const roleLabels: Record<UserRole, string> = { student: 'Студент', teacher: 'Преподаватель', editor: 'Редактор', admin: 'Администратор' };
export const statusLabels: Record<Status, string> = { draft: 'Черновик', review: 'На согласовании', published: 'Опубликован' };
export function categoryName(id: string) { return categories.find((category) => category.id === id)?.name ?? 'Полезное'; }
export function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Недавно' : new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' }).format(date);
}
export function readTime(content: string) { return Math.max(1, Math.ceil(content.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(Boolean).length / 180)); }

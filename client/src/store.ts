import { create } from 'zustand';
import { persist } from 'zustand/middleware';
type Preferences = { audience: 'all' | 'student' | 'teacher'; city: string; group: string; bookmarks: string[]; view: 'grid' | 'list' };
type Store = Preferences & { update: (values: Partial<Preferences>) => void; toggleBookmark: (id: string) => void };
export const usePreferences = create<Store>()(persist((set) => ({
  audience: 'all', city: '', group: '', bookmarks: [], view: 'grid',
  update: (values) => set(values),
  toggleBookmark: (id) => set((state) => ({ bookmarks: state.bookmarks.includes(id) ? state.bookmarks.filter((item) => item !== id) : [...state.bookmarks, id] })),
}), { name: 'opora-preferences', version: 1, partialize: ({ audience, city, group, bookmarks, view }) => ({ audience, city, group, bookmarks, view }) }));

import { Component, createContext, lazy, Suspense, useContext, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, ApiError, json, queryClient } from './api';
import { type References, type User, roleLabels } from './domain';
import { usePreferences } from './store';
import { Empty, Icon, Loading, Logo, Modal } from './ui';
import Library from './Library';
import Article from './Article';
const Editor = lazy(() => import('./Editor'));
const Admin = lazy(() => import('./Admin'));
const UserContext = createContext<User | null>(null);
export const useUser = () => useContext(UserContext);
export const canEdit = (user: User | null) => user?.role === 'editor' || user?.role === 'admin';

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Application error', error, info.componentStack); }
  render() { return this.state.failed ? <Empty title="Произошла ошибка" text="Обновите страницу, чтобы вернуться в пространство знаний."><button className="button" onClick={() => window.location.reload()}>Обновить страницу</button></Empty> : this.props.children; }
}
export default function App() {
  const [modal, setModal] = useState<'login' | 'profile' | 'help' | null>(null);
  const [drawer, setDrawer] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const recordedVisit = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useQuery({ queryKey: ['auth'], queryFn: async () => {
    try { return (await api<{ user: User }>('/auth/me')).user; } catch (error) { if (error instanceof ApiError && error.status === 401) return null; throw error; }
  }, retry: false });
  const user = auth.data ?? null;
  const bookmarks = usePreferences((state) => state.bookmarks);
  const logout = useMutation({ mutationFn: () => api('/auth/logout', { method: 'POST' }), onSuccess: () => { queryClient.clear(); queryClient.setQueryData(['auth'], null); navigate('/'); } });
  useEffect(() => { setDrawer(false); window.scrollTo(0, 0); }, [location.pathname]);
  useEffect(() => {
    const sidebar = sidebarRef.current!; const mobile = window.matchMedia('(max-width: 720px)');
    const update = () => { sidebar.inert = mobile.matches && !drawer; };
    update(); mobile.addEventListener('change', update);
    const previousFocus = document.activeElement as HTMLElement;
    if (drawer && mobile.matches) sidebar.querySelector<HTMLElement>('a,button')?.focus();
    const keys = (event: KeyboardEvent) => {
      if (!drawer || !mobile.matches) return;
      if (event.key === 'Escape') setDrawer(false);
      if (event.key === 'Tab') {
        const items = Array.from(sidebar.querySelectorAll<HTMLElement>('a,button:not(:disabled)'));
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    sidebar.addEventListener('keydown', keys);
    return () => { mobile.removeEventListener('change', update); sidebar.removeEventListener('keydown', keys); if (drawer && mobile.matches) previousFocus?.focus(); };
  }, [drawer]);
  useEffect(() => { if (recordedVisit.current) return; recordedVisit.current = true; api('/visits', json('POST', {})).catch(() => { recordedVisit.current = false; }); }, []);
  const section = location.pathname.startsWith('/editor') ? 'Редакция' : location.pathname.startsWith('/admin') ? 'Управление' : location.pathname === '/favorites' ? 'Сохраненное' : location.pathname.startsWith('/post/') ? 'Материал' : 'Библиотека';
  return <UserContext.Provider value={user}><ErrorBoundary><div className="app-shell">
    <a className="skip-link" href="#main">Перейти к содержимому</a>
    {drawer && <button className="drawer-scrim" onClick={() => setDrawer(false)} aria-label="Закрыть меню" />}
    <aside ref={sidebarRef} id="navigation" className={`sidebar ${drawer ? 'is-open' : ''}`} aria-label="Главная навигация">
      <Link to="/" className="brand" aria-label="Опора, главная"><Logo /><span className="brand-caption">ПРОСТРАНСТВО ЗНАНИЙ</span></Link>
      <div className="nav-caption">МОЕ ПРОСТРАНСТВО</div>
      <nav><NavLink to="/" end><Icon name="library" />Библиотека<Icon name="chevron" size={14} /></NavLink><NavLink to="/favorites"><Icon name="bookmark" />Сохраненное<span className="nav-count">{bookmarks.length}</span></NavLink>{canEdit(user) && <NavLink to="/editor"><Icon name="edit" />Редакция</NavLink>}{user?.role === 'admin' && <NavLink to="/admin"><Icon name="settings" />Управление</NavLink>}</nav>
      <div className="sidebar-note"><span className="small-star">✳</span><h3>Знания, которые<br />двигают вперед.</h3><p>Собирайте полезное.<br />Возвращайтесь к важному.</p><Link to="/favorites">Моя коллекция <Icon name="arrow" size={17} /></Link></div>
      <div className="sidebar-bottom"><button className="side-help" onClick={() => setModal('help')}><Icon name="help" />О пространстве</button><button className="profile-card" onClick={() => setModal(user ? 'profile' : 'login')}><span className="avatar">{user ? user.name.slice(0, 1) : <Icon name="user" />}</span><span><strong>{user?.name || 'Добро пожаловать'}</strong><small>{user ? roleLabels[user.role] : 'Войти в аккаунт'}</small></span><Icon name="chevron" size={16} /></button></div>
    </aside>
    <div className="workspace"><header className="topbar"><div className="breadcrumb"><button className="icon-button mobile-menu" aria-label="Открыть меню" aria-expanded={drawer} onClick={() => setDrawer(!drawer)}><Icon name="menu" /></button><span>Пространство знаний</span><Icon name="chevron" size={12} /><strong>{section}</strong></div><div className="topbar-actions"><span className="live-label"><span />Учиться. Расти. Делиться.</span><button className="icon-button top-profile" onClick={() => setModal(user ? 'profile' : 'login')} aria-label={user ? 'Настройки профиля' : 'Войти в аккаунт'}><Icon name="user" /></button></div></header>
      <main id="main" className="main-content"><Suspense fallback={<Loading />}><Routes><Route path="/" element={<Library />} /><Route path="/favorites" element={<Library favorites />} /><Route path="/post/:id" element={<Article />} /><Route path="/editor" element={auth.isPending ? <Loading /> : canEdit(user) ? <Editor /> : <Access onLogin={() => setModal('login')} />} /><Route path="/editor/:id" element={auth.isPending ? <Loading /> : canEdit(user) ? <Editor /> : <Access onLogin={() => setModal('login')} />} /><Route path="/admin" element={auth.isPending ? <Loading /> : user?.role === 'admin' ? <Admin /> : <Access onLogin={() => setModal('login')} />} /><Route path="/student" element={<Navigate to="/" replace />} /><Route path="/teacher" element={<Navigate to="/" replace />} /><Route path="/selection" element={<Navigate to="/" replace />} /><Route path="/admin/page" element={<Navigate to="/admin" replace />} /><Route path="/login" element={<Access onLogin={() => setModal('login')} />} /><Route path="*" element={<Empty title="Здесь пока пусто" text="Такой страницы нет. Все полезное — в библиотеке."><Link className="button" to="/">В библиотеку <Icon name="arrow" /></Link></Empty>} /></Routes></Suspense></main>
      <footer className="footer"><span>опора. <span>Место для вашего следующего шага.</span></span><span>База знаний · {new Date().getFullYear()}</span></footer>
    </div>
    {modal === 'login' && <Login onClose={() => setModal(null)} />}
    {modal === 'profile' && <Modal title="Мое пространство" onClose={() => setModal(null)}><p className="muted">Настройте подборку материалов под себя. Настройки сохраняются в этом браузере.</p><Preferences />{user && <div className="profile-detail"><strong>{user.name}</strong><span>{user.email}</span><span>{roleLabels[user.role]}</span><button className="button secondary" disabled={logout.isPending} onClick={() => logout.mutate(undefined, { onSuccess: () => setModal(null) })}><Icon name="logout" />Выйти из аккаунта</button>{logout.error && <p className="form-error" role="alert">{logout.error.message}</p>}</div>}</Modal>}
    {modal === 'help' && <Modal title="Знания ближе, чем кажется" onClose={() => setModal(null)}><p className="muted">Опора объединяет инструкции, учебные материалы и полезные инструменты. Ищите по содержимому, выбирайте свою аудиторию и сохраняйте важное.</p><div className="help-steps"><p><Icon name="search" /> Найдите ответ в библиотеке</p><p><Icon name="bookmark" /> Соберите личную коллекцию</p><p><Icon name="edit" /> Делитесь знаниями через редакцию</p></div><button className="button" onClick={() => setModal(null)}>Понятно <Icon name="check" /></button></Modal>}
  </div></ErrorBoundary></UserContext.Provider>;
}
function Access({ onLogin }: { onLogin: () => void }) { const user = useUser(); return <Empty title={user ? 'Доступ ограничен' : 'Войдите в свое пространство'} text={user ? 'Для этого раздела нужны права редактора или администратора.' : 'Библиотека открыта всем. Для управления материалами нужен аккаунт.'}>{!user && <button className="button" onClick={onLogin}>Войти в аккаунт <Icon name="arrow" /></button>}<Link className="text-link" to="/">Вернуться в библиотеку</Link></Empty>; }
function Login({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const navigate = useNavigate();
  const login = useMutation({ mutationFn: () => api<{ user: User }>('/auth/login', json('POST', { email, password })), onSuccess: ({ user }) => { queryClient.clear(); queryClient.setQueryData(['auth'], user); onClose(); navigate('/'); } });
  return <Modal title="С возвращением" onClose={onClose}><p className="muted">Войдите, чтобы работать с материалами и управлять пространством.</p><form className="form-stack" onSubmit={(event) => { event.preventDefault(); login.mutate(); }}><label>Email<input type="email" autoComplete="username" autoFocus required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label><label>Пароль<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Ваш пароль" /></label>{login.error && <p className="form-error" role="alert">{login.error.message}</p>}<button className="button" disabled={login.isPending}>{login.isPending ? 'Входим…' : 'Войти в пространство'}<Icon name="arrow" /></button></form></Modal>;
}
export function Preferences() {
  const preferences = usePreferences();
  const references = useQuery({ queryKey: ['references'], queryFn: () => api<References>('/references') });
  return <div className="form-stack"><label>Материалы для<select value={preferences.audience} onChange={(event) => preferences.update({ audience: event.target.value as 'all' | 'student' | 'teacher' })}><option value="all">Всех участников</option><option value="student">Студентов</option><option value="teacher">Преподавателей</option></select></label><div className="form-row"><label>Город<select value={preferences.city} onChange={(event) => preferences.update({ city: event.target.value })}><option value="">Все города</option>{references.data?.cities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Группа<select value={preferences.group} onChange={(event) => preferences.update({ group: event.target.value })}><option value="">Все группы</option>{references.data?.groups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>{references.error && <p role="alert" className="form-error">Не удалось загрузить справочники: {references.error.message}</p>}</div>;
}

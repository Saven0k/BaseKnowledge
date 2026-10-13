import { useEffect, useRef, type ReactNode } from 'react';
type IconName = 'library' | 'bookmark' | 'edit' | 'settings' | 'search' | 'arrow' | 'close' | 'menu' | 'grid' | 'list' | 'user' | 'chevron' | 'logout' | 'plus' | 'clock' | 'check' | 'book' | 'help' | 'trash' | 'history';
const paths: Record<IconName, ReactNode> = {
  library: <><path d="M4 5h6v15H4zM14 5h6v15h-6zM7 9h0M17 9h0" /></>,
  bookmark: <path d="M6 3h12v18l-6-4-6 4z" />, edit: <><path d="m15 4 5 5M4 20l5-1L20 8a3.5 3.5 0 0 0-5-5L4 14z" /></>,
  settings: <><path d="m9 3-1 3-3 1v4l-2 1 2 2v4l3 1 1 2h6l1-2 3-1v-4l2-2-2-1V7l-3-1-1-3z" /><circle cx="12" cy="12" r="3" /></>,
  search: <><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" /></>, arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  close: <path d="m6 6 12 12M6 18 18 6" />, menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  grid: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" />, list: <path d="M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>, chevron: <path d="m9 5 7 7-7 7" />,
  logout: <path d="M9 3H4v18h5m5-15 6 6-6 6M8 12h12" />, plus: <path d="M12 4v16M4 12h16" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, check: <path d="m5 12 4 4L19 6" />,
  book: <><path d="M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3zM12 6v15" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3v.1" /></>,
  trash: <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />,
  history: <><path d="M3 10a9 9 0 1 1 2 8M3 4v6h6M12 7v5l4 2" /></>,
};
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) { return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>; }
export function Logo() { return <span className="logo"><svg width="32" height="34" viewBox="0 0 32 34" aria-hidden="true"><path fill="currentColor" d="M0 30V2h8v19h16V2h8v28zM8 2h16v8H8z" /></svg><span>опора<span className="logo-dot">.</span></span></span>; }
export function Loading({ label = 'Загружаем материалы' }: { label?: string }) { return <div className="state-box" role="status"><span className="spinner" /><p>{label}…</p></div>; }
export function ErrorState({ error, retry }: { error: Error; retry?: () => void }) { return <div className="state-box error-state" role="alert"><Icon name="help" size={30} /><h3>Не получилось загрузить данные</h3><p>{error.message}</p>{retry && <button className="button secondary" onClick={retry}>Попробовать еще раз</button>}</div>; }
export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) { return <div className="state-box empty-state"><div className="empty-icon"><Icon name="book" size={30} /></div><h3>{title}</h3><p>{text}</p>{children}</div>; }
export function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} onCancel={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Закрыть" onClick={onClose}><Icon name="close" /></button></div>{children}</dialog>;
}
export function Art({ category, large = false }: { category: string; large?: boolean }) {
  return <div className={`card-art art-${category} ${large ? 'large-art' : ''}`} aria-hidden="true"><svg viewBox="0 0 320 150" fill="none"><circle className="art-orbit" cx="166" cy="80" r="58" /><circle className="art-orbit" cx="166" cy="80" r="38" />{category === 'career' ? <><path className="art-shape" d="M99 107h34V83h34V60h34V37h32v80H99z" /><path className="art-line" d="m114 56 60-32m-16 1 17-2-7 14" /></> : category === 'tools' ? <><rect className="art-shape" x="105" y="36" width="120" height="79" rx="9" /><path className="art-line" d="m141 62-16 14 16 14m48-28 16 14-16 14m-17-35-14 42M96 125h138" /></> : category === 'study' ? <><path className="art-shape" d="M105 36h41l19 12 19-12h42v80h-42l-19 12-19-12h-41z" /><path className="art-line" d="M165 49v63M121 56h22m-22 15h22m-22 15h22m44-30h22m-22 15h22m-22 15h22" /></> : <><path className="art-shape" d="m166 29 30 51-30 51-30-51z" /><path className="art-line" d="m166 55 14 25-14 25-14-25zM95 80h25m94 0h25M166 10v10m0 120v10" /></>}<circle className="art-spark" cx="78" cy="46" r="5" /><path className="art-line" d="M242 100v12m-6-6h12" /></svg></div>;
}

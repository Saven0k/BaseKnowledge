import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { categoryName, formatDate, readTime, statusLabels, type Post } from './domain';
import { canEdit, useUser } from './App';
import { usePreferences } from './store';
import { Art, ErrorState, Icon, Loading } from './ui';
export default function Article() {
  const { id } = useParams(); const user = useUser(); const preferences = usePreferences();
  const query = useQuery({ queryKey: ['post', id], queryFn: ({ signal }) => api<{ post: Post }>(`/posts/${encodeURIComponent(id!)}`, { signal }) });
  if (query.isPending) return <Loading />; if (query.error) return <ErrorState error={query.error} retry={() => query.refetch()} />;
  const post = query.data.post; const saved = preferences.bookmarks.includes(post.id);
  return <article className="article-page"><Link className="back-link" to="/"><span>←</span> Назад в библиотеку</Link><div className="article-top"><span className={`category-tag tag-${post.category}`}>{categoryName(post.category)}</span>{post.status !== 'published' && <span className="status-tag">{statusLabels[post.status]}</span>}</div><h1>{post.title}</h1><p className="article-excerpt">{post.excerpt}</p><div className="article-meta"><span className="author-avatar">{(post.author || 'О')[0]}</span><span><strong>{post.author || 'Редакция Опоры'}</strong><small>{formatDate(post.updated_at || post.date_created)} · {readTime(post.content)} мин чтения</small></span><div className="article-actions"><button className={`button secondary ${saved ? 'saved' : ''}`} onClick={() => preferences.toggleBookmark(post.id)}><Icon name="bookmark" size={17} />{saved ? 'Сохранено' : 'Сохранить'}</button>{canEdit(user) && <Link to={`/editor/${post.id}`} className="icon-button" aria-label="Редактировать материал"><Icon name="edit" /></Link>}</div></div><div className="article-cover">{post.image_path ? <img src={post.image_path} alt="Обложка материала" /> : <Art category={post.category} large />}</div><div className="article-content" dangerouslySetInnerHTML={{ __html: post.content }} /><div className="article-bottom"><div><h3>Пригодится еще?</h3><p>Сохраните материал и возвращайтесь к нему, когда нужно.</p></div><button className="button" onClick={() => preferences.toggleBookmark(post.id)}><Icon name="bookmark" />{saved ? 'Убрать из сохраненного' : 'Добавить в коллекцию'}</button></div></article>;
}

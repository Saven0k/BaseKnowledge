import { useEffect, useState } from 'react'
import axios from 'axios'
import { getEmojis, type EmojiItem } from '../api/emojiApi'
import './EmojiFinder.css'

const EMPTY_ITEMS: EmojiItem[] = []

export default function EmojiFinder() {
  const [emojis, setEmojis] = useState<EmojiItem[]>(EMPTY_ITEMS)
  const [searchTerm, setSearchTerm] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()

    async function loadEmojis() {
      setIsLoading(true)
      setErrorMessage(null)

      try {
        const items = await getEmojis(searchTerm, controller.signal)
        setEmojis(items)
      } catch (error: unknown) {
        if (controller.signal.aborted || axios.isCancel(error)) return

        setEmojis(EMPTY_ITEMS)
        setErrorMessage(
          error instanceof Error ? error.message : 'Не удалось загрузить эмодзи.',
        )
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }

    void loadEmojis()
    return () => controller.abort()
  }, [searchTerm])

  return (
    <main className="emoji-page">
      <header className="page-header">
        <p className="eyebrow">Emoji Finder</p>
        <h1>Найди нужный эмодзи</h1>
        <p className="page-intro">
          Ищи по названию или ключевому слову — результаты приходят с API.
        </p>
      </header>

      <section className="search-panel" aria-label="Поиск эмодзи">
        <label className="visually-hidden" htmlFor="emoji-search">
          Название или ключевое слово
        </label>
        <span className="search-icon" aria-hidden="true">⌕</span>
        <input
          id="emoji-search"
          type="search"
          value={searchTerm}
          placeholder="Например, fire, smile или heart"
          autoComplete="off"
          onChange={(event) => setSearchTerm(event.target.value)}
        />
        {searchTerm && (
          <button
            className="clear-button"
            type="button"
            onClick={() => setSearchTerm('')}
          >
            Очистить
          </button>
        )}
      </section>

      <section className="results-section" aria-label="Результаты поиска">
        <div className="results-heading">
          <h2>{searchTerm ? 'Результаты поиска' : 'Все эмодзи'}</h2>
          {!isLoading && !errorMessage && (
            <span className="result-count">{emojis.length} найдено</span>
          )}
        </div>

        {isLoading && (
          <div className="emoji-grid" role="status" aria-live="polite" aria-label="Загрузка эмодзи">
            {Array.from({ length: 8 }, (_, index) => (
              <div className="emoji-card skeleton-card" key={index}>
                <span className="skeleton-icon" />
                <span className="skeleton-line skeleton-title" />
                <span className="skeleton-line skeleton-keywords" />
              </div>
            ))}
          </div>
        )}

        {!isLoading && errorMessage && (
          <div className="message-card error-card" role="alert">
            <span className="message-symbol" aria-hidden="true">!</span>
            <div>
              <h3>Не удалось загрузить данные</h3>
              <p>{errorMessage}</p>
            </div>
          </div>
        )}

        {!isLoading && !errorMessage && emojis.length === 0 && (
          <div className="message-card empty-card" role="status">
            <span className="message-symbol" aria-hidden="true">⌕</span>
            <div>
              <h3>Эмодзи не найдены</h3>
              <p>Попробуй изменить запрос или очистить поле поиска.</p>
            </div>
          </div>
        )}

        {!isLoading && !errorMessage && emojis.length > 0 && (
          <div className="emoji-grid">
            {emojis.map((item) => (
              <article className="emoji-card" key={item.id ?? `${item.emoji}-${item.title}`}>
                <span className="emoji-symbol" aria-hidden="true">{item.emoji}</span>
                <h3>{item.title}</h3>
                <p className="emoji-keywords">{item.keywords}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

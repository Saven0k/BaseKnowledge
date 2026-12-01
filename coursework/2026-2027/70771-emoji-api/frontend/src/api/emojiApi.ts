import axios from 'axios'

export interface EmojiItem {
  id?: number
  emoji: string
  title: string
  keywords: string
}

const API_URL = import.meta.env.VITE_EMOJI_API_URL ?? 'http://localhost:3000/api/emojis'

export async function getEmojis(query = '', signal?: AbortSignal): Promise<EmojiItem[]> {
  const search = query.trim()

  try {
    const response = await axios.get<EmojiItem[]>(API_URL, {
      params: search ? { q: search } : undefined,
      signal,
    })

    if (!Array.isArray(response.data)) {
      throw new Error('Сервер вернул данные в неожиданном формате.')
    }

    return response.data
  } catch (error: unknown) {
    if (axios.isCancel(error)) throw error

    if (axios.isAxiosError(error)) {
      const message = error.response
        ? `Сервер вернул ошибку (${error.response.status}).`
        : 'Не удалось подключиться к серверу. Проверьте, запущен ли он на порту 3000.'
      throw new Error(message, { cause: error })
    }

    if (error instanceof Error) throw error
    throw new Error('Не удалось загрузить эмодзи.')
  }
}

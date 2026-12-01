import axios from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getEmojis } from './emojiApi'

vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>()
  return {
    ...actual,
    default: { ...actual.default, get: vi.fn(), isCancel: actual.default.isCancel, isAxiosError: actual.default.isAxiosError },
  }
})

const mockedGet = vi.mocked(axios.get)

afterEach(() => vi.resetAllMocks())

describe('getEmojis', () => {
  it('fetches all emoji items when the query is empty', async () => {
    const items = [{ title: 'Fire', emoji: '🔥', keywords: 'flame hot' }]
    mockedGet.mockResolvedValueOnce({ data: items })

    await expect(getEmojis()).resolves.toEqual(items)
    expect(mockedGet).toHaveBeenCalledWith('http://localhost:3000/api/emojis', {
      params: undefined,
      signal: undefined,
    })
  })

  it('trims and passes the search query and cancellation signal', async () => {
    const controller = new AbortController()
    mockedGet.mockResolvedValueOnce({ data: [] })

    await getEmojis('  fire  ', controller.signal)

    expect(mockedGet).toHaveBeenCalledWith('http://localhost:3000/api/emojis', {
      params: { q: 'fire' },
      signal: controller.signal,
    })
  })

  it('rejects a response that is not an array', async () => {
    mockedGet.mockResolvedValueOnce({ data: { title: 'Fire' } })

    await expect(getEmojis()).rejects.toThrow('Сервер вернул данные в неожиданном формате.')
  })

  it('converts network errors to a readable message', async () => {
    const networkError = Object.assign(new Error('Network Error'), { isAxiosError: true })
    mockedGet.mockRejectedValueOnce(networkError)

    await expect(getEmojis()).rejects.toThrow('Не удалось подключиться к серверу.')
  })
})

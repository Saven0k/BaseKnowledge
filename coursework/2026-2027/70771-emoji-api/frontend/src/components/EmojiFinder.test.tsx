import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EmojiFinder from './EmojiFinder'
import { getEmojis, type EmojiItem } from '../api/emojiApi'

vi.mock('../api/emojiApi', () => ({ getEmojis: vi.fn() }))

const mockedGetEmojis = vi.mocked(getEmojis)
const sample: EmojiItem[] = [
  { title: 'Fire', emoji: '🔥', keywords: 'flame hot' },
  { title: 'Heart', emoji: '❤️', keywords: 'love red' },
]

beforeEach(() => vi.resetAllMocks())
afterEach(cleanup)

describe('EmojiFinder', () => {
  it('shows loading state and then renders emoji cards', async () => {
    let resolveRequest: ((items: EmojiItem[]) => void) | undefined
    mockedGetEmojis.mockReturnValueOnce(new Promise((resolve) => { resolveRequest = resolve }))

    render(<EmojiFinder />)
    expect(screen.getByRole('status', { name: 'Загрузка эмодзи' })).toBeInTheDocument()

    resolveRequest?.(sample)

    expect(await screen.findByRole('heading', { name: 'Fire' })).toBeInTheDocument()
    expect(screen.getByText('flame hot')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Heart' })).toBeInTheDocument()
  })

  it('requests each search value and clears the query', async () => {
    const user = userEvent.setup()
    mockedGetEmojis.mockResolvedValue(sample)
    render(<EmojiFinder />)
    await screen.findByRole('heading', { name: 'Fire' })

    const input = screen.getByLabelText('Название или ключевое слово')
    await user.type(input, 'fi')
    await waitFor(() => expect(mockedGetEmojis).toHaveBeenLastCalledWith('fi', expect.any(AbortSignal)))
    await user.click(screen.getByRole('button', { name: 'Очистить' }))
    await waitFor(() => expect(mockedGetEmojis).toHaveBeenLastCalledWith('', expect.any(AbortSignal)))
  })

  it('shows the empty result message', async () => {
    mockedGetEmojis.mockResolvedValueOnce([])

    render(<EmojiFinder />)

    expect(await screen.findByText('Эмодзи не найдены')).toBeInTheDocument()
  })

  it('shows API errors accessibly', async () => {
    mockedGetEmojis.mockRejectedValueOnce(new Error('Сервер недоступен'))

    render(<EmojiFinder />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер недоступен')
  })
})

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../../i18n'
import MusicChatConsent from './MusicChatConsent'

const api = vi.hoisted(() => ({ chatPreview: vi.fn(), chatConfirm: vi.fn(), executeArrangement: vi.fn() }))
vi.mock('../../api/music', () => ({ musicApi: api }))
vi.mock('../../api/arrangement', () => ({ executeArrangement: api.executeArrangement }))

const selection = { model_config_id: 'demo', session_id: 'one', revision: 24, purpose: 'analysis', language: 'zh' }
const preview = {
  model_name: 'model-stub', provider: 'ollama', origin: 'https://stub.invalid',
  prompt: '工程版本 24，音符总数 200。', token: 'opaque-token', expires_in: 120,
}
const props = { modelId: 'demo', sessionId: 'one', revision: 24, arrangement: false }
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  api.chatPreview.mockResolvedValue(preview)
  api.chatConfirm.mockResolvedValue({ text: '<img src=x>**reply**' })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

it('shows the exact model, destination and prompt before a separate single-use confirmation', async () => {
  const storage = JSON.stringify([localStorage, sessionStorage])
  const { container } = render(<MusicChatConsent {...props} />)
  expect(api.chatPreview).not.toHaveBeenCalled()
  expect(screen.queryByText('预览编曲草案请求')).toBeNull()
  click('预览进度分析请求')
  await screen.findByText(preview.prompt)
  expect(screen.getByText(preview.model_name)).toBeTruthy()
  expect(screen.getByText(preview.origin)).toBeTruthy()
  expect(api.chatPreview).toHaveBeenCalledWith(selection, expect.any(AbortSignal))
  expect(screen.queryByText(preview.token)).toBeNull()
  click('取消发送')
  expect(api.chatConfirm).not.toHaveBeenCalled()
  click('预览进度分析请求')
  await screen.findByText(preview.prompt)
  click('确认发送一次并分析')
  expect(await screen.findByText('<img src=x>**reply**')).toBeTruthy()
  expect(container.querySelector('img')).toBeNull()
  expect(api.chatConfirm).toHaveBeenCalledExactlyOnceWith(selection, preview.token, expect.any(AbortSignal))
  expect(screen.queryByText(preview.prompt)).toBeNull()
  expect(JSON.stringify([localStorage, sessionStorage])).toBe(storage)
  click('清除回复')
  expect(screen.queryByText(/reply/)).toBeNull()
  expect(screen.queryByText('确认发送一次并分析')).toBeNull()
})

it('keeps draft consent separate from analysis and file creation', async () => {
  api.chatConfirm.mockResolvedValue({ arrangement: {
    preview_id: 'b'.repeat(64), project_revision: 24, iteration_revision: 3, expires_at: new Date(Date.now() + 120000).toISOString(),
    tracks: 2, changed_notes: 5, added_notes: 0, total_notes: 200,
    draft: { track: 1, start_bar: 1, end_bar: 2, operation: 'velocity', amount: 4 },
  } })
  render(<MusicChatConsent {...props} arrangement />)
  click('预览编曲草案请求')
  await screen.findByText(preview.prompt)
  expect(screen.queryByText('确认发送一次并分析')).toBeNull()
  expect(api.chatConfirm).not.toHaveBeenCalled()
  click('确认发送一次并请求草案')
  expect(await screen.findByText(/隔离编曲预览/)).toBeTruthy()
  expect(api.chatConfirm).toHaveBeenCalledExactlyOnceWith({ ...selection, purpose: 'arrangement' }, preview.token, expect.any(AbortSignal))
  expect(api.executeArrangement).not.toHaveBeenCalled()
})

it('discards expired or failed previews without resubmitting or exposing errors', async () => {
  render(<MusicChatConsent {...props} />)
  vi.useFakeTimers()
  await act(async () => { click('预览进度分析请求') })
  expect(screen.getByText(preview.prompt)).toBeTruthy()
  act(() => vi.advanceTimersByTime(120001))
  expect(screen.queryByText(preview.prompt)).toBeNull()
  expect(api.chatConfirm).not.toHaveBeenCalled()
  vi.useRealTimers()
  api.chatConfirm.mockRejectedValueOnce(new Error('private-path'))
  click('预览进度分析请求')
  await screen.findByText(preview.prompt)
  click('确认发送一次并分析')
  await screen.findByRole('alert')
  expect(screen.queryByText(/private-path|确认发送一次并分析/)).toBeNull()
  expect(api.chatConfirm).toHaveBeenCalledTimes(1)
})

it('aborts a pending answer and discards it when the card is cleared', async () => {
  let resolve!: (result: { text: string }) => void
  api.chatConfirm.mockImplementationOnce(() => new Promise(done => { resolve = done }))
  const page = render(<MusicChatConsent {...props} />)
  click('预览进度分析请求')
  await screen.findByText(preview.prompt)
  click('确认发送一次并分析')
  page.unmount()
  expect(api.chatConfirm.mock.calls[0][2].aborted).toBe(true)
  render(<MusicChatConsent {...props} sessionId="two" />)
  await act(async () => resolve({ text: 'old-answer' }))
  expect(screen.queryByText('old-answer')).toBeNull()
})

it('previews only a bounded operation, track and bar range and binds it to the confirmed request', async () => {
  render(<MusicChatConsent {...props} arrangement take={{ start: 78, end: 93, tracks: 7 }} />)
  fireEvent.click(screen.getByLabelText('指定编曲操作、轨道与小节'))
  fireEvent.change(screen.getByLabelText('补丁轨'), { target: { value: '2' } })
  fireEvent.change(screen.getByLabelText('结束小节'), { target: { value: '94' } })
  click('预览编曲草案请求')
  expect(api.chatPreview).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('结束小节'), { target: { value: '81' } })
  click('预览编曲草案请求')
  await screen.findByText(preview.prompt)
  const preset = { track: 2, operation: 'echo', start_bar: 78, end_bar: 81 }
  const chosen = { ...selection, purpose: 'arrangement', preset }
  expect(api.chatPreview).toHaveBeenCalledExactlyOnceWith(chosen, expect.any(AbortSignal))
  expect(api.chatConfirm).not.toHaveBeenCalled()
  click('确认发送一次并请求草案')
  await screen.findByRole('alert')
  expect(api.chatConfirm).toHaveBeenCalledExactlyOnceWith(chosen, preview.token, expect.any(AbortSignal))
  expect(api.executeArrangement).not.toHaveBeenCalled()
})

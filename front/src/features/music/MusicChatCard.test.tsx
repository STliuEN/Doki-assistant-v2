import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../../i18n'
import AIChat from '../../pages/AIChat'
import { WorkbenchProvider } from '../workbench/WorkbenchProvider'
import { invalidateMusic } from '../../api/music'

const api = vi.hoisted(() => ({
  get: vi.fn(), project: vi.fn(), verifyExport: vi.fn(), runStream: vi.fn(), messages: vi.fn(),
}))
vi.mock('../../api/workbench', () => ({ workbenchApi: api }))
vi.mock('../../api/music', async importOriginal => ({
  ...await importOriginal<typeof import('../../api/music')>(),
  musicApi: { project: api.project, verifyExport: api.verifyExport },
}))
vi.mock('../../api/modelConfig', () => ({ modelConfigApi: {
  list: async () => ({ data: [{ id: 'demo', is_active: true, model_name: 'stub' }] }),
} }))
vi.mock('../../api/chat', () => ({ chatApi: {
  promptModes: async () => ({ data: [] }), skills: async () => ({ data: {} }),
} }))
vi.mock('../../api/sessions', () => ({ sessionsApi: { messages: api.messages } }))
vi.mock('../chat/hooks/useChatStream', () => ({ useChatStream: () => ({ loading: false, runStream: api.runStream, formatThinkingDetail: () => 'step' }) }))

const project = {
  alias: 'private-alias', revision: 24, track_count: 8, isolated_export_available: true,
  part_adoptions: [{ part_name: 'private-name', status: 'confirmed', pending_count: 2 }],
  latest_iteration: {
    revision: 3, tracks: 2, notes: 10, start_bar: 7, end_bar: 8, cubase_validated: true, cubase_applied: false,
  },
}
const verified = {
  ok: true, project_revision: 24, iteration_revision: 3, tracks: 2, nominal_notes: 10, actual_notes: 10,
  exact_tracks: 2, export_ppq: 960, scope: 'isolated_midi', cubase_applied: false,
}

function Page({ owner = 'test-a' }) {
  return (
    <MemoryRouter initialEntries={['/chat/one']}>
      <WorkbenchProvider key={owner} owner={owner}>
        <Link to="/chat/two">switch</Link>
        <Routes><Route path="/chat/:sessionId?" element={<AIChat />} /></Routes>
      </WorkbenchProvider>
    </MemoryRouter>
  )
}

const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))
const read = () => click('查看音乐进度')
const revision = '工程版本 · rev 24'

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  api.get.mockResolvedValue({ config: { disabled: [] } })
  api.messages.mockResolvedValue({ data: { messages: [{ id: 1, role: 'assistant', content: 'prior' }] } })
  api.project.mockResolvedValue(project)
  api.verifyExport.mockResolvedValue(verified)
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  vi.resetAllMocks()
})

it('keeps the local read and verification out of the draft, model requests, history and browser storage', async () => {
  render(<Page />)
  await screen.findByText('prior')
  const input = screen.getByPlaceholderText('输入你的问题...')
  fireEvent.change(input, { target: { value: 'a separate question' } })
  expect(api.project).not.toHaveBeenCalled()
  const storage = JSON.stringify([localStorage, sessionStorage])
  await read()
  expect(await screen.findByText(revision)).toBeTruthy()
  expect(screen.getByText(/已确认声部 1 \/ 1 · 待办 2/)).toBeTruthy()
  expect(screen.getByText(/最近制作 · rev 3 · 小节 7–8/)).toBeTruthy()
  expect(screen.queryByText(/private-/)).toBeNull()
  expect(api.project).toHaveBeenCalledWith(expect.any(AbortSignal))
  expect(api.verifyExport).not.toHaveBeenCalled()
  await click('隔离副本验证')
  await screen.findByText('隔离副本 MIDI 一致')
  expect(screen.getByText('仅隔离副本 · 生产工程未应用')).toBeTruthy()
  expect(api.verifyExport).toHaveBeenCalledWith(expect.any(AbortSignal))
  expect(api.runStream).not.toHaveBeenCalled()
  expect(api.messages).toHaveBeenCalledTimes(1)
  expect(JSON.stringify([localStorage, sessionStorage])).toBe(storage)
  expect(screen.getByDisplayValue('a separate question')).toBeTruthy()
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(screen.queryByText(revision)).toBeNull()
  expect(api.runStream).toHaveBeenCalledTimes(1)
  const body = api.runStream.mock.calls[0][0].body
  expect(body.query).toBe('a separate question')
  expect(JSON.stringify(body)).not.toMatch(/private-|rev 24|isolated_midi|music|960/)
})

it('clears on model, session or account change and discards late reads', async () => {
  const mounted = render(<Page />)
  await screen.findByText('prior')
  await read()
  await screen.findByText(revision)
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'demo' } })
  expect(screen.queryByText(revision)).toBeNull()
  let finish!: (value: typeof project) => void
  api.project.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await read()
  fireEvent.click(screen.getByText('switch'))
  await waitFor(() => expect(api.messages).toHaveBeenCalledWith('two'))
  expect(api.project.mock.calls[1][0].aborted).toBe(true)
  await act(async () => finish(project))
  expect(screen.queryByText(revision)).toBeNull()
  await read()
  await screen.findByText(revision)
  mounted.rerender(<Page owner="test-b" />)
  await screen.findByText('prior')
  expect(screen.queryByText(revision)).toBeNull()
  expect(api.project).toHaveBeenCalledTimes(3)
  expect(api.runStream).not.toHaveBeenCalled()
})

it('clears on revocation during comparison, tab changes and manual dismissal without automatically re-reading', async () => {
  let finish!: (value: typeof verified) => void
  api.verifyExport.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  render(<Page />)
  await screen.findByText('prior')
  await read()
  await click('隔离副本验证')
  invalidateMusic('invalidate')
  await waitFor(() => {
    expect(screen.queryByText(revision)).toBeNull()
    expect(api.verifyExport.mock.calls[0][0].aborted).toBe(true)
  })
  await act(async () => finish(verified))
  expect(screen.queryByText('隔离副本 MIDI 一致')).toBeNull()
  await read()
  await screen.findByText(revision)
  fireEvent(document, new Event('visibilitychange'))
  expect(screen.queryByText(revision)).toBeNull()
  await read()
  await click('清除音乐预览')
  expect(screen.queryByText(revision)).toBeNull()
  expect(api.project).toHaveBeenCalledTimes(3)
  expect(api.runStream).not.toHaveBeenCalled()
})

it('preserves an unsent draft across music setting refreshes, including a failed refresh', async () => {
  render(<Page />)
  await screen.findByText('prior')
  const input = screen.getByPlaceholderText('输入你的问题...')
  fireEvent.change(input, { target: { value: 'keep this draft' } })
  await read()
  await screen.findByText(revision)
  api.get.mockRejectedValueOnce(new Error('offline'))
  invalidateMusic('workbench')
  await screen.findByRole('alert')
  expect(screen.queryByText(revision)).toBeNull()
  expect(screen.getByDisplayValue('keep this draft')).toBe(input)
  api.get.mockResolvedValueOnce({ config: { disabled: ['music'] } })
  invalidateMusic('workbench')
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  expect(screen.queryByRole('button', { name: '查看音乐进度' })).toBeNull()
  expect(screen.getByDisplayValue('keep this draft')).toBe(input)
  expect(api.messages).toHaveBeenCalledTimes(1)
})

it('rejects denied reads and stale results without exposing error details or sending a chat request', async () => {
  api.project.mockRejectedValueOnce(new Error('private-path'))
  api.verifyExport.mockResolvedValueOnce({ ...verified, project_revision: 25 })
  render(<Page />)
  await screen.findByText('prior')
  await read()
  await screen.findByRole('alert')
  expect(screen.queryByText(/private-|隔离副本验证/)).toBeNull()
  await read()
  await click('隔离副本验证')
  await screen.findByRole('alert')
  expect(screen.queryByText(revision)).toBeNull()
  expect(screen.queryByText('960 PPQ')).toBeNull()
  expect(api.runStream).not.toHaveBeenCalled()
})

it('does not carry local data into regeneration or expose verification without a validated take', async () => {
  api.project.mockResolvedValueOnce({ ...project, latest_iteration: null, isolated_export_available: false })
  render(<Page />)
  await screen.findByText('prior')
  await read()
  await screen.findByText('暂无制作记录')
  expect(screen.queryByText('隔离副本验证')).toBeNull()
  await click('刷新音乐进度')
  await screen.findByText(revision)
  fireEvent.click(screen.getByTitle('重新生成'))
  expect(screen.queryByText(revision)).toBeNull()
  expect(api.runStream).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(api.runStream.mock.calls[0][0].body)).not.toMatch(/private-|rev 24|music|isolated_midi/)
})

it('stays absent with music disabled', async () => {
  api.get.mockResolvedValue({ config: { disabled: ['music'] } })
  render(<Page />)
  await screen.findByText('prior')
  expect(screen.queryByText('查看音乐进度')).toBeNull()
  expect(api.project).not.toHaveBeenCalled()
})

it('ignores late history, composition keys and normal attempts to send over a pending decision', async () => {
  const first = Promise.withResolvers<unknown>()
  api.messages.mockReturnValueOnce(first.promise)
  render(<Page />)
  await waitFor(() => expect(api.messages).toHaveBeenCalledWith('one'))
  fireEvent.click(screen.getByText('switch'))
  await screen.findByText('prior')
  await act(async () => first.resolve({ data: { messages: [{ id: 1, role: 'user', content: 'stale' }] } }))
  expect(screen.queryByText('stale')).toBeNull()
  const input = screen.getByPlaceholderText('输入你的问题...')
  fireEvent.change(input, { target: { value: '中文' } })
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 })
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
  expect(api.runStream).not.toHaveBeenCalled()
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(api.runStream.mock.calls[0][0].body.session_id).toBe('two')
  act(() => api.runStream.mock.calls[0][0].handlers.onThinking('confirm', 'review', { pending_action_id: 'p' }))
  fireEvent.change(input, { target: { value: 'draft' } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(api.runStream).toHaveBeenCalledTimes(1)
  expect(screen.getByDisplayValue('draft')).toBeTruthy()
  expect(screen.queryByText('查看音乐进度')).toBeNull()
})

it('offers an explicit decision on a pending action during regeneration', async () => {
  render(<Page />)
  await screen.findByText('prior')
  fireEvent.click(screen.getByTitle('重新生成'))
  act(() => api.runStream.mock.calls[0][0].handlers.onThinking('confirm', 'review', { pending_action_id: 'p' }))
  expect(screen.getByRole('button', { name: '确认执行' })).toBeTruthy()
  expect(api.runStream).toHaveBeenCalledTimes(1)
  await click('取消')
  expect(api.runStream.mock.calls[1][0].body).toEqual({ pending_action_id: 'p', session_id: 'one', confirmed: false })
})

it('only fills an empty draft and leaves sending to the user', async () => {
  render(<Page />)
  await screen.findByText('prior')
  await click('新建对话')
  const seed = '帮我把今天的任务排出优先级'
  await click(seed)
  expect(screen.getByDisplayValue(seed)).toBeTruthy()
  expect(screen.queryByRole('button', { name: seed })).toBeNull()
  expect(api.runStream).not.toHaveBeenCalled()
})

it('keeps a local read available while policy blocks sharing', async () => {
  api.get.mockResolvedValue({ config: { disabled: [], confirmation: 'block' } })
  render(<Page />)
  await screen.findByText('prior')
  await read()
  await screen.findByText(revision)
  expect(screen.queryByText('预览进度分析请求')).toBeNull()
  expect(api.runStream).not.toHaveBeenCalled()
})

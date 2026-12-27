import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import NoteEditor from './NoteEditor'
import MemoryCenter from './MemoryCenter'

const notes = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn(), create: vi.fn() }))
const memory = vi.hoisted(() => ({ today: vi.fn(), list: vi.fn(), create: vi.fn() }))
vi.mock('../api/notes', () => ({ notesApi: notes }))
vi.mock('../api/memory', () => ({ memoryApi: memory }))
vi.mock('../api/noteTemplates', () => ({ noteTemplatesApi: { list: async () => ({ data: [] }) } }))
vi.mock('../features/workbench/context', () => ({
  useWorkbench: () => ({ config: {}, owner: 'test-owner' }), enabled: () => false,
}))
vi.mock('../features/notes', () => ({ OutlinePanel: () => null, RelatedFragments: () => null }))
vi.mock('../components/TiptapEditor', () => ({
  default: ({ value }: { value: string }) => <p>{value}</p>,
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const noteA = { id: 'a', title: 'A', content: 'Body A', category: 'work', tags: ['important'] }
const noteB = { id: 'b', title: 'B', content: 'Body B', category: 'life', tags: [] }

function renderEditor(path = '/notes/a') {
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Link to="/notes/b">Open B</Link>
      <Routes><Route path="/notes/:id" element={<NoteEditor />} /></Routes>
    </MemoryRouter>,
  )
}

function saveShortcut() {
  fireEvent.keyDown(window, { key: 's', ctrlKey: true })
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.resetAllMocks()
})

describe('note write safety', () => {
  it('locks the complete new note during creation and preserves it on failure', async () => {
    const pending = Promise.withResolvers<void>()
    notes.create.mockReturnValueOnce(pending.promise)
    renderEditor('/notes/new')
    const title = screen.getByPlaceholderText('未命名笔记')
    fireEvent.change(title, { target: { value: 'Draft' } })
    click('保存')
    expect(title.closest('[inert]')).toBeTruthy()
    expect(screen.getByPlaceholderText('添加标签...').closest('[inert]')).toBeTruthy()
    saveShortcut()
    expect(notes.create).toHaveBeenCalledTimes(1)
    await act(async () => pending.reject(new Error('offline')))
    expect(screen.getByDisplayValue('Draft').closest('[inert]')).toBeNull()
  })

  it('blocks edits on failed loads and enables saving only after a successful retry', async () => {
    notes.get.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ data: noteA })
    notes.update.mockResolvedValue({})
    renderEditor()
    await screen.findByRole('alert')
    expect(screen.queryByPlaceholderText('未命名笔记')).toBeNull()
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
    saveShortcut()
    expect(notes.update).not.toHaveBeenCalled()
    click('重试')
    await screen.findByText('Body A')
    fireEvent.change(screen.getByDisplayValue('A'), { target: { value: 'Edited' } })
    click('保存')
    await waitFor(() => expect(notes.update).toHaveBeenCalledWith('a', {
      title: 'Edited', content: noteA.content, category: 'work', tags: noteA.tags,
    }))
  })

  it('rejects a response that belongs to another note', async () => {
    notes.get.mockResolvedValue({ data: noteB })
    renderEditor()
    await screen.findByRole('alert')
    saveShortcut()
    expect(notes.update).not.toHaveBeenCalled()
    expect(screen.queryByText('Body B')).toBeNull()
  })

  it('never writes the previous document while the next one is loading', async () => {
    const pending = Promise.withResolvers<{ data: typeof noteB }>()
    notes.get.mockResolvedValueOnce({ data: noteA }).mockReturnValueOnce(pending.promise)
    renderEditor()
    await screen.findByText('Body A')
    fireEvent.click(screen.getByText('Open B'))
    await waitFor(() => expect(notes.get).toHaveBeenCalledWith('b'))
    saveShortcut()
    expect(notes.update).not.toHaveBeenCalled()
    expect(screen.queryByText('Body A')).toBeNull()
    await act(async () => pending.resolve({ data: noteB }))
    expect(screen.getByText('Body B')).toBeTruthy()
  })

  it('ignores late loads and prevents overlapping keyboard saves', async () => {
    const first = Promise.withResolvers<{ data: typeof noteA }>()
    const saving = Promise.withResolvers<void>()
    notes.get.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ data: noteB })
    notes.update.mockReturnValue(saving.promise)
    renderEditor()
    fireEvent.click(screen.getByText('Open B'))
    await screen.findByText('Body B')
    await act(async () => first.resolve({ data: noteA }))
    expect(screen.getByText('Body B')).toBeTruthy()
    saveShortcut()
    saveShortcut()
    expect(notes.update).toHaveBeenCalledTimes(1)
    expect(notes.update).toHaveBeenCalledWith('b', expect.objectContaining({ content: 'Body B' }))
    await act(async () => saving.resolve())
  })
})

describe('memory creation', () => {
  it('locks the draft during a request, keeps it on failure, and clears it on success', async () => {
    const pending = Promise.withResolvers<void>()
    memory.today.mockResolvedValue({ memories: [] })
    memory.create.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({})
    render(<MemoryCenter />)
    await screen.findByText('没有符合条件的记忆事项')
    click('新建')
    const title = screen.getByPlaceholderText('标题')
    const body = screen.getByPlaceholderText('补充内容')
    fireEvent.change(title, { target: { value: 'Title' } })
    fireEvent.change(body, { target: { value: 'Draft' } })
    const submit = screen.getByRole('button', { name: '保存' })
    fireEvent.click(submit)
    fireEvent.click(submit)
    expect(memory.create).toHaveBeenCalledTimes(1)
    expect(title.matches(':disabled')).toBe(true)
    expect(body.matches(':disabled')).toBe(true)
    await act(async () => pending.reject(new Error()))
    expect(title.matches(':disabled')).toBe(false)
    expect(screen.getByDisplayValue('Draft')).toBeTruthy()
    click('保存')
    await waitFor(() => expect(screen.queryByPlaceholderText('标题')).toBeNull())
    expect(memory.create).toHaveBeenCalledTimes(2)
    expect(memory.create).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Title', content: 'Draft' }))
    click('新建')
    expect(screen.queryByDisplayValue('Draft')).toBeNull()
  })
})

it('does not show an old memory filter after a slow response', async () => {
  const first = Promise.withResolvers<unknown>()
  memory.today.mockReturnValueOnce(first.promise)
  memory.list.mockResolvedValue({ memories: [{ id: 'b', type: 'memo', title: 'Current' }] })
  render(<MemoryCenter />)
  click('进行中')
  await screen.findByText('Current')
  await act(async () => first.resolve({ memories: [{ id: 'a', type: 'todo', title: 'Stale' }] }))
  expect(screen.queryByText('Stale')).toBeNull()
  expect(screen.getByText('Current')).toBeTruthy()
})

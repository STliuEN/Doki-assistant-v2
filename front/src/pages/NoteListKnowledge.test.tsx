import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import type { KnowledgeSSEMessage } from '../types/api'
import KnowledgeBase from './KnowledgeBase'
import NoteList from './NoteList'

const notes = vi.hoisted(() => ({ list: vi.fn(), stats: vi.fn(), search: vi.fn() }))
const knowledge = vi.hoisted(() => ({ list: vi.fn(), ragStatus: vi.fn(), currentEmbedding: vi.fn() }))
const start = vi.hoisted(() => vi.fn())
const ragSettings = vi.hoisted(() => vi.fn())
vi.mock('../api/notes', () => ({ notesApi: notes }))
vi.mock('../features/notes', () => ({ BatchActionBar: () => null, CategoryManageDialog: () => null }))
vi.mock('../features/knowledge', () => ({
  knowledgeApi: knowledge, RagSettings: ragSettings, DocumentDetailDrawer: () => null,
}))
vi.mock('../hooks/useSSE', () => ({ useSSE: () => ({ start }) }))

function page(title: string, total = 1) {
  return { data: { notes: [{ title, id: title, content: '', created_at: '2026-01-01' }], total_count: total } }
}

function renderNotes() {
  notes.stats.mockResolvedValue({ data: { categories: [] } })
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><NoteList /></MemoryRouter>)
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.resetAllMocks()
})

describe('note browsing', () => {
  it('retains pagination on repeated category selection and appends the last page once', async () => {
    notes.list.mockResolvedValueOnce(page('All')).mockResolvedValueOnce(page('First', 21)).mockResolvedValueOnce(page('Last', 21))
    renderNotes()
    await screen.findByText('All')
    click('工作')
    await screen.findByText('First')
    click('工作')
    click('加载更多')
    await screen.findByText('Last')
    expect(screen.getAllByText('First')).toHaveLength(1)
    expect(screen.queryByText('All')).toBeNull()
    expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull()
    expect(notes.list).toHaveBeenCalledTimes(3)
    expect(notes.list).toHaveBeenLastCalledWith({ category: 'work', page: 2, page_size: 20 })
  })

  it('retries the failed page without losing already loaded notes', async () => {
    notes.list.mockResolvedValueOnce(page('First', 21)).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(page('Last', 21))
    renderNotes()
    await screen.findByText('First')
    click('加载更多')
    await screen.findByRole('alert')
    expect(screen.getByText('First')).toBeTruthy()
    click('重试')
    await screen.findByText('Last')
    expect(notes.list.mock.calls.map(([params]) => params.page)).toEqual([1, 2, 2])
    expect(screen.getAllByText('First')).toHaveLength(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores late search results and allows returning to all notes from a search', async () => {
    const slow = Promise.withResolvers<ReturnType<typeof page>>()
    notes.list.mockResolvedValue(page('All'))
    notes.search.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(page('Newest', 99))
    renderNotes()
    await screen.findByText('All')
    vi.useFakeTimers()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'older' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(350) })
    fireEvent.change(input, { target: { value: 'newer' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(350) })
    expect(notes.search.mock.calls).toEqual([['older'], ['newer']])
    await act(async () => slow.resolve(page('Outdated')))
    expect(screen.queryByText('Outdated')).toBeNull()
    expect(screen.getByText('Newest')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull()
    click('全部')
    await act(async () => { await vi.advanceTimersByTimeAsync(350) })
    expect(screen.getByText('All')).toBeTruthy()
    expect(screen.queryByText('Newest')).toBeNull()
  })
})

async function renderUpload() {
  knowledge.list.mockResolvedValue({ data: { documents: [] } })
  knowledge.currentEmbedding.mockResolvedValue({ data: null })
  knowledge.ragStatus.mockResolvedValue({ data: null })
  const { container } = render(<KnowledgeBase />)
  await screen.findByText('还没有上传文档')
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  const files = ['one.md', 'two.md'].map(name => new File([name], name, { type: 'text/markdown' }))
  return () => {
    fireEvent.change(input, { target: { files } })
    return start.mock.lastCall![2] as {
      onKnowledgeProgress: (progress: KnowledgeSSEMessage) => void
      onError: (error: string) => void
    }
  }
}

function expectUploadCounts(successes: number, processing: number, failures: number) {
  expect(screen.getByRole('status').textContent).toBe(`已完成 ${successes} · 处理中 ${processing} · 失败 ${failures}`)
  expect(screen.queryByText('上传成功')).toBeNull()
}

describe('knowledge uploads', () => {
  it('counts pending failures and permits retrying the same files after a connection error', async () => {
    const select = await renderUpload()
    const first = select()
    select()
    expect(start).toHaveBeenCalledTimes(1)
    act(() => first.onError('HTTP 413'))
    expectUploadCounts(0, 0, 2)
    const retry = select()
    expect(start).toHaveBeenCalledTimes(2)
    expectUploadCounts(0, 2, 0)
    act(() => {
      retry.onKnowledgeProgress({ event_type: 'completed', filename: 'one.md', document_id: '1' })
      retry.onKnowledgeProgress({ event_type: 'completed', filename: 'two.md', document_id: '2' })
    })
    expect(screen.getByRole('status').textContent).toBe('上传成功')
  })

  it('isolates a file validation error received before document IDs are assigned', async () => {
    const select = await renderUpload()
    const { onKnowledgeProgress } = select()
    act(() => onKnowledgeProgress({ event_type: 'error', filename: 'one.md', error_message: 'Invalid format' }))
    expectUploadCounts(0, 1, 1)
    act(() => onKnowledgeProgress({ event_type: 'completed', filename: 'two.md', document_id: '2' }))
    expectUploadCounts(1, 0, 1)
  })

  it('applies a batch-level size error to all pending files', async () => {
    const select = await renderUpload()
    const { onKnowledgeProgress } = select()
    act(() => onKnowledgeProgress({ event_type: 'error', error_message: 'Batch too large' }))
    expectUploadCounts(0, 0, 2)
  })

  it('distinguishes acceptance from indexing and counts each SQL document by its own status', async () => {
    const select = await renderUpload()
    const { onKnowledgeProgress } = select()
    const documents = [
      { filename: 'one.md', id: '1', status: 'queued' },
      { filename: 'two.md', id: '2', status: 'queued' },
    ]
    act(() => onKnowledgeProgress({ event_type: 'accepted', documents }))
    expectUploadCounts(0, 2, 0)
    knowledge.list.mockResolvedValue({ data: { documents: [
      { ...documents[1], status: 'failed', error_message: 'Index unavailable' },
      { ...documents[0], status: 'indexed', chunk_count: 2 },
    ] } })
    await act(async () => {
      ragSettings.mock.lastCall![0].onStatus({ revision: 2, status: 'failed' })
    })
    expectUploadCounts(1, 0, 1)
    expect(screen.getByText('Index unavailable')).toBeTruthy()
  })
})

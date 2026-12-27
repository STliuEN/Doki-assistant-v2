import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import '../../i18n'
import type { Workbench, WorkbenchConfig } from '../../api/workbench'
import { invalidateMusic } from '../../api/music'
import Sidebar from '../../components/layout/Sidebar'
import RealtimeTranslate from '../../pages/RealtimeTranslate'
import { ModulePage, WorkbenchHome, WorkbenchProvider } from './WorkbenchProvider'
import WorkbenchSettings from './WorkbenchSettings'
import { useWorkbench } from './context'

const api = vi.hoisted(() => ({
  get: vi.fn(), save: vi.fn(), list: vi.fn(), streamDialogue: vi.fn(), create: vi.fn(),
}))
vi.mock('../../api/workbench', () => ({ workbenchApi: api }))
vi.mock('../../api/modelConfig', () => ({ modelConfigApi: api }))
vi.mock('../../api/translate', () => ({ translateApi: api }))
vi.mock('../../api/notes', () => ({ notesApi: api }))

function fixture(changes: Partial<WorkbenchConfig> = {}): Workbench {
  const config: WorkbenchConfig = {
    home: 'chat', order: ['chat', 'translate', 'sessions', 'skills', 'tools', 'memory', 'notes', 'knowledge', 'music'],
    hidden: [], disabled: ['music'], default_model_id: null, translation_glossary: '', workspace_prompt: '',
    note_tools: true, retrieval_tool: true, mcp_tools: true, doki_rag_mcp: false, confirmation: 'confirm',
    ...changes,
  }
  return { config, modules: config.order.map(id => ({ id, route: '/' + id })), local_connector_available: false }
}

function Page({ children, owner = 'alice' }: { children: React.ReactNode; owner?: string }) {
  return <MemoryRouter><WorkbenchProvider key={owner} owner={owner}>{children}</WorkbenchProvider></MemoryRouter>
}

function CurrentPrompt() {
  const { config } = useWorkbench()
  return <p>{config.workspace_prompt}</p>
}

beforeEach(() => {
  api.list.mockResolvedValue({ data: [] })
  api.get.mockResolvedValue(fixture())
  api.save.mockImplementation(async (config: WorkbenchConfig) => fixture(config))
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.restoreAllMocks()
})

describe('workbench', () => {
  it('follows refreshed preferences but never silently replaces a dirty form or newer settings', async () => {
    render(<Page><WorkbenchSettings /></Page>)
    await screen.findByLabelText('翻译术语表')
    api.get.mockResolvedValueOnce(fixture({ translation_glossary: 'other tab', disabled: [] }))
    invalidateMusic('workbench')
    const input = await screen.findByDisplayValue('other tab')
    fireEvent.change(input, { target: { value: 'my edit' } })
    api.get.mockResolvedValueOnce(fixture({ translation_glossary: 'changed again' }))
    invalidateMusic('workbench')
    await screen.findByRole('alert')
    expect(screen.getByDisplayValue('my edit')).toBe(input)
    fireEvent.click(screen.getByRole('button', { name: '保存工作台' }))
    expect(api.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '撤销修改' }))
    expect(screen.getByDisplayValue('changed again')).toBeTruthy()
  })

  it('saves one configuration, changes the home on disable, and keeps settings accessible', async () => {
    render(<Page><Sidebar collapsed={false} onToggle={() => {}} /><WorkbenchSettings /></Page>)
    fireEvent.click(await screen.findByLabelText('AI 对话 启用'))
    fireEvent.click(screen.getByLabelText('笔记 显示'))
    fireEvent.click(screen.getByLabelText('上移 翻译'))
    fireEvent.change(screen.getByLabelText('翻译术语表'), { target: { value: 'chorus → 副歌' } })
    fireEvent.click(screen.getByRole('button', { name: '保存工作台' }))
    await screen.findByText('工作台已保存')
    expect(api.save).toHaveBeenCalledWith(expect.objectContaining({
      home: 'translate', hidden: ['notes'], disabled: ['music', 'chat'], translation_glossary: 'chorus → 副歌',
    }))
    expect(api.save.mock.calls[0][0].order[0]).toBe('translate')
    expect(screen.queryByRole('link', { name: '笔记' })).toBeNull()
    expect(screen.queryByRole('link', { name: '会话管理' })).toBeNull()
    expect(screen.getByRole('link', { name: '系统设置' })).toBeTruthy()
  })

  it('warns about indexes when disabling or restoring retrieval, but not when hiding it', async () => {
    render(<Page><WorkbenchSettings /></Page>)
    fireEvent.click(await screen.findByLabelText('知识库与内置 RAG 显示'))
    expect(screen.queryByText(/重建索引/)).toBeNull()
    const toggle = screen.getByLabelText('知识库与内置 RAG 启用')
    fireEvent.click(toggle)
    expect(screen.getByText(/重建索引/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '保存工作台' }))
    await screen.findByText('工作台已保存')
    fireEvent.click(toggle)
    expect(screen.getByText(/重建索引/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '保存工作台' }))
    await screen.findByText('工作台已保存')
    expect(screen.queryByText(/重建索引/)).toBeNull()
  })

  it('opens a hidden module by deep link and redirects a disabled module without mounting it', async () => {
    api.get.mockResolvedValue(fixture({ hidden: ['notes'], disabled: ['knowledge'] }))
    const mount = vi.fn()
    function Restricted() {
      mount()
      return <p>restricted</p>
    }
    render(<Page>
      <ModulePage id="notes"><p>hidden page</p></ModulePage>
      <Routes>
        <Route path="/" element={<ModulePage id="knowledge"><Restricted /></ModulePage>} />
        <Route path="/settings" element={<p>settings page</p>} />
      </Routes>
    </Page>)
    await screen.findByText('settings page')
    expect(screen.getByText('hidden page')).toBeTruthy()
    expect(mount).not.toHaveBeenCalled()
  })

  it('retries a failed load before navigating to the configured home', async () => {
    api.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(fixture({ home: 'translate' }))
    render(<Page><Routes>
      <Route path="/" element={<WorkbenchHome />} />
      <Route path="/translate" element={<p>translation home</p>} />
    </Routes></Page>)
    fireEvent.click(await screen.findByText('重试'))
    await screen.findByText('translation home')
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('discards the previous user’s settings while loading a new account', async () => {
    api.get.mockResolvedValueOnce(fixture({ workspace_prompt: 'A only' })).mockResolvedValueOnce(fixture({ workspace_prompt: 'B only' }))
    const view = render(<Page><CurrentPrompt /></Page>)
    await screen.findByText('A only')
    view.rerender(<Page owner="bob"><CurrentPrompt /></Page>)
    expect(screen.queryByText('A only')).toBeNull()
    await screen.findByText('B only')
  })
})

describe('translation workflow', () => {
  it('allows copying and downloading only completed output with notes and retrieval disabled', async () => {
    api.get.mockResolvedValue(fixture({ disabled: ['notes', 'knowledge'] }))
    api.streamDialogue.mockImplementation(async (_, callbacks) => { callbacks.onChunk('Hello') })
    render(<Page><RealtimeTranslate /></Page>)
    const download = await screen.findByRole('button', { name: '下载译文' }) as HTMLButtonElement
    expect(download.disabled).toBe(true)
    expect(screen.queryByText('保存笔记')).toBeNull()
    fireEvent.change(screen.getByPlaceholderText(/输入一句话/), { target: { value: '你好' } })
    fireEvent.click(screen.getByTitle('发送'))
    await waitFor(() => expect(download.disabled).toBe(false))
    expect((screen.getByText('复制') as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText('Hello')).toBeTruthy()
    const createURL = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:translation')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.useFakeTimers()
    try {
      vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: createURL, revokeObjectURL: vi.fn() }))
      fireEvent.click(download)
      expect(click.mock.instances[0]).toMatchObject({ download: 'translation.txt', href: 'blob:translation' })
      vi.advanceTimersByTime(1000)
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:translation')
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
    const blob = createURL.mock.calls[0][0]
    expect(blob.type).toBe('text/plain;charset=utf-8')
    const text = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })
    expect(text).toBe('Hello')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('lets a failed line return to the input without exporting partial output', async () => {
    api.streamDialogue.mockImplementation(async (_, callbacks) => {
      callbacks.onChunk('partial')
      throw new Error('offline')
    })
    render(<Page><RealtimeTranslate /></Page>)
    const input = await screen.findByPlaceholderText(/输入一句话/) as HTMLTextAreaElement
    fireEvent.change(input, { target: { value: 'こんにちは' } })
    fireEvent.click(screen.getByTitle('发送'))
    const retry = await screen.findByText('移回输入框')
    expect((screen.getByText('下载译文') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByText('保存笔记') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(retry)
    expect(input.value).toBe('こんにちは')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('saves document output only upon request with the original language pair', async () => {
    api.streamDialogue.mockImplementation(async (_, callbacks) => { callbacks.onChunk('こんにちは') })
    api.create.mockResolvedValue({})
    render(<Page><RealtimeTranslate /></Page>)
    fireEvent.click(await screen.findByText('整篇翻译'))
    fireEvent.change(screen.getByPlaceholderText(/整篇翻译会保持/), { target: { value: '你好' } })
    fireEvent.click(screen.getByText('开始翻译'))
    await screen.findByText('こんにちは')
    expect(api.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTitle('交换语言'))
    fireEvent.click(screen.getByText('保存笔记'))
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      title: '实时翻译 中文 / 日语', content: expect.stringContaining('こんにちは'),
    }))
  })
})

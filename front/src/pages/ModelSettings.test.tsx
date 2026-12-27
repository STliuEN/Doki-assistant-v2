import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ModelSettings from './ModelSettings'

const api = vi.hoisted(() => ({
  list: vi.fn(), systemDefault: vi.fn(), listOllamaModels: vi.fn(),
  create: vi.fn(), update: vi.fn(), delete: vi.fn(), setDefault: vi.fn(),
  test: vi.fn(), testSaved: vi.fn(), testSystemDefault: vi.fn(),
}))
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('../api/modelConfig', () => ({ modelConfigApi: api }))
vi.mock('sonner', () => ({ toast: notify }))

const cloud = {
  id: 'one', model_type: 'openai_compatible', model_name: 'Cloud A', provider: 'Service',
  base_url: 'https://provider.invalid/v1', is_default: false, is_active: true, api_key_masked: 'sk-****',
}
const local = { ...cloud, id: 'two', model_type: 'ollama', provider: 'ollama', model_name: 'Local B', base_url: 'http://local-b.invalid' }
const second = { ...local, id: 'three', model_name: 'Local C', base_url: 'http://local-c.invalid' }
const system = { ...cloud, id: 'system-default', model_type: 'default', model_name: 'System', is_default: true }

function pending<T>() {
  let resolve!: (result: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function models(base_url: string, ...names: string[]) {
  return { data: { ok: true, base_url, models: names } }
}

const delayedModels = () => pending<ReturnType<typeof models>>()
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const click = (name: string) => fireEvent.click(within(screen.getByRole('form')).getByRole('button', { name }))
const row = (name: string) => within(screen.getByRole('article', { name }))
const edit = (name: string) => fireEvent.click(row(name).getByRole('button', { name: '编辑' }))
async function mount() {
  const page = render(<ModelSettings />)
  await screen.findByRole('article', { name: 'Cloud A' })
  return page
}

beforeEach(() => {
  api.systemDefault.mockResolvedValue({ data: system })
  api.list.mockResolvedValue({ data: [cloud, local, second] })
  api.listOllamaModels.mockResolvedValue(models(local.base_url, 'Local B'))
  api.testSaved.mockResolvedValue({ data: { ok: true } })
  api.testSystemDefault.mockResolvedValue({ data: { ok: true } })
  api.create.mockResolvedValue({})
  api.update.mockResolvedValue({})
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.restoreAllMocks()
})

it('places saved models first, locks system settings, and focuses the editor for the selected connection', async () => {
  await mount()
  const form = screen.getByRole('form')
  expect(screen.getByRole('region', { name: '已配置的模型' }).compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(row('System').queryByRole('button', { name: '编辑' })).toBeNull()
  fireEvent.click(row('System').getByRole('button', { name: '测试连接' }))
  await waitFor(() => expect(api.testSystemDefault).toHaveBeenCalledOnce())
  edit('Cloud A')
  expect(document.activeElement).toBe(form)
  expect(input('API 密钥').value).toBe('')
  expect(input('服务地址').value).toBe(cloud.base_url)
  click('测试连接')
  await waitFor(() => expect(api.testSaved).toHaveBeenCalledWith('one'))
  expect(api.test).not.toHaveBeenCalled()
})

it('ignores a late Ollama result when the draft has switched back to a generic model', async () => {
  const old = delayedModels()
  api.listOllamaModels.mockReturnValueOnce(old.promise)
  await mount()
  change('模型类型', 'ollama')
  expect(api.listOllamaModels).toHaveBeenCalledWith('http://localhost:11434')
  change('模型类型', 'openai_compatible')
  expect(input('服务地址').value).toBe('')
  change('服务地址', cloud.base_url)
  change('模型名称', 'New model')
  change('API 密钥', 'fixture-key')
  await act(async () => old.resolve(models('http://stale.invalid', 'stale-model')))
  expect(input('服务地址').value).toBe(cloud.base_url)
  expect(input('模型名称').value).toBe('New model')
  expect(screen.queryByText(/stale-model/)).toBeNull()
  click('添加模型')
  await waitFor(() => expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
    model_type: 'openai_compatible', base_url: cloud.base_url, model_name: 'New model', api_key: 'fixture-key',
  })))
})

it('drops obsolete lists and errors as the address changes, even when the user returns to the first address', async () => {
  const first = delayedModels()
  const later = delayedModels()
  const obsolete = delayedModels()
  api.listOllamaModels.mockReturnValueOnce(first.promise).mockReturnValueOnce(obsolete.promise).mockReturnValueOnce(later.promise)
  await mount()
  change('模型类型', 'ollama')
  change('Ollama 地址', second.base_url)
  click('刷新模型')
  change('Ollama 地址', 'http://localhost:11434')
  click('刷新模型')
  await act(async () => obsolete.reject(new Error('stale-error')))
  expect(screen.getByText('读取中')).toBeTruthy()
  await act(async () => later.resolve(models('http://localhost:11434', 'Fresh', 'Selected')))
  change('本地模型', 'Selected')
  await act(async () => first.resolve(models('http://stale.invalid', 'Old')))
  expect(input('本地模型').value).toBe('Selected')
  expect(input('Ollama 地址').value).toBe('http://localhost:11434')
  expect(screen.queryByText(/Old|stale-error|读取失败/)).toBeNull()
  change('Ollama 地址', local.base_url)
  expect(input('本地模型').value).toBe('')
  expect(screen.queryByRole('option', { name: 'Fresh' })).toBeNull()
})

it('keeps a saved model selected while switching rows and discards pending responses after cancel', async () => {
  const first = delayedModels()
  const later = delayedModels()
  const cancelled = delayedModels()
  api.listOllamaModels.mockReturnValueOnce(first.promise).mockReturnValueOnce(later.promise).mockReturnValueOnce(cancelled.promise)
  await mount()
  edit('Local B')
  edit('Local C')
  expect(input('本地模型').value).toBe('Local C')
  await act(async () => later.resolve(models(second.base_url, 'Other')))
  await act(async () => first.resolve(models(local.base_url, 'B-only')))
  expect(input('本地模型').value).toBe('Local C')
  expect(input('Ollama 地址').value).toBe(second.base_url)
  expect(screen.queryByText('B-only')).toBeNull()
  click('刷新模型')
  click('取消')
  edit('Cloud A')
  await act(async () => cancelled.resolve(models('http://late.invalid', 'Late')))
  expect(input('服务地址').value).toBe(cloud.base_url)
  expect(input('模型名称').value).toBe(cloud.model_name)
  expect(screen.queryByLabelText('本地模型')).toBeNull()
})

it('does not silently reuse or transfer a saved credential to a different destination', async () => {
  await mount()
  edit('Cloud A')
  change('API 密钥', 'temporary')
  change('服务地址', 'https://new.invalid/v1')
  expect(input('API 密钥').value).toBe('')
  click('保存修改')
  expect(screen.getByRole('alert').textContent).toContain('重新填写 API 密钥')
  expect(api.update).not.toHaveBeenCalled()
  change('API 密钥', 'replacement')
  click('保存修改')
  await waitFor(() => expect(api.update).toHaveBeenCalledWith('one', expect.objectContaining({
    base_url: 'https://new.invalid/v1', api_key: 'replacement',
  })))
})

it('does not show stale connection test results after editing another row or leaving the page', async () => {
  const first = pending<{ data: { ok: boolean } }>()
  const secondTest = pending<{ data: { ok: boolean } }>()
  api.testSaved.mockReturnValueOnce(first.promise).mockReturnValueOnce(secondTest.promise)
  const page = await mount()
  edit('Cloud A')
  click('测试连接')
  edit('Local B')
  await act(async () => first.resolve({ data: { ok: true } }))
  expect(notify.success).not.toHaveBeenCalled()
  fireEvent.click(row('Local C').getByRole('button', { name: '测试连接' }))
  page.unmount()
  await act(async () => secondTest.reject(new Error('private')))
  expect(notify.error).not.toHaveBeenCalled()
})

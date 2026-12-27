import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ToolManager from './ToolManager'

const api = vi.hoisted(() => ({
  toolCatalog: vi.fn(), updateTool: vi.fn(), createTool: vi.fn(),
  mcpPermissions: vi.fn(), mcpServers: vi.fn(),
}))
vi.mock('../api/chat', () => ({ chatApi: api }))

beforeEach(() => {
  api.mcpPermissions.mockResolvedValue({ data: {} })
  api.mcpServers.mockResolvedValue({ data: { servers: [] } })
  api.toolCatalog.mockResolvedValue({ data: { tools: ['First', 'Second'].map(label => ({
    id: label.toLowerCase(), source: 'local', label, instructions: '', description: '', category: 'general',
    order: 1, max_output_chars: 200, risk_level: 'low', timeout_seconds: 10,
  })) } })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it('does not offer a writable form for an unavailable catalog and retries only the read', async () => {
  api.toolCatalog.mockRejectedValueOnce(new Error())
  render(<ToolManager />)
  await screen.findByRole('alert')
  expect(screen.queryByText('保存')).toBeNull()
  fireEvent.click(screen.getByText('重新加载'))
  await screen.findByDisplayValue('First')
  expect(api.createTool).not.toHaveBeenCalled()
  expect(api.updateTool).not.toHaveBeenCalled()
})

it('keeps an edited tool on a cancelled switch and prevents changes during a save', async () => {
  const pending = Promise.withResolvers<void>()
  api.updateTool.mockReturnValue(pending.promise)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
  render(<ToolManager />)
  const input = await screen.findByDisplayValue('First')
  fireEvent.change(input, { target: { value: 'Draft' } })
  fireEvent.click(screen.getByText('Second'))
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(screen.getByDisplayValue('Draft')).toBeTruthy()
  fireEvent.click(screen.getByText('保存'))
  expect(input.matches(':disabled')).toBe(true)
  expect(screen.getByText('Second').closest('button')?.disabled).toBe(true)
  expect(api.updateTool).toHaveBeenCalledExactlyOnceWith('first', expect.objectContaining({ label: 'Draft' }))
  await act(async () => pending.resolve())
  await screen.findByDisplayValue('First')
})

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../../i18n'
import type { ArrangementPreview } from '../../api/arrangement'
import Arrangement from './Arrangement'

vi.mock('../../stores/useUserStore', () => ({ getAccessToken: () => 'stub' }))

const detail = {
  scope: 'isolated_arrangement', cubase_applied: false, project_revision: 11, iteration_revision: 5, tracks: 2,
  changed_notes: 0, added_notes: 2, total_notes: 12,
  draft: { track: 2, start_bar: 1, end_bar: 4, operation: 'echo', amount: 480 },
} as const
const run = 'd'.repeat(16)
const receipt = { ...detail, run_id: run, audited: true }
const stub = vi.fn()
const close = vi.fn()
let preview: ArrangementPreview

beforeEach(() => {
  preview = { ...detail, preview_id: 'a'.repeat(64), expires_at: new Date(Date.now() + 60000).toISOString() }
  vi.stubGlobal('fetch', stub)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

function submit() {
  fireEvent.click(screen.getByRole('checkbox'))
  expect(stub).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '确认生成隔离文件' }))
}

it('requires a separate explicit decision and sends only the single-use preview reference', async () => {
  stub.mockResolvedValue({ ok: true, json: async () => ({ data: receipt }) })
  render(<Arrangement preview={preview} onClose={close} />)
  expect(screen.getByText(/回声延迟 480 ticks/)).toBeTruthy()
  expect(screen.getByText(/小节 1–4/)).toBeTruthy()
  expect(screen.getByText(/新增 2/)).toBeTruthy()
  const button = screen.getByRole('button', { name: '确认生成隔离文件' })
  expect(button.hasAttribute('disabled')).toBe(true)
  fireEvent.click(button)
  submit()
  expect(stub).toHaveBeenCalledTimes(1)
  const [path, options] = stub.mock.calls[0]
  expect(path).toBe('/api/music/arrangement/execute')
  expect(options).toMatchObject({ method: 'POST', redirect: 'error', cache: 'no-store' })
  expect(JSON.parse(options.body)).toEqual({ preview_id: preview.preview_id, confirm: 'create_isolated_arrangement' })
  expect((await screen.findByText(new RegExp(run))).textContent).toContain('生产工程未应用')
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.getByText(/delivery.mid/)).toBeTruthy()
  const copy = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText: copy } })
  fireEvent.click(screen.getByRole('button', { name: '复制运行编号' }))
  await screen.findByText('已复制')
  expect(copy).toHaveBeenCalledExactlyOnceWith(run)
  expect(stub).toHaveBeenCalledTimes(1)
})

it('clears the decision for a new preview and makes no request on dismissal or expiry', async () => {
  const view = render(<Arrangement preview={preview} onClose={close} />)
  fireEvent.click(screen.getByRole('checkbox'))
  view.rerender(<Arrangement preview={{ ...preview, preview_id: 'b'.repeat(64) }} onClose={close} />)
  expect(screen.getByRole('button', { name: '确认生成隔离文件' }).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: '放弃预览' }))
  expect(close).toHaveBeenCalledTimes(1)
  view.rerender(<Arrangement preview={{ ...preview, expires_at: new Date(0).toISOString() }} onClose={close} />)
  await screen.findByText(/预览已过期/)
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(stub).not.toHaveBeenCalled()
})

it.each([
  { ok: false, status: 401 },
  { ok: true, json: async () => ({ data: { ...receipt, audited: false } }) },
  { ok: true, json: async () => ({ data: { ...receipt, total_notes: 13 } }) },
  { ok: true, json: async () => ({ data: { ...receipt, cubase_applied: true } }) },
])('shows no success or retry controls after an unverified outcome', async response => {
  stub.mockResolvedValue(response)
  render(<Arrangement preview={preview} onClose={close} />)
  submit()
  await screen.findByText(/未取得有效回执/)
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(stub).toHaveBeenCalledTimes(1)
})

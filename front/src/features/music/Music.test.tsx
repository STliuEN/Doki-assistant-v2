import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../../i18n'
import Music from '../../pages/Music'
import { WorkbenchProvider } from '../workbench/WorkbenchProvider'
import MusicAccessPanel from './MusicAccessPanel'

const api = vi.hoisted(() => ({
  get: vi.fn(), access: vi.fn(), project: vi.fn(), verifyExport: vi.fn(), resources: vi.fn(), grant: vi.fn(), revoke: vi.fn(),
}))
vi.mock('../../api/workbench', () => ({ workbenchApi: api }))
vi.mock('../../api/music', async importOriginal => ({
  ...await importOriginal<typeof import('../../api/music')>(), musicApi: api,
}))

const pending = {
  project: { available: true, granted: false, alias: 'Demo', confirmation_token: 'one' },
  resources: { available: true, granted: false, confirmation_token: 'two' },
}
const granted = { ...pending, project: { available: true, granted: true, alias: 'Demo' } }
const project = {
  alias: 'Demo', revision: 11, workflow: 'original', track_count: 8, asset_count: 1,
  part_adoptions: [
    { part_name: 'Bass', status: 'confirmed', pending_count: 1, version: 'v3' },
    { part_name: 'Guitar', status: 'needs_review', pending_count: 0, version: 'v4' },
  ],
  latest_iteration: {
    revision: 5, start_bar: 1, end_bar: 5, notes: 30, tracks: 2, trimmed_notes: 0, vocal_render: 'skipped',
    true_peak_db: -1.39977, lufs_integrated: -16.98105, clipped_samples: 0, vocal_mixed: false, cubase_validated: true, cubase_applied: false,
  },
  grid_summary: {
    total_bars: 16, pickup_beats: 0.5, tempo_events: [{ bar: 4, beat: 1.25, bpm: 90 }],
    time_signatures: [{ bar: 1, numerator: 3, denominator: 4 }], sections: [{ name: 'Intro', bar: 1, beat: 1 }],
  },
}

function Page({ owner = 'A', settings = false }) {
  return <MemoryRouter><WorkbenchProvider key={owner} owner={owner}>
    {settings ? <MusicAccessPanel settings /> : <Music />}
  </WorkbenchProvider></MemoryRouter>
}

const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))

beforeEach(() => {
  api.get.mockResolvedValue({ config: { disabled: [] } })
  api.access.mockResolvedValue(pending)
  api.grant.mockResolvedValue(granted)
  api.revoke.mockResolvedValue(pending)
  api.project.mockResolvedValue(project)
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('requires separate consent and a manual read, filters locally, clears on revoke', async () => {
  render(<Page />)
  await click('授权读取 · 工程进度')
  expect(api.grant).toHaveBeenCalledWith('project', 'one')
  expect(api.project).not.toHaveBeenCalled()
  await click('读取 · 工程进度')
  expect(await screen.findByText('工程版本 · rev 11')).toBeTruthy()
  expect(screen.getByText('最近制作 · rev 5')).toBeTruthy()
  expect(screen.getByText('已校验 · 未应用')).toBeTruthy()
  expect(screen.getByText('-16.98')).toBeTruthy()
  expect(screen.getByText('-1.40 dB')).toBeTruthy()
  expect(screen.getByText('已确认 · 待办 1')).toBeTruthy()
  expect(screen.getByText(/拍 1.25/)).toBeTruthy()
  expect(screen.getByText('3/4')).toBeTruthy()
  await click('待复核 1')
  expect(screen.queryByText(/Bass/)).toBeNull()
  expect(screen.getByText(/Guitar/)).toBeTruthy()
  expect(screen.queryByText('隔离副本验证')).toBeNull()
  expect(api.project).toHaveBeenCalledTimes(1)
  expect(api.resources).not.toHaveBeenCalled()
  await click('撤销授权 · 工程进度')
  expect(api.revoke).toHaveBeenCalledWith('project')
  expect(screen.queryByText(/rev 11/)).toBeNull()
})

it('drops an in-flight preview after revoke and after an owner change', async () => {
  api.access.mockResolvedValue(granted)
  let finish!: (data: typeof project) => void
  api.project.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const mounted = render(<Page />)
  await click('读取 · 工程进度')
  await click('撤销授权 · 工程进度')
  expect(api.project.mock.calls[0][0].aborted).toBe(true)
  await act(async () => finish(project))
  expect(screen.queryByText(/rev 11/)).toBeNull()
  api.access.mockResolvedValue({ ...pending, project: { granted: false, available: false } })
  mounted.rerender(<Page owner="B" />)
  await screen.findByText(/本机未连接/)
  expect(screen.queryByText('Demo')).toBeNull()
})

it('shows empty parts, removes failed previews and never renders private errors', async () => {
  api.access.mockResolvedValue(granted)
  api.project.mockResolvedValueOnce({ ...project, part_adoptions: [], latest_iteration: null })
    .mockRejectedValueOnce(new Error('secret'))
  render(<Page />)
  await click('读取 · 工程进度')
  await screen.findByText('尚未登记声部')
  expect(screen.getByText('暂无制作记录')).toBeTruthy()
  await click('刷新 · 工程进度')
  await screen.findByRole('alert')
  expect(screen.queryByText(/secret|rev 11/)).toBeNull()
})

it('reads resources independently and distinguishes unavailable from zero', async () => {
  api.grant.mockResolvedValue({ ...pending, resources: { granted: true, available: true } })
  api.resources.mockResolvedValue({
    cpu_percent: 0, logical_processors: 8, available_mib: 10, total_mib: 20,
    gpu: null, cubase: [{ protected: null }], effective: { jobs: 0, threads_per_job: 4, realtime: false },
  })
  render(<Page />)
  await click('授权读取 · 本机资源')
  expect(api.grant).toHaveBeenCalledWith('resources', 'two')
  await click('读取 · 本机资源')
  await screen.findByText('0%')
  expect(screen.getByText('未获取显卡数据')).toBeTruthy()
  expect(screen.getByText('未知')).toBeTruthy()
  expect(api.project).not.toHaveBeenCalled()
})

const verified = {
  ok: true, project_revision: 11, iteration_revision: 5, tracks: 2, exact_tracks: 2, nominal_notes: 30,
  actual_notes: 30, export_ppq: 960, scope: 'isolated_midi', cubase_applied: false,
}

it('verifies only on click and distinguishes mismatches, stale revisions and production state', async () => {
  api.access.mockResolvedValue(granted)
  api.project.mockResolvedValue({ ...project, isolated_export_available: true })
  api.verifyExport.mockResolvedValueOnce(verified)
    .mockResolvedValueOnce({ ...verified, ok: false, exact_tracks: 1 })
    .mockResolvedValueOnce({ ...verified, iteration_revision: 6 })
  render(<Page />)
  await click('读取 · 工程进度')
  await screen.findByText('仅隔离副本 · 生产工程未应用')
  expect(api.verifyExport).not.toHaveBeenCalled()
  await click('隔离副本验证')
  await screen.findByText('隔离副本 MIDI 一致')
  expect(screen.getByText('完全一致的轨道 2 / 2')).toBeTruthy()
  expect(screen.getByText('960 PPQ')).toBeTruthy()
  expect(api.verifyExport).toHaveBeenCalledWith(expect.any(AbortSignal))
  await click('隔离副本验证')
  await screen.findByText('隔离副本 MIDI 有差异')
  expect(screen.queryByText('隔离副本 MIDI 一致')).toBeNull()
  await click('隔离副本验证')
  await screen.findByRole('alert')
  expect(screen.queryByText('960 PPQ')).toBeNull()
  expect(screen.getByText('仅隔离副本 · 生产工程未应用')).toBeTruthy()
})

it('discards an in-flight isolated result after project revocation', async () => {
  api.access.mockResolvedValue(granted)
  api.project.mockResolvedValue({ ...project, isolated_export_available: true })
  let finish!: (value: typeof verified) => void
  api.verifyExport.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  render(<Page />)
  await click('读取 · 工程进度')
  await click('隔离副本验证')
  await click('撤销授权 · 工程进度')
  expect(api.verifyExport.mock.calls[0][0].aborted).toBe(true)
  await act(async () => finish(verified))
  expect(screen.queryByText('隔离副本 MIDI 一致')).toBeNull()
  expect(screen.queryByText('仅隔离副本 · 生产工程未应用')).toBeNull()
})

it('keeps settings free of snapshots and does not connect while disabled', async () => {
  api.get.mockResolvedValueOnce({ config: { disabled: ['music'] } })
  const mounted = render(<Page settings />)
  await screen.findByText(/两项授权均已清除/)
  expect(api.access).not.toHaveBeenCalled()
  mounted.unmount()
  api.access.mockResolvedValue(granted)
  render(<Page settings />)
  await click('撤销授权 · 工程进度')
  await waitFor(() => expect(api.revoke).toHaveBeenCalledTimes(1))
  expect(api.project).not.toHaveBeenCalled()
})

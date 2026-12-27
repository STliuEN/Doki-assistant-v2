import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  skillCatalog: vi.fn(),
  skills: vi.fn(),
  skillDetail: vi.fn(),
  skillVersions: vi.fn(),
  createSkillDraft: vi.fn(),
  updateSkillDraft: vi.fn(),
  publishSkill: vi.fn(),
  updateSkillSettings: vi.fn(),
  importSkill: vi.fn(),
  skillImportDetail: vi.fn(),
  approveSkillImport: vi.fn(),
  deleteSkill: vi.fn(),
  rollbackSkill: vi.fn(),
  exportSkill: vi.fn(),
}))

vi.mock('../api/chat', () => ({ chatApi: api }))
const authorization = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../api/client', () => ({ default: authorization }))

import SkillManager from './SkillManager'

const detail = {
  id: 'skill-1',
  name: 'research-helper',
  label: '资料助手',
  description: '处理资料',
  tools: [],
  default: false,
  enabled: false,
  visibility: 'public',
  order: 100,
  instructions: '# Existing instructions',
  frontmatter: {},
  resources: [{
    path: 'references/guide.md',
    kind: 'reference',
    size: 8,
    sha256: 'old-digest',
    executable: false,
  }],
  always_on: false,
  routable: true,
  routing_examples: { positive: [], negative: [] },
  revision: 1,
  version: 1,
  allowed_actions: ['update_draft', 'publish', 'update_settings'],
}

const catalog = {
  skills: [{
    id: detail.id,
    label: detail.label,
    description: detail.description,
    tool_ids: [],
    is_default: false,
    enabled: false,
    allowed_actions: detail.allowed_actions,
  }],
  tools: [],
  default_skill_ids: [],
  default_tool_ids: [],
  allowed_actions: ['create_draft', 'import_package'],
}

const responseDetail = (overrides: Record<string, unknown> = {}) => ({
  data: { ...detail, ...overrides },
})

const resourceFile = (name: string, bytes: number[]) => {
  const file = new File([Uint8Array.from(bytes)], name, { type: 'application/octet-stream' })
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => Uint8Array.from(bytes).buffer,
  })
  return file
}

const renderManager = async () => {
  render(<SkillManager />)
  await screen.findByText('references/guide.md')
}

const saveAndWaitForDraft = async () => {
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(api.updateSkillDraft).toHaveBeenCalledTimes(1))
}

describe('SkillManager resource editing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.skillCatalog.mockResolvedValue({ data: catalog })
    api.skills.mockResolvedValue({ data: catalog })
    api.skillDetail.mockResolvedValue(responseDetail())
    api.skillVersions.mockResolvedValue({ data: { versions: [] } })
    api.createSkillDraft.mockResolvedValue(responseDetail({ id: 'created-skill', revision: 2 }))
    api.updateSkillDraft.mockResolvedValue(responseDetail({ revision: 2 }))
    api.publishSkill.mockResolvedValue(responseDetail({ revision: 3 }))
    api.updateSkillSettings.mockResolvedValue(responseDetail({ revision: 2 }))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('does not send resource_changes when existing resources are untouched', async () => {
    await renderManager()
    fireEvent.change(screen.getByDisplayValue('# Existing instructions'), {
      target: { value: '# Updated instructions' },
    })

    await saveAndWaitForDraft()

    expect(api.updateSkillDraft.mock.calls[0][1]).not.toHaveProperty('resource_changes')
  })

  it('sends only the replacement resource in resource_changes.upsert', async () => {
    await renderManager()
    fireEvent.click(screen.getByTitle('替换 references/guide.md'))
    fireEvent.change(screen.getByLabelText('选择 Skill 资源文件'), {
      target: { files: [resourceFile('guide.md', [0, 255, 1])] },
    })
    await screen.findByText('待替换')

    await saveAndWaitForDraft()

    expect(api.updateSkillDraft.mock.calls[0][1]).toMatchObject({
      resource_changes: {
        upsert: [{ path: 'references/guide.md', content_base64: 'AP8B' }],
        delete: [],
      },
    })
    expect(api.updateSkillDraft.mock.calls[0][1]).not.toHaveProperty('resources')
  })

  it('sends an existing resource deletion without resending other resources', async () => {
    await renderManager()
    fireEvent.click(screen.getByTitle('删除 references/guide.md'))
    await screen.findByText('references/guide.md · 待删除')

    await saveAndWaitForDraft()

    expect(api.updateSkillDraft.mock.calls[0][1]).toMatchObject({
      resource_changes: {
        upsert: [],
        delete: ['references/guide.md'],
      },
    })
    expect(api.updateSkillDraft.mock.calls[0][1]).not.toHaveProperty('resources')
  })

  it('sends the complete resource list when creating a Skill', async () => {
    await renderManager()
    fireEvent.click(screen.getByTitle('新增 Skill'))
    fireEvent.change(screen.getByLabelText('资源路径'), {
      target: { value: 'assets/icon.bin' },
    })
    fireEvent.click(screen.getByRole('button', { name: '上传' }))
    fireEvent.change(screen.getByLabelText('选择 Skill 资源文件'), {
      target: { files: [resourceFile('icon.bin', [1, 2, 3])] },
    })
    await screen.findByText('待新增')

    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await waitFor(() => expect(api.createSkillDraft).toHaveBeenCalledTimes(1))

    expect(api.createSkillDraft.mock.calls[0][0]).toMatchObject({
      resources: [{ path: 'assets/icon.bin', content_base64: 'AQID' }],
    })
    expect(api.createSkillDraft.mock.calls[0][0]).not.toHaveProperty('resource_changes')
  })

  it('allows a format-compatible executable package to install disabled', async () => {
    api.importSkill.mockResolvedValue({
      data: {
        id: 'import-c',
        status: 'awaiting_approval',
        digest: 'c'.repeat(64),
        name: 'scripted-skill',
        compatibility: {
          level: 'C',
          format_compatible: true,
          runtime_ready: false,
          reasons: ['Executable packages require the isolated runner.'],
        },
      },
    })
    api.approveSkillImport.mockResolvedValue(responseDetail({ id: 'scripted-skill' }))
    await renderManager()

    const importInput = document.querySelector<HTMLInputElement>('input[accept=".zip,application/zip"]')
    expect(importInput).not.toBeNull()
    fireEvent.change(importInput!, {
      target: { files: [new File(['zip'], 'scripted-skill.zip', { type: 'application/zip' })] },
    })

    const approveButton = await screen.findByRole('button', { name: '批准并安装' })
    expect((approveButton as HTMLButtonElement).disabled).toBe(false)
    expect(await screen.findByText('可安装和管理，但在隔离运行时就绪前会保持禁用。')).toBeTruthy()
    fireEvent.click(approveButton)

    await waitFor(() => expect(api.approveSkillImport).toHaveBeenCalledTimes(1))
    expect(api.approveSkillImport.mock.calls[0][1]).toMatchObject({
      expected_digest: 'c'.repeat(64),
      expected_revision: 0,
      enabled: false,
      default: false,
    })
  })

  it('archives with the revision currently shown in the editor', async () => {
    api.skillDetail.mockResolvedValue(responseDetail({
      allowed_actions: [...detail.allowed_actions, 'archive'],
    }))
    api.deleteSkill.mockResolvedValue({ code: 200, message: 'ok' })
    await renderManager()

    fireEvent.click(screen.getByRole('button', { name: '归档' }))

    await waitFor(() => expect(api.deleteSkill).toHaveBeenCalledWith('skill-1', 1))
  })
})

function deferred<T>() {
  let resolve!: (result: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure })
  return { promise, resolve, reject }
}

const second = {
  id: 'skill-2', label: '校对助手', instructions: '# Proofread', revision: 9,
  allowed_actions: [...detail.allowed_actions, 'rollback', 'archive', 'export'],
}
const chooseSecond = () => screen.getByRole('button', { name: /校对助手/ })
const chooseFirst = () => screen.getByRole('button', { name: /资料助手/ })
const clickVersions = () => fireEvent.click(screen.getByRole('button', { name: '版本' }))

describe('SkillManager selection and pending operations', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    api.skillCatalog.mockResolvedValue({
      data: { ...catalog, skills: [...catalog.skills, { ...catalog.skills[0], ...second }] },
    })
    api.skillDetail.mockImplementation(async id => responseDetail(id === second.id ? second : {}))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('keeps the latest selection when an older response arrives after switching back to the same ID', async () => {
    const first = deferred<ReturnType<typeof responseDetail>>()
    api.skillDetail.mockReturnValueOnce(first.promise)
    render(<SkillManager />)
    await waitFor(() => expect(api.skillDetail).toHaveBeenCalledWith(detail.id))
    fireEvent.click(chooseSecond())
    await screen.findByDisplayValue(second.instructions)
    fireEvent.click(chooseFirst())
    await screen.findByDisplayValue(detail.instructions)
    await act(async () => first.resolve(responseDetail({ instructions: 'outdated' })))
    expect(screen.queryByDisplayValue('outdated')).toBeNull()
    expect(screen.getByDisplayValue(detail.instructions)).toBeTruthy()
  })

  it('ignores stale failures and finalizers while a newer detail request is pending', async () => {
    const older = deferred<never>()
    const current = deferred<ReturnType<typeof responseDetail>>()
    api.skillDetail.mockReturnValueOnce(older.promise).mockReturnValueOnce(current.promise)
    render(<SkillManager />)
    await waitFor(() => expect(api.skillDetail).toHaveBeenCalledWith(detail.id))
    fireEvent.click(chooseSecond())
    await act(async () => older.reject(new Error('obsolete failure')))
    expect(screen.queryByText('obsolete failure')).toBeNull()
    expect(screen.getByText('正在加载 Skill...')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
    await act(async () => current.resolve(responseDetail(second)))
    expect(screen.getByDisplayValue(second.instructions)).toBeTruthy()
  })

  it('keeps a new draft independent of pending detail requests', async () => {
    const older = deferred<ReturnType<typeof responseDetail>>()
    api.skillDetail.mockReturnValueOnce(older.promise)
    render(<SkillManager />)
    await waitFor(() => expect(api.skillDetail).toHaveBeenCalledWith(detail.id))
    fireEvent.click(screen.getByTitle('新增 Skill'))
    fireEvent.change(screen.getByDisplayValue('新 Skill'), { target: { value: '手写草稿' } })
    await act(async () => older.resolve(responseDetail()))
    expect(screen.getByDisplayValue('手写草稿')).toBeTruthy()
    expect(screen.queryByText('references/guide.md')).toBeNull()
  })

  it('hides all old controls on failure or inconsistent identity and retries the selected ID', async () => {
    await renderManager()
    api.skillDetail.mockRejectedValueOnce(new Error('详情读取中断')).mockResolvedValueOnce(responseDetail())
    fireEvent.click(chooseSecond())
    await screen.findByText('详情读取中断')
    expect(screen.queryByDisplayValue(detail.instructions)).toBeNull()
    expect(screen.queryByRole('button', { name: /保存|归档|导出|版本/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '重试加载' }))
    await screen.findByText(/详情与选择不一致/)
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(chooseSecond())
    await screen.findByDisplayValue(second.instructions)
    expect(api.skillDetail).toHaveBeenLastCalledWith(second.id)
  })

  it('clears old versions immediately and never rolls back a version from a previous selection', async () => {
    const old = deferred<{ data: { versions: { id: string, version: number }[] } }>()
    api.skillVersions.mockResolvedValueOnce({ data: { versions: [{ id: 'old', version: 15 }] } })
      .mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: { versions: [{ id: 'right', version: 23 }] } })
    await renderManager()
    clickVersions()
    await screen.findByText('版本 15')
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    expect(screen.queryByText('版本 15')).toBeNull()
    fireEvent.click(chooseSecond())
    await screen.findByDisplayValue(second.instructions)
    clickVersions()
    await screen.findByText('版本 23')
    await act(async () => old.resolve({ data: { versions: [{ id: 'wrong', version: 17 }] } }))
    expect(screen.queryByText('版本 17')).toBeNull()
    expect(api.skillVersions).toHaveBeenCalledTimes(3)
    api.rollbackSkill.mockRejectedValueOnce(new Error('本次回滚未生效'))
    fireEvent.click(screen.getByRole('button', { name: '回滚' }))
    await screen.findByText('本次回滚未生效')
    expect(api.rollbackSkill).toHaveBeenCalledWith(second.id, 'right', second.revision)
  })

  it('does not let the user switch, edit or publish an unrelated draft during save', async () => {
    const saving = deferred<ReturnType<typeof responseDetail>>()
    api.updateSkillDraft.mockReturnValueOnce(saving.promise)
    await renderManager()
    fireEvent.change(screen.getByDisplayValue(detail.instructions), { target: { value: 'new text' } })
    await saveAndWaitForDraft()
    expect(chooseSecond().matches(':disabled')).toBe(true)
    expect(screen.getByDisplayValue('new text').matches(':disabled')).toBe(true)
    fireEvent.click(chooseSecond())
    expect(api.skillDetail).toHaveBeenCalledTimes(1)
    await act(async () => saving.resolve(responseDetail(second)))
    expect(api.publishSkill).not.toHaveBeenCalled()
    expect(screen.getByText(/已停止发布/)).toBeTruthy()
    expect(chooseSecond().matches(':disabled')).toBe(false)
  })

  it('retries just the read when publication succeeded but the refresh failed', async () => {
    await renderManager()
    api.updateSkillDraft.mockResolvedValueOnce(responseDetail({ revision: 2 }))
    api.publishSkill.mockResolvedValueOnce(responseDetail({ revision: 3 }))
    api.skillDetail.mockRejectedValueOnce(new Error('read failed'))
      .mockResolvedValueOnce(responseDetail({ revision: 3, instructions: 'published text' }))
    fireEvent.change(screen.getByDisplayValue(detail.instructions), { target: { value: 'published text' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    await screen.findByText(/新版本已发布.*刷新详情失败/)
    expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '重试加载' }))
    await screen.findByDisplayValue('published text')
    expect(api.updateSkillDraft).toHaveBeenCalledTimes(1)
    expect(api.publishSkill).toHaveBeenCalledTimes(1)
  })

  it('locks the selected editor until reading a resource finishes and honors discard cancellation', async () => {
    const read = deferred<ArrayBuffer>()
    await renderManager()
    const file = new File(['abc'], 'pending.bin')
    Object.defineProperty(file, 'arrayBuffer', { value: () => read.promise })
    fireEvent.change(screen.getByLabelText('选择 Skill 资源文件'), { target: { files: [file] } })
    expect(chooseSecond().matches(':disabled')).toBe(true)
    await act(async () => read.resolve(new Uint8Array([1, 2]).buffer))
    await screen.findByText('待新增')
    vi.mocked(window.confirm).mockReturnValueOnce(false)
    fireEvent.click(chooseSecond())
    expect(screen.getByText('pending.bin')).toBeTruthy()
    fireEvent.click(chooseSecond())
    await screen.findByDisplayValue(second.instructions)
    expect(screen.queryByText('pending.bin')).toBeNull()
  })

  it('ignores the completion of an authorization change for a previously selected item', async () => {
    const approval = deferred<void>()
    authorization.get.mockResolvedValue({ data: { data: { revision: 1, can_request: true } } })
    authorization.post.mockReturnValueOnce(approval.promise)
    await renderManager()
    fireEvent.click(screen.getByRole('button', { name: '管理设置' }))
    const submit = await screen.findByRole('button', { name: '提交授权申请' })
    fireEvent.change(screen.getByLabelText('授权理由'), { target: { value: 'test only' } })
    fireEvent.click(submit)
    expect(authorization.post).toHaveBeenCalledTimes(1)
    fireEvent.click(chooseSecond())
    await screen.findByDisplayValue(second.instructions)
    await act(async () => approval.resolve())
    expect(api.skillCatalog).toHaveBeenCalledTimes(1)
    expect(api.skillDetail).toHaveBeenCalledTimes(2)
    expect(screen.getByDisplayValue(second.instructions)).toBeTruthy()
  })
})

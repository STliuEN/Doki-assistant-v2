import { useEffect, useRef, useState } from 'react'
import { Check, Cloud, Cpu, Pencil, Plus, RefreshCw, Save, Server, Trash2, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { modelConfigApi } from '../api/modelConfig'
import type { ModelConfig, ModelConfigPayload, ModelType } from '../types/api'
import './model-settings.css'

type EditableType = Exclude<ModelType, 'default'>
const ollamaUrl = 'http://localhost:11434'
const empty: ModelConfigPayload = {
  model_type: 'openai_compatible', provider: '', model_name: '', base_url: '', api_key: '', is_default: false, is_active: true,
}

function draft(config: ModelConfig): ModelConfigPayload {
  const { model_type, provider, model_name, base_url, is_default, is_active } = config
  return { model_type, provider, model_name, base_url: base_url || (model_type === 'ollama' ? ollamaUrl : ''), is_default, is_active, api_key: '' }
}

function normalize(form: ModelConfigPayload): ModelConfigPayload {
  const local = form.model_type === 'ollama'
  return {
    ...form,
    provider: local ? 'ollama' : form.provider.trim(),
    model_name: form.model_name.trim(),
    base_url: form.base_url.trim() || (local ? ollamaUrl : ''),
    api_key: local ? '' : form.api_key?.trim() || '',
  }
}

function endpointLabel(value: string) {
  if (!value) return '由系统提供'
  try {
    const url = new URL(value)
    return url.origin + (url.pathname === '/' ? '' : url.pathname)
  } catch {
    return '请检查服务地址'
  }
}

type Discovery = { loading: boolean, models: string[], message: string }
const idle: Discovery = { loading: false, models: [], message: '' }

export default function ModelSettings() {
  const [configs, setConfigs] = useState<ModelConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState<ModelConfig | null>(null)
  const [form, setForm] = useState(empty)
  const [error, setError] = useState('')
  const [discovery, setDiscovery] = useState(idle)
  const [testing, setTesting] = useState<string | null>(null)
  const listRequest = useRef(0)
  const modelRequest = useRef(0)
  const testRequest = useRef(0)
  const editor = useRef<HTMLFormElement>(null)
  const local = form.model_type === 'ollama'
  const busy = saving || loading

  async function load() {
    const request = ++listRequest.current
    setLoading(true)
    setFailed(false)
    try {
      const [system, list] = await Promise.all([modelConfigApi.systemDefault(), modelConfigApi.list()])
      if (request !== listRequest.current) return
      setConfigs(system.data ? [system.data, ...list.data] : list.data)
    } catch {
      if (request === listRequest.current) setFailed(true)
    } finally {
      if (request === listRequest.current) setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    return () => {
      listRequest.current += 1
      modelRequest.current += 1
      testRequest.current += 1
    }
  }, [])

  function invalidateTest() {
    testRequest.current++
    setTesting(null)
    setError('')
  }

  function resetDiscovery() {
    modelRequest.current++
    setDiscovery(idle)
    invalidateTest()
  }

  function change(values: Partial<ModelConfigPayload>) {
    invalidateTest()
    setForm(previous => ({ ...previous, ...values }))
  }

  async function discover(address: string) {
    const request = ++modelRequest.current
    const url = address.trim() || ollamaUrl
    invalidateTest()
    setDiscovery({ ...idle, loading: true })
    try {
      const { data } = await modelConfigApi.listOllamaModels(url)
      if (request !== modelRequest.current) return
      if (!data?.ok) throw new Error('Ollama unavailable')
      const models = [...new Set(data.models)]
      setDiscovery({ loading: false, models, message: models.length ? '已读取 ' + models.length + ' 个模型' : '已连接，未找到可用于对话的模型。' })
      setForm(previous => ({
        ...previous, base_url: data.base_url || url, model_name: previous.model_name || models[0] || '',
      }))
    } catch {
      if (request === modelRequest.current) setDiscovery({ ...idle, message: '读取失败，请检查 Ollama 地址和服务状态后刷新。' })
    }
  }

  function chooseType(type: EditableType) {
    if (type === form.model_type) return
    resetDiscovery()
    const fields = editing?.model_type === type ? draft(editing)
      : type === 'ollama' ? { ...empty, model_type: type, provider: 'ollama', base_url: ollamaUrl } : empty
    setForm({ ...fields, is_default: form.is_default, is_active: form.is_active })
    if (type === 'ollama') void discover(fields.base_url)
  }

  function focusEditor() {
    editor.current?.scrollIntoView?.({ block: 'start' })
    editor.current?.focus({ preventScroll: true })
  }

  function startEditing(config: ModelConfig | null) {
    resetDiscovery()
    setEditing(config)
    setForm(config ? draft(config) : empty)
    if (config?.model_type === 'ollama') void discover(config.base_url)
    if (config) focusEditor()
  }

  // A blank key on update retains the old credential. Never reuse that credential at a different destination.
  const canReuseKey = editing?.model_type === 'openai_compatible' && editing.base_url.trim() === form.base_url.trim()
  function validated() {
    const payload = normalize(form)
    if (!payload.base_url) setError('请填写服务地址。')
    else if (!payload.model_name) setError(local ? '请刷新并选择一个本地模型。' : '请填写模型名称。')
    else if (!local && !payload.api_key && !canReuseKey) setError(editing ? '连接地址或类型已更改，请重新填写 API 密钥。' : '请填写 API 密钥。')
    else return payload
  }

  async function save() {
    if (busy || discovery.loading) return
    const payload = validated()
    if (!payload) return
    invalidateTest()
    setSaving(true)
    const current = listRequest.current
    try {
      if (editing) await modelConfigApi.update(editing.id, payload)
      else await modelConfigApi.create(payload)
      if (current !== listRequest.current) return
      toast.success(editing ? '模型连接已更新' : '模型连接已添加')
      startEditing(null)
      await load()
    } catch {
      if (current === listRequest.current) setError('保存失败，请检查配置后重试。')
    } finally {
      setSaving(false)
    }
  }

  async function changeSaved(config: ModelConfig, action: 'delete' | 'default') {
    if (busy || config.model_type === 'default') return
    const remove = action === 'delete'
    if (remove && !window.confirm('确定删除模型连接「' + config.model_name + '」吗？')) return
    setSaving(true)
    invalidateTest()
    const current = listRequest.current
    try {
      if (remove) await modelConfigApi.delete(config.id)
      else await modelConfigApi.setDefault(config.id)
      if (current !== listRequest.current) return
      if (remove && editing?.id === config.id) startEditing(null)
      if (!remove) change({ is_default: editing?.id === config.id, ...(editing?.id === config.id && { is_active: true }) })
      toast.success(remove ? '模型连接已删除' : '账号默认模型已更新')
      await load()
    } catch {
      if (current === listRequest.current) toast.error(remove ? '删除失败，请重试。' : '设置默认模型失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  async function test(config?: ModelConfig) {
    let target = config
    const payload = config ? draft(config) : validated()
    if (!payload) return
    if (!config && !local && !payload.api_key && editing) {
      if (editing.model_name !== payload.model_name || editing.provider !== payload.provider) {
        setError('测试修改后的通用模型需重新填写 API 密钥，也可保存后测试。')
        return
      }
      target = editing
    }
    setError('')
    const request = ++testRequest.current
    setTesting(config?.id ?? 'draft')
    const label = payload.model_name || '系统预设'
    try {
      const result = target?.model_type === 'default' ? await modelConfigApi.testSystemDefault()
        : target ? await modelConfigApi.testSaved(target.id) : await modelConfigApi.test(payload)
      if (request !== testRequest.current) return
      if (result.data?.ok) toast.success(label + ' 连接成功')
      else toast.error(label + ' 连接失败，请检查地址、模型名称和密钥。')
    } catch {
      if (request === testRequest.current) toast.error(label + ' 测试失败，请检查服务状态。')
    } finally {
      if (request === testRequest.current) setTesting(null)
    }
  }

  return (
    <div className="page-frame model-settings">
      <header className="page-top">
        <div>
          <h1 className="page-title">模型选择</h1>
          <p className="model-hint">在这里管理账号连接。新对话的默认模型可在「系统设置 → 我的工作台」选择。</p>
        </div>
        <button className="quiet-action" onClick={focusEditor}>
          {editing ? <Pencil size={15} /> : <Plus size={16} />}{editing ? '继续编辑' : '添加连接'}
        </button>
      </header>
      <section className="model-list panel" aria-label="已配置的模型" aria-busy={loading}>
        <div className="model-row model-head" aria-hidden="true">
          <span>模型与供应商</span><span>连接信息</span><span>操作</span>
        </div>
        {failed ? <div className="model-notice" role="alert">
          模型列表加载失败。<button className="quiet-action" onClick={() => void load()}>重试</button>
        </div> : configs.map(config => {
          const system = config.model_type === 'default'
          const ollama = config.model_type === 'ollama'
          const label = config.model_name || '系统预设'
          const Icon = system ? Server : ollama ? Cpu : Cloud
          return (
            <article className="model-row model-item" key={config.id} aria-label={label} data-editing={editing?.id === config.id}>
              <div className="model-identity">
                <span className="model-icon"><Icon size={18} /></span>
                <div>
                  <h2>{label}</h2>
                  <div className="model-meta">
                    <span>{ollama ? 'Ollama 本地' : config.provider || (system ? '系统配置' : '通用')}</span>
                    {system && <span className="model-tag">系统预设</span>}
                    {!system && config.is_default && <span className="model-tag primary">账号默认</span>}
                    {!config.is_active && <span className="model-tag">已停用</span>}
                  </div>
                </div>
              </div>
              <div className="model-endpoint">
                <p>{endpointLabel(config.base_url)}</p>
                <span>{system ? '由系统管理' : ollama ? '本地服务' : '密钥 ' + (config.api_key_masked || '未配置')}</span>
              </div>
              <div className="model-actions">
                <button className="model-action" disabled={busy || testing === config.id} onClick={() => void test(config)}>
                  <Zap size={15} />{testing === config.id ? '测试中' : '测试连接'}
                </button>
                {!system && <>
                  {!config.is_default && <button className="model-action" disabled={busy} onClick={() => void changeSaved(config, 'default')}>
                    <Check size={15} />设为默认
                  </button>}
                  <button className="model-action" disabled={busy} onClick={() => startEditing(config)}>
                    <Pencil size={15} />编辑
                  </button>
                  <button className="icon-action model-remove" disabled={busy} aria-label={'删除 ' + label} title="删除" onClick={() => void changeSaved(config, 'delete')}>
                    <Trash2 size={16} />
                  </button>
                </>}
              </div>
            </article>
          )
        })}
        {!failed && !configs.length && <p className="model-notice" role="status">{loading ? '正在读取模型…' : '暂无连接，请在下方添加模型。'}</p>}
      </section>
      <form className="model-editor panel" ref={editor} tabIndex={-1} aria-labelledby="model-editor-title"
        onSubmit={event => { event.preventDefault(); void save() }}>
        <h2 id="model-editor-title">{editing ? '编辑连接 · ' + editing.model_name : '添加模型连接'}</h2>
        <fieldset disabled={busy}>
          <div className="model-fields">
            <label>模型类型
              <select value={form.model_type} onChange={event => chooseType(event.target.value as EditableType)}>
                <option value="openai_compatible">通用 · OpenAI 兼容</option>
                <option value="ollama">Ollama 本地</option>
              </select>
            </label>
            {local ? <>
              <label>Ollama 地址
                <input value={form.base_url} placeholder={ollamaUrl} spellCheck={false}
                  onChange={event => { resetDiscovery(); setForm({ ...form, base_url: event.target.value, model_name: '' }) }} />
              </label>
              <div className="model-local">
                <label>本地模型
                  <select value={form.model_name} disabled={discovery.loading} onChange={event => change({ model_name: event.target.value })}>
                    <option value="">请选择 Ollama 模型</option>
                    {form.model_name && !discovery.models.includes(form.model_name) && <option value={form.model_name}>{form.model_name}（已保存）</option>}
                    {discovery.models.map(model => <option key={model} value={model}>{model}</option>)}
                  </select>
                </label>
                <button type="button" className="quiet-action" disabled={discovery.loading} onClick={() => void discover(form.base_url)}>
                  <RefreshCw size={15} className={discovery.loading ? 'animate-spin' : ''} />{discovery.loading ? '读取中' : '刷新模型'}
                </button>
                <p className="model-hint" role="status">{discovery.loading ? '正在读取本地模型…' : discovery.message || '修改地址后，请刷新模型列表。'}</p>
              </div>
            </> : <>
              <label>供应商
                <input value={form.provider} placeholder="例如 DeepSeek" onChange={event => change({ provider: event.target.value })} />
              </label>
              <label>模型名称
                <input value={form.model_name} placeholder="例如 gpt-4o-mini" spellCheck={false} onChange={event => change({ model_name: event.target.value })} />
              </label>
              <label>服务地址
                <input value={form.base_url} placeholder="https://api.example.com/v1" spellCheck={false}
                  onChange={event => change({ base_url: event.target.value, api_key: '' })} />
              </label>
              <label className="model-key">API 密钥
                <input type="password" autoComplete="new-password" value={form.api_key || ''} placeholder={canReuseKey ? '留空保留现有密钥' : '输入 API 密钥'}
                  onChange={event => change({ api_key: event.target.value })} />
              </label>
            </>}
          </div>
          {error && <p className="model-error" role="alert">{error}</p>}
          <div className="model-footer">
            <label><input type="checkbox" checked={!!form.is_default} onChange={event => change({ is_default: event.target.checked })} />设为默认</label>
            <div className="model-actions">
              <button type="button" className="quiet-action" disabled={testing === 'draft' || discovery.loading} onClick={() => void test()}>
                <Zap size={15} />{testing === 'draft' ? '测试中' : '测试连接'}
              </button>
              {(editing || local) && <button type="button" className="quiet-action" onClick={() => startEditing(null)}>取消</button>}
              <button type="submit" className="primary-action" disabled={discovery.loading}>
                {editing ? <Save size={15} /> : <Plus size={16} />}{editing ? '保存修改' : '添加模型'}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  )
}

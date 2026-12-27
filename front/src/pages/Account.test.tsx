import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import '../i18n'
import { useUserStore } from '../stores/useUserStore'
import AuthLayout from '../layouts/AuthLayout'
import AboutUs from './AboutUs'
import Login from './Login'
import Profile from './Profile'
import Register from './Register'

const api = vi.hoisted(() => ({
  login: vi.fn(), register: vi.fn(), getProfile: vi.fn(), updateProfile: vi.fn(), updatePassword: vi.fn(),
}))
vi.mock('../api/auth', () => ({ authApi: api, authErrorMessage: (_: unknown, message: string) => message }))

const user = { id: 'demo', username: 'demo', email: 'demo@example.org', phone: '+12025550100', gender: '2', bio: '笔记' }
const future = { v7_relativeSplatPath: true, v7_startTransition: true }

function enter(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function renderAuth(path: string) {
  render(<MemoryRouter initialEntries={[path]} future={future}>
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Route>
      <Route path="/" element={<p>Workspace</p>} />
    </Routes>
  </MemoryRouter>)
}

async function renderProfile() {
  useUserStore.getState().login('test-session', user)
  api.getProfile.mockResolvedValue(user)
  render(<Profile />)
  await waitFor(() => expect(screen.queryByText('加载中...')).toBeNull())
}

afterEach(() => {
  cleanup()
  useUserStore.getState().logout()
  vi.resetAllMocks()
})

describe('account pages', () => {
  it('keeps password spaces and supports sign-in by email', async () => {
    api.login.mockResolvedValue({ user, token: 'session' })
    renderAuth('/login')
    enter('用户名或邮箱', '  demo@example.org ')
    enter('密码', ' demo pass ')
    click('显示密码')
    expect(screen.getByLabelText('密码').getAttribute('type')).toBe('text')
    expect(api.login).not.toHaveBeenCalled()
    click('登录')
    await screen.findByText('Workspace')
    expect(api.login).toHaveBeenCalledWith(user.email, ' demo pass ')
  })

  it('validates password length and confirmation and omits an empty phone', async () => {
    api.register.mockResolvedValue({ user, token: 'session' })
    renderAuth('/register')
    enter('用户名', 'demo')
    enter('邮箱', user.email)
    enter('密码', '1234567')
    enter('确认密码', '1234567')
    fireEvent.submit(screen.getByRole('button', { name: '注册' }).closest('form')!)
    expect(screen.getByRole('alert').textContent).toContain('8')
    enter('密码', '12345678')
    enter('确认密码', '12345679')
    click('注册')
    expect(screen.getByRole('alert').textContent).toContain('不一致')
    expect(api.register).not.toHaveBeenCalled()
    enter('确认密码', '12345678')
    click('注册')
    await screen.findByText('Workspace')
    expect(api.register).toHaveBeenCalledWith({
      username: 'demo', email: user.email, password: '12345678', confirm_password: '12345678',
    })
  })

  it('discards canceled edits, keeps email read-only and explicitly clears optional fields', async () => {
    api.updateProfile.mockResolvedValue({ user: { ...user, phone: null, bio: null, gender: null } })
    await renderProfile()
    click('编辑')
    expect(screen.getByLabelText('邮箱').hasAttribute('readonly')).toBe(true)
    enter('用户名', 'discard')
    click('取消')
    click('编辑')
    expect(screen.getByDisplayValue('demo')).toBeTruthy()
    enter(/手机号/, '')
    enter('性别', '')
    enter('个人简介', '')
    click('保存')
    await screen.findByText('个人信息已保存。')
    expect(api.updateProfile).toHaveBeenCalledWith({ telephone: null, gender: null, bio: null })
    expect(screen.getAllByText('未填写')).toHaveLength(3)
  })

  it('keeps an unsaved draft available for retry', async () => {
    api.updateProfile.mockRejectedValue(new Error())
    await renderProfile()
    click('编辑')
    enter('个人简介', 'new')
    click('保存')
    await screen.findByRole('alert')
    expect(screen.getByDisplayValue('new')).toBeTruthy()
    expect(api.updateProfile).toHaveBeenCalledWith({ bio: 'new' })
    expect(useUserStore.getState().userInfo).toEqual(user)
  })

  it('ignores an old profile response after switching accounts', async () => {
    const pending = Promise.withResolvers<{user: typeof user}>()
    api.updateProfile.mockReturnValue(pending.promise)
    const other = { ...user, id: 'other', username: 'other' }
    await renderProfile()
    click('编辑')
    enter('用户名', 'edited')
    click('保存')
    api.getProfile.mockResolvedValue(other)
    await act(async () => {
      useUserStore.getState().login('other-session', other)
      pending.resolve({ user: { ...user, username: 'edited' } })
    })
    expect(useUserStore.getState().userInfo).toEqual(other)
  })

  it('clears closed password dialogs and adopts the new session on success', async () => {
    api.updatePassword.mockResolvedValue({ token: 'rotated' })
    await renderProfile()
    click('修改密码')
    enter('原密码', 'discarded')
    click('取消')
    click('修改密码')
    expect(screen.queryByDisplayValue('discarded')).toBeNull()
    enter('原密码', 'previous')
    enter('新密码', 'replacement')
    enter('确认新密码', 'replacement')
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '修改密码' }))
    await screen.findByText('密码修改成功')
    expect(api.updatePassword).toHaveBeenCalledWith('previous', 'replacement')
    expect(useUserStore.getState().token).toBe('rotated')
  })

  it('links the about page to settings and isolates its external link', () => {
    render(<MemoryRouter future={future}><AboutUs /></MemoryRouter>)
    expect(screen.getByRole('link', { name: '系统设置' }).getAttribute('href')).toBe('/settings')
    expect(screen.getByRole('link', { name: 'GitHub 仓库' }).getAttribute('rel')).toContain('noreferrer')
  })
})

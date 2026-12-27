import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'
import { authApi, authErrorMessage } from '../api/auth'
import { PasswordField } from '../layouts/AuthLayout'
import { useUserStore } from '../stores/useUserStore'
import { useLanguageStore } from '../stores/useLanguageStore'

export default function Login() {
  const { t, i18n } = useTranslation()
  const en = i18n.resolvedLanguage === 'en-US'
  const navigate = useNavigate()
  const login = useUserStore((s) => s.login)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return
    const data = new FormData(event.currentTarget)
    const username = String(data.get('username') ?? '').trim()
    const password = String(data.get('password') ?? '')
    if (!username || !password) return setError(t('common.fillAllFields'))
    setLoading(true)
    setError('')
    try {
      const res = await authApi.login(username, password)
      login(res.token, res.user)
      void i18n.changeLanguage(useLanguageStore.getState().lang)
      navigate('/', { replace: true })
    } catch (err) {
      setError(authErrorMessage(err, en ? 'Check your login details and try again.' : '登录失败，请检查账号和密码。'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <h1 className="page-title">{en ? 'Welcome back' : '欢迎回来'}</h1>
      <form onSubmit={handleLogin} aria-busy={loading}>
        <fieldset className="account-fields" disabled={loading}>
          <div className="account-field">
            <label htmlFor="username">{en ? 'Username or email' : '用户名或邮箱'}</label>
            <input id="username" name="username" required maxLength={254}
              autoComplete="username" autoCapitalize="none" spellCheck={false} />
          </div>
          <PasswordField name="password" label={t('auth.password')} current />
          {error && <p className="account-error" role="alert">{error}</p>}
          <button type="submit" className="primary-action">
            {loading ? t('common.loading') : t('auth.login')} <ArrowRight size={16} />
          </button>
        </fieldset>
      </form>
      <p className="auth-switch">{t('auth.noAccount')} <Link to="/register">{t('auth.register')}</Link></p>
    </>
  )
}

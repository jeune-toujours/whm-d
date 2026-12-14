'use client'

import { useEffect, useState } from 'react'
import { Button } from './ui/Button'
import { api } from './warehouse-api'

type TestLogin = { phone: string; code: string; expiresAt: string }

export function TestLoginPanel() {
  const [login, setLogin] = useState<TestLogin | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!login) return
    const timer = setTimeout(() => setLogin(null), Date.parse(login.expiresAt) - Date.now())
    return () => clearTimeout(timer)
  }, [login])

  async function issueCode() {
    setBusy(true)
    setError('')
    try {
      setLogin(await api('/v1/admin/alpha-login', {}))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось получить код.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="whm-test-login" aria-label="Тестовый вход">
    <div>
      <h3>Тестовый вход</h3>
      <a href="/#/signin" target="_blank" rel="noopener noreferrer">Открыть личный кабинет</a>
    </div>
    <div aria-live="polite">
      {login && <>
        <div>Номер <strong>{login.phone}</strong></div>
        <div>Код <strong>{login.code}</strong> · до {new Date(login.expiresAt).toLocaleTimeString('ru-RU')}</div>
      </>}
      {error && <span role="alert">{error}</span>}
    </div>
    {login
      ? <Button onClick={() => setLogin(null)}>Скрыть</Button>
      : <Button disabled={busy} onClick={issueCode}>{busy ? 'Получаем код…' : 'Получить номер и код'}</Button>}
  </section>
}

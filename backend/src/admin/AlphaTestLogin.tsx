import type { PayloadRequest } from 'payload'
import { hasRole } from '../access'
import { alphaTestPhone, siteSettings } from '../site-settings'
import { TestLoginPanel } from './TestLoginPanel'

export function AlphaTestLogin({ user }: Pick<PayloadRequest, 'user'>) {
  if (!hasRole({ user }, ['admin']) || !alphaTestPhone() || !siteSettings().documentsReady) return null
  return <TestLoginPanel />
}

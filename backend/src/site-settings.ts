import { DomainError } from './domain'

export const publicAlphaEnabled = () => process.env.APP_ENV === 'production' && process.env.WHM_PRIVATE_PILOT !== 'true' && process.env.WHM_PUBLIC_ALPHA === 'true'

// Only synthetic numbers can be used for administrator-issued login codes.
export const isTestNumber = (phone: string) => /^\+7000\d{7}$/.test(phone)

export function alphaTestPhone() {
  const phone = process.env.WHM_ALPHA_TEST_PHONE || ''
  return publicAlphaEnabled() && isTestNumber(phone) ? phone : null
}

export function siteSettings() {
  const production = process.env.APP_ENV === 'production'
  const documentURLs = {
    'user-agreement': process.env.PUBLIC_USER_AGREEMENT_URL,
    'privacy-policy': process.env.PUBLIC_PRIVACY_POLICY_URL,
    'service-agreement': process.env.PUBLIC_SERVICE_AGREEMENT_URL,
  }
  const documents: Record<string, string> = {}
  for (const [slug, value] of Object.entries(documentURLs)) {
    if (!value) continue
    try {
      const url = new URL(value)
      if (url.protocol === 'https:' && !url.username && !url.password) documents[slug] = url.href
    } catch { /* Leave unavailable until an approved HTTPS URL is set. */ }
  }
  return {
    production,
    privatePilot: production && process.env.WHM_PRIVATE_PILOT === 'true',
    publicAlpha: publicAlphaEnabled(),
    documents,
    documentsReady: publicAlphaEnabled() ? Boolean(documents['privacy-policy']) : Object.keys(documents).length === Object.keys(documentURLs).length,
  }
}

export function requirePublishedDocuments() {
  const settings = siteSettings()
  if (settings.production && !settings.privatePilot && !settings.documentsReady) {
    throw new DomainError(503, 'DOCUMENTS_NOT_CONFIGURED', 'Оформление будет доступно после публикации документов.')
  }
  return settings.documents
}

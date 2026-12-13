import { simulationsEnabled } from './simulations'

type LiveSmsProvider = { name: 'sms-gorod'; apiKey: string; sender: string }
  | { name: 'sms-ru'; apiKey: string }

type SmsMessage = { text: string; link?: string }

type SmsResult = { status: 'completed'; externalID?: string }
  | { status: 'failed'; errorCode: string }

export function otpSmsProvider(phone: string): LiveSmsProvider | { name: 'simulation-sms' } | null {
  const simulate = simulationsEnabled()
  if (simulate && /^\+7999000\d{4}$/.test(phone)) return { name: 'simulation-sms' }
  const gorodKey = process.env.SMSGOROD?.trim()
  if (gorodKey) return { name: 'sms-gorod', apiKey: gorodKey, sender: process.env.SMS_GOROD_SENDER?.trim() || 'VIRTA' }
  const smsRuKey = process.env.SMS_RU_API_ID?.trim()
  return !simulate && smsRuKey ? { name: 'sms-ru', apiKey: smsRuKey } : null
}

export function otpSmsMessage(
  provider: LiveSmsProvider['name'],
  purpose: 'login' | 'phone-change',
  code: string,
  clientUrl = process.env.CLIENT_URL || process.env.APP_URL || '',
): SmsMessage {
  let cabinet: URL
  try {
    cabinet = new URL(clientUrl)
  } catch {
    throw new Error('SMS_CABINET_URL_NOT_CONFIGURED')
  }
  if (!['https:', 'http:'].includes(cabinet.protocol) || !cabinet.hostname) throw new Error('SMS_CABINET_URL_NOT_CONFIGURED')
  if (provider === 'sms-gorod' && purpose === 'login') {
    return { text: `Ваш код для авторизации: ${code} #shorturl#`, link: cabinet.origin }
  }
  const purposeText = purpose === 'login' ? 'Вход в личный кабинет' : 'Смена номера в кабинете'
  return { text: `${purposeText} ${cabinet.origin}. Код ${code}` }
}

export async function sendOtpSms(provider: LiveSmsProvider, phone: string, message: SmsMessage, expiresAt: number): Promise<SmsResult> {
  const recipient = phone.slice(1)
  let response: Response
  try {
    const options = { method: 'POST', redirect: 'error' as const, signal: AbortSignal.timeout(10_000) }
    response = provider.name === 'sms-gorod'
      ? await fetch('https://new.smsgorod.ru/apiSms/create', {
        ...options,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: provider.apiKey,
          sms: [{ channel: 'char', sender: provider.sender, phone: recipient, ...message, expiredAt: Math.floor(expiresAt / 1000) }],
        }),
      })
      : await fetch('https://sms.ru/sms/send', {
        ...options,
        body: new URLSearchParams({ api_id: provider.apiKey, to: recipient, msg: message.text, json: '1' }),
      })
  } catch {
    return { status: 'failed', errorCode: 'SMS_UNCONFIRMED' }
  }
  if (!response.ok) return { status: 'failed', errorCode: `SMS_HTTP_${response.status}` }

  // SMS Gorod may echo both the phone and the code. Persist only delivery metadata.
  const result = await response.json().catch(() => null)
  if (provider.name === 'sms-gorod') {
    const sms = Array.isArray(result?.data) && result.data.length === 1 ? result.data[0] : null
    if (result?.status === 'success' && sms?.status === 'sent' && String(sms.phone) === recipient && /^[1-9]\d*$/.test(String(sms.id))) {
      return { status: 'completed', externalID: String(sms.id) }
    }
  } else if (result?.status_code === 100 && result.sms?.[recipient]?.status_code === 100) {
    return { status: 'completed' }
  }
  return { status: 'failed', errorCode: result ? 'SMS_REJECTED' : 'SMS_UNCONFIRMED' }
}

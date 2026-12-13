import nodemailer from 'nodemailer'

const emailAddress = /^[^\s@<>,;:"()\[\]\\]+@[^\s@<>,;:"()\[\]\\]+\.[^\s@<>,;:"()\[\]\\]+$/u

export function developerEmailSettings(env = process.env) {
  const user = env.SMTP_SELECTEL_USER?.trim()
  const pass = env.SMTP_SELECTEL_PASSWORD?.trim() || env.smtp_selectel_key?.trim()
  const from = env.SMTP_SELECTEL_FROM?.trim()
  const to = env.DEVELOPER_EMAIL?.trim()
  if (!user || !pass || !from || !to || !emailAddress.test(from) || !emailAddress.test(to)) return null
  return { user, pass, from, to }
}

type SelectelSettings = NonNullable<ReturnType<typeof developerEmailSettings>>
type DeliveryResult = { status: 'completed'; externalID?: string } | { status: 'failed'; errorCode: string }

export async function sendDeveloperEmail(settings: SelectelSettings, subject: string, text: string): Promise<DeliveryResult> {
  const transport = nodemailer.createTransport({
    host: 'smtp.mail.selcloud.ru',
    port: 1127,
    secure: true,
    auth: { user: settings.user, pass: settings.pass },
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  try {
    const result = await transport.sendMail({
      from: { name: 'WHM', address: settings.from },
      to: settings.to,
      subject,
      text,
    })
    if (result.accepted.length !== 1) return { status: 'failed', errorCode: 'SMTP_RECIPIENT_REJECTED' }
    return { status: 'completed', externalID: result.messageId }
  } catch (error) {
    const code = (error as { responseCode?: number } | null)?.responseCode
    const errorCode = typeof code === 'number' && Number.isInteger(code) && code >= 400 && code <= 599 ? `SMTP_${code}` : 'SMTP_UNCONFIRMED'
    return { status: 'failed', errorCode }
  }
}

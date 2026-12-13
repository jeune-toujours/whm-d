import type { TaskConfig } from 'payload'
import { relationID } from './domain'
import { developerEmailSettings, sendDeveloperEmail } from './email'
import { transaction } from './http'
import { digest, otpCode, stagingCode } from './otp'
import { simulationsEnabled } from './simulations'
import { otpSmsMessage, otpSmsProvider, sendOtpSms } from './sms'

export const sendOTP: TaskConfig<'send-otp'> = {
  slug: 'send-otp', retries: 2,
  inputSchema: [{ name: 'challengeID', type: 'text', required: true }, { name: 'phone', type: 'text', required: true }],
  outputSchema: [{ name: 'sent', type: 'checkbox', required: true }],
  handler: async ({ input, req }) => {
    const provider = otpSmsProvider(input.phone)
    if (!provider) throw new Error('SMS_NOT_CONFIGURED')
    const key = `sms:${input.challengeID}`
    const attempt = await transaction(req, [key], async () => {
      const seen = (await req.payload.find({ collection: 'integration-events', req, overrideAccess: true, limit: 1, where: { key: { equals: key } } })).docs[0]
      if (seen) return { sent: seen.status === 'completed' }

      const challenge = await req.payload.findByID({ collection: 'otp-challenges', id: input.challengeID, req, overrideAccess: true })
      const expiresAt = Date.parse(challenge.expiresAt)
      if (challenge.consumed || challenge.attempts >= 3 || expiresAt <= Date.now()) return { sent: false }
      const code = stagingCode(input.phone) || otpCode(challenge.id, input.phone)
      if (digest(`${challenge.id}:${code}`) !== challenge.hash) throw new Error('OTP configuration changed')
      const simulated = provider.name === 'simulation-sms'
      const purpose = challenge.phoneKey === digest(`phone:${input.phone}`) ? 'login' : 'phone-change'
      const message = provider.name === 'simulation-sms' ? null : otpSmsMessage(provider.name, purpose, code)
      const event = await req.payload.create({
        collection: 'integration-events', req, overrideAccess: true,
        data: { key, provider: provider.name, status: simulated ? 'completed' : 'pending', entityID: challenge.id },
      })
      return message ? { eventID: event.id, message, expiresAt } : { sent: true }
    })
    if ('sent' in attempt || provider.name === 'simulation-sms') return { output: { sent: attempt.sent ?? false } }

    // The reservation is committed before sending. A retry cannot resend an SMS whose receipt is uncertain.
    const result = await sendOtpSms(provider, input.phone, attempt.message, attempt.expiresAt)
    await req.payload.update({ collection: 'integration-events', id: attempt.eventID, req, overrideAccess: true, data: result })
    return { output: { sent: result.status === 'completed' } }
  },
}

export const developerEmail: TaskConfig<'developer-email'> = {
  slug: 'developer-email', retries: 2,
  inputSchema: [{ name: 'ticketID', type: 'text', required: true }, { name: 'messageID', type: 'text' }],
  outputSchema: [{ name: 'sent', type: 'checkbox', required: true }],
  handler: async ({ input, req }) => {
    const settings = developerEmailSettings()
    if (!settings && !simulationsEnabled()) throw new Error('SMTP_NOT_CONFIGURED')
    const key = `developer-email:${input.ticketID}:${input.messageID || 'initial'}`
    const attempt = await transaction(req, [key], async () => {
      const access = { req, overrideAccess: true, depth: 0 }
      const [seen] = (await req.payload.find({ collection: 'integration-events', ...access, limit: 1, where: { key: { equals: key } } })).docs
      if (seen) return { sent: seen.status === 'completed' }

      const ticket = await req.payload.findByID({ collection: 'support-tickets', id: input.ticketID, ...access })
      if (ticket.type !== 'technical') throw new Error('INVALID_DEVELOPER_EMAIL_TICKET')
      const message = input.messageID
        ? await req.payload.findByID({ collection: 'support-messages', id: input.messageID, ...access })
        : (await req.payload.find({ collection: 'support-messages', ...access, limit: 1, sort: 'createdAt', where: { ticket: { equals: ticket.id } } })).docs[0]
      if (!message || relationID(message.ticket) !== ticket.id || message.authorRole !== 'client') throw new Error('INVALID_DEVELOPER_EMAIL_MESSAGE')

      const event = await req.payload.create({
        collection: 'integration-events', ...access,
        data: { key, provider: settings ? 'selectel-smtp' : 'simulation-developer-email', status: settings ? 'pending' : 'completed', entityID: ticket.id },
      })
      return settings ? { eventID: event.id, text: message.text } : { sent: true }
    })
    if ('sent' in attempt || !settings) return { output: { sent: attempt.sent ?? false } }

    const subject = input.messageID ? 'WHM · Дополнение к техническому обращению' : 'WHM · Новое техническое обращение'
    const result = await sendDeveloperEmail(settings, subject, `Номер обращения ${input.ticketID}\n\n${attempt.text}`)
    await req.payload.update({ collection: 'integration-events', id: attempt.eventID, req, overrideAccess: true, data: result })
    return { output: { sent: result.status === 'completed' } }
  },
}

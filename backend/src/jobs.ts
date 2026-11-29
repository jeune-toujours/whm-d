import type { TaskConfig } from 'payload'
import { transaction } from './http'
import { digest, otpCode, stagingCode } from './otp'
import { simulationsEnabled } from './simulations'
import { otpSmsProvider, sendOtpSms } from './sms'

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
      const event = await req.payload.create({
        collection: 'integration-events', req, overrideAccess: true,
        data: { key, provider: provider.name, status: simulated ? 'completed' : 'pending', entityID: challenge.id },
      })
      return simulated ? { sent: true } : { eventID: event.id, code, expiresAt }
    })
    if ('sent' in attempt || provider.name === 'simulation-sms') return { output: { sent: attempt.sent ?? false } }

    // The reservation is committed before sending. A retry cannot resend an SMS whose receipt is uncertain.
    const result = await sendOtpSms(provider, input.phone, attempt.code, attempt.expiresAt)
    await req.payload.update({ collection: 'integration-events', id: attempt.eventID, req, overrideAccess: true, data: result })
    return { output: { sent: result.status === 'completed' } }
  },
}

export const developerEmail: TaskConfig<'developer-email'> = {
  slug: 'developer-email', retries: 2,
  inputSchema: [{ name: 'ticketID', type: 'text', required: true }, { name: 'messageID', type: 'text' }],
  outputSchema: [{ name: 'sent', type: 'checkbox', required: true }],
  handler: async ({ input, req }) => {
    if (!simulationsEnabled()) throw new Error('Developer email provider is not configured')
    const key = `developer-email:${input.ticketID}:${input.messageID || 'initial'}`
    const old = await req.payload.find({ collection: 'integration-events', req, overrideAccess: true, limit: 1, where: { key: { equals: key } } })
    if (!old.totalDocs) await req.payload.create({ collection: 'integration-events', req, overrideAccess: true, data: { key, provider: 'simulation-developer-email', entityID: input.ticketID, status: 'completed' } })
    return { output: { sent: true } }
  },
}

import assert from 'node:assert/strict'
import test from 'node:test'
import { otpSmsProvider, sendOtpSms } from '../src/sms'

const provider = { name: 'sms-gorod', apiKey: 'fake-api-key', sender: 'VIRTA' } as const
const phone = '+79123456789'
const code = '123456'
const expiresAt = Date.parse('2026-12-01T10:00:00Z')

test('a staging SMS Gorod key enables real OTP outside the reserved test range', ({ mock }) => {
  mock.property(process, 'env', { NODE_ENV: 'test', APP_ENV: 'staging', SIMULATE_INTEGRATIONS: 'true', SMSGOROD: provider.apiKey })
  assert.deepEqual(otpSmsProvider(phone), provider)
  assert.deepEqual(otpSmsProvider('+79990000001'), { name: 'simulation-sms' })

  delete process.env.SMSGOROD
  assert.equal(otpSmsProvider(phone), null)
  assert.deepEqual(otpSmsProvider('+79990000001'), { name: 'simulation-sms' })
})

test('SMS Gorod receives a letter SMS and only its message ID is retained', async ({ mock }) => {
  const fetch = mock.method(globalThis, 'fetch', async () => Response.json({
    status: 'success', data: [{ id: 12345, status: 'sent', phone: phone.slice(1), message: code }],
  }))
  assert.deepEqual(await sendOtpSms(provider, phone, code, expiresAt), { status: 'completed', externalID: '12345' })
  const [[url, options]] = fetch.mock.calls.map(call => call.arguments as unknown as [string, RequestInit])
  assert.equal(url, 'https://new.smsgorod.ru/apiSms/create')
  assert.equal(options.redirect, 'error')
  assert.deepEqual(JSON.parse(String(options.body)), {
    apiKey: provider.apiKey,
    sms: [{ channel: 'char', sender: 'VIRTA', phone: phone.slice(1), text: `Код подтверждения WHM: ${code}`, expiredAt: expiresAt / 1000 }],
  })
})

test('provider errors are classified without returning the provider response or OTP', async ({ mock }) => {
  const fetch = mock.method(globalThis, 'fetch', async () => Response.json({
    status: 'success', data: [{ id: 12345, status: 'error', phone: phone.slice(1), message: code }],
  }))
  assert.deepEqual(await sendOtpSms(provider, phone, code, expiresAt), { status: 'failed', errorCode: 'SMS_REJECTED' })

  fetch.mock.mockImplementation(async () => {
    throw new Error(`${provider.apiKey} ${code}`)
  })
  assert.deepEqual(await sendOtpSms(provider, phone, code, expiresAt), { status: 'failed', errorCode: 'SMS_UNCONFIRMED' })
})

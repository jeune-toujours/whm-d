import assert from 'node:assert/strict'
import test from 'node:test'
import { developerEmailSettings } from '../src/email'

const env = {
  NODE_ENV: 'test' as const,
  SMTP_SELECTEL_USER: 'smtp-user',
  smtp_selectel_key: 'test-smtp-password',
  SMTP_SELECTEL_FROM: 'whm@example.invalid',
  DEVELOPER_EMAIL: 'tech@example.invalid',
}

test('the Selectel mail job requires SMTP credentials and two explicit addresses', () => {
  assert.deepEqual(developerEmailSettings(env), {
    user: 'smtp-user', pass: 'test-smtp-password', from: 'whm@example.invalid', to: 'tech@example.invalid',
  })
  assert.equal(developerEmailSettings({ ...env, SMTP_SELECTEL_USER: '' }), null)
  assert.equal(developerEmailSettings({ ...env, DEVELOPER_EMAIL: '' }), null)
  assert.equal(developerEmailSettings({ ...env, DEVELOPER_EMAIL: 'tech@example.invalid,another@example.invalid' }), null)
  assert.equal(developerEmailSettings({ ...env, SMTP_SELECTEL_PASSWORD: 'other-password' })?.pass, 'other-password')
})

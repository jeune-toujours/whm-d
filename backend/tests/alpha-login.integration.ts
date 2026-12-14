import assert from 'node:assert/strict'
import { randomBytes, randomInt, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { authEndpoints } from '../src/otp'
import type { User } from '../src/payload-types'

test('only an alpha admin can issue a single-use login code for the synthetic client', { timeout: 60_000 }, async ({ mock }) => {
  const phone = '+7000' + String(randomInt(10_000_000)).padStart(7, '0')
  const origin = process.env.APP_URL || 'http://localhost:3000'
  mock.property(process, 'env', {
    ...process.env, APP_ENV: 'production', SIMULATE_INTEGRATIONS: 'false',
    WHM_PUBLIC_ALPHA: 'true', WHM_PRIVATE_PILOT: 'false', WHM_ALPHA_TEST_PHONE: phone,
    PUBLIC_PRIVACY_POLICY_URL: 'https://whm.invalid/privacy', SMSGOROD: 'fixture',
  })
  const payload = await getPayload({ config, cron: false })
  const queued = mock.method(payload.jobs, 'queue', async () => { throw new Error('Unexpected SMS job') })
  const issue = '/v1/admin/alpha-login'
  const request = '/auth/request-otp'
  const verify = '/auth/verify-otp'
  async function call(path: string, data: object, actor?: User) {
    const route = authEndpoints.find(entry => entry.path === path)
    assert.ok(route)
    const headers = new Headers({ Origin: origin, 'Content-Type': 'application/json' })
    const req = await createLocalReq({
      user: actor ? { ...actor, collection: 'users' } : undefined,
      req: { headers, json: async () => data },
    }, payload)
    return route.handler(req)
  }
  try {
    const admin = await payload.create({ collection: 'users', context: { bootstrapAdmin: true }, data: {
      email: `${randomUUID()}@test.invalid`, password: randomBytes(32).toString('hex'), role: 'admin', active: true,
    } })
    assert.equal((await call(issue, {})).status, 403)
    assert.equal((await call(issue, {}, { ...admin, role: 'manager' })).status, 403)
    assert.equal((await call(issue, {}, { ...admin, active: false })).status, 403)
    process.env.WHM_ALPHA_TEST_PHONE = '+79000000011'
    assert.equal((await call(issue, {}, admin)).status, 404)
    process.env.WHM_ALPHA_TEST_PHONE = phone
    const issued = await call(issue, { phone: '+79000000011' }, admin)
    assert.equal(issued.status, 200)
    assert.equal(issued.headers.get('cache-control'), 'no-store')
    const result = await issued.json()
    assert.ok(result.phone === phone && /^\d{6}$/.test(result.code))
    const code = result.code
    const publicResponse = await (await call(request, { phone })).json()
    assert.ok(publicResponse.delivery === 'admin' && !publicResponse.code && !publicResponse.simulationCode)
    assert.equal((await call(issue, {}, admin)).status, 429)
    process.env.WHM_PUBLIC_ALPHA = 'false'
    assert.equal((await call(issue, {}, admin)).status, 404)
    assert.ok((await call(verify, { phone, code })).status >= 400)
    process.env.WHM_PUBLIC_ALPHA = 'true'
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0')
    assert.equal((await call(verify, { phone, code: wrong })).status, 400)
    const signedIn = await call(verify, { phone, code })
    assert.equal(signedIn.status, 200)
    assert.ok(signedIn.headers.has('set-cookie'))
    assert.equal((await call(verify, { phone, code })).status, 400)
    const client = (await payload.find({ collection: 'users', where: { phone: { equals: phone } } })).docs[0]
    assert.equal(client.role, 'client')
    assert.equal((await call(issue, {}, client)).status, 403)
    for (const stage of ['request', 'confirm']) {
      const path = '/v1/profile/phone/' + stage
      assert.equal((await call(path, { phone: '+79000000011', code }, client)).status, 400)
      assert.equal((await call(path, { phone, code }, { ...client, phone: '+79000000011' })).status, 400)
    }
    assert.equal(queued.mock.callCount(), 0)
  } finally {
    await payload.destroy()
  }
})

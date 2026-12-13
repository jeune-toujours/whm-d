import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PayloadRequest } from 'payload'
import { quoteOrder } from '../src/ordering'
import { authEndpoints } from '../src/otp'
import { requirePublishedDocuments, siteSettings } from '../src/site-settings'

const warehouseID = '63c70b40-d60d-43e8-a3df-595b28377af2'
const tariffID = '65039ced-105e-4f20-ab67-4517f421e82e'
const baseInput = { items: [{ tariffID, quantity: 2 }], fulfillment: 'courier', service: 'self', warehouseID, address: 'Москва, Тверская, 18' }

test('public production preview blocks both OTP entry points before reading the request body', async ({ mock }) => {
  const origin = 'https://hivebox.pro'
  mock.property(process, 'env', { APP_ENV: 'production', APP_URL: origin, NODE_ENV: 'test' })
  const readBody = mock.fn()
  const req = { headers: new Headers({ origin, 'content-type': 'application/json' }), json: readBody } as unknown as PayloadRequest

  for (const path of ['/auth/request-otp', '/auth/verify-otp']) {
    const route = authEndpoints.find(endpoint => endpoint.path === path)
    assert.ok(route)
    const response = await route.handler(req)
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, 'DOCUMENTS_NOT_CONFIGURED')
  }
  assert.equal(readBody.mock.callCount(), 0)
})

test('the private pilot opens production account access before publishing documents', async ({ mock }) => {
  const origin = 'https://hivebox.pro'
  mock.property(process, 'env', { APP_ENV: 'production', APP_URL: origin, NODE_ENV: 'test', WHM_PRIVATE_PILOT: 'true' })
  assert.equal(siteSettings().privatePilot, true)
  assert.deepEqual(requirePublishedDocuments(), {})

  const readBody = mock.fn(async () => null)
  const req = { headers: new Headers({ origin, 'content-type': 'application/json' }), json: readBody } as unknown as PayloadRequest
  for (const path of ['/auth/request-otp', '/auth/verify-otp']) {
    const route = authEndpoints.find(endpoint => endpoint.path === path)
    assert.ok(route)
    const response = await route.handler(req)
    assert.equal(response.status, 400)
  }
  assert.equal(readBody.mock.callCount(), 2)
})

test('production quotes use real tariffs, a verified contact and no promised courier appointment', async ({ mock }) => {
  mock.property(process, 'env', {
    ...process.env,
    APP_ENV: 'production',
    PUBLIC_USER_AGREEMENT_URL: 'https://whm.invalid/user',
    PUBLIC_PRIVACY_POLICY_URL: 'https://whm.invalid/privacy',
    PUBLIC_SERVICE_AGREEMENT_URL: 'https://whm.invalid/service',
  })
  let testOnly = false
  const req = {
    user: { id: 'customer', phone: '+79000000011' },
    payload: {
      find: async ({ collection }: { collection: string }) => ({ docs: collection === 'warehouses' ? [{ id: warehouseID, name: 'Основной', address: 'Адрес склада' }] : [] }),
      findByID: async () => ({ id: tariffID, name: 'Хранение', active: true, kind: 'storage', itemType: 'box', monthlyPrice: 124, testOnly }),
    },
  } as unknown as PayloadRequest

  const quote = await quoteOrder(req, 'intake', { ...baseInput, phone: '+79000000099', date: '2099-12-01', slot: '09:00–11:00' })
  assert.equal(quote.simulation, false)
  assert.equal(quote.logistics.phone, '+79000000011')
  assert.equal(quote.logistics.visitAt, null)
  assert.equal(quote.logistics.slot, '')
  assert.equal(quote.monthly, 248)
  assert.equal(quote.once, 0)
  assert.equal(quote.documents?.['privacy-policy'], 'https://whm.invalid/privacy')

  testOnly = true
  await assert.rejects(quoteOrder(req, 'intake', baseInput), /Тариф хранения недоступен/)
  testOnly = false
  await assert.rejects(quoteOrder(req, 'intake', { ...baseInput, options: ['photos'] }), /Услуга недоступна/)
  delete process.env.PUBLIC_PRIVACY_POLICY_URL
  await assert.rejects(quoteOrder(req, 'intake', baseInput), /после публикации документов/)
})

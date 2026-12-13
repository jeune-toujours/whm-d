import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { paymentEndpoints } from '../src/payments'
import { workflowEndpoints } from '../src/workflows'
import type { User } from '../src/payload-types'

test('production intake reaches the warehouse without a payment and can be returned', { timeout: 120_000 }, async ({ mock }) => {
  const origin = process.env.APP_URL || 'http://localhost:3000'
  mock.property(process, 'env', {
    ...process.env,
    APP_ENV: 'production',
    SIMULATE_INTEGRATIONS: 'false',
    PUBLIC_USER_AGREEMENT_URL: 'https://whm.invalid/user',
    PUBLIC_PRIVACY_POLICY_URL: 'https://whm.invalid/privacy',
    PUBLIC_SERVICE_AGREEMENT_URL: 'https://whm.invalid/service',
  })
  const payload = await getPayload({ config, cron: false })
  const prefix = 'production-' + randomUUID()
  try {
    const user = await payload.create({ collection: 'users', overrideAccess: true, context: { otpRegistration: true }, data: {
      role: 'client', active: true, email: `${prefix}@client.invalid`, password: randomBytes(32).toString('hex'),
      phone: '+79000000011',
    } })
    const staff = await payload.create({ collection: 'users', overrideAccess: true, context: { bootstrapAdmin: true }, data: {
      role: 'admin', active: true, email: `admin-${prefix}@test.invalid`, password: randomBytes(32).toString('hex'),
    } })
    const warehouse = await payload.create({ collection: 'warehouses', data: { name: prefix, address: 'Москва, Тверская, 18', active: true } })
    const cell = await payload.create({ collection: 'cells', data: { name: prefix, barcode: prefix, warehouse: warehouse.id, capacity: 2, active: true } })
    const tariff = await payload.create({ collection: 'tariffs', data: {
      name: prefix, code: prefix, kind: 'storage', itemType: 'item', monthlyPrice: 124, active: true, testOnly: false, itemLimit: 1,
    } })
    async function call(path: string, actor: User, data: unknown, routeParams?: Record<string, string>, operationKey = randomUUID()) {
      const endpoint = [...workflowEndpoints, ...paymentEndpoints].find(entry => entry.path === path && entry.method === 'post')
      assert.ok(endpoint)
      const headers = new Headers({ Origin: origin, 'Content-Type': 'application/json', 'Idempotency-Key': operationKey })
      const req = await createLocalReq({ user: { ...actor, collection: 'users' }, req: { headers, routeParams, json: async () => data } }, payload)
      const response = await endpoint.handler(req)
      return { status: response.status, data: await response.json() }
    }

    const input = { items: [{ tariffID: tariff.id, quantity: 1 }], warehouseID: warehouse.id, fulfillment: 'pickup', service: 'self', consent: true }
    const quote = await call('/v1/intake/quote', user, input)
    assert.equal(quote.status, 200, JSON.stringify(quote.data))
    assert.equal((await call('/v1/checkouts', user, { kind: 'intake', input, quoteHash: quote.data.quote.hash })).status, 503)
    assert.equal((await call('/v1/intake', user, input)).status, 409)
    const key = randomUUID(), confirmed = { ...input, quoteHash: quote.data.quote.hash }
    const intake = await call('/v1/intake', user, confirmed, undefined, key)
    assert.equal(intake.status, 200, JSON.stringify(intake.data))
    assert.equal(intake.data.order.paymentID, '')
    assert.equal((await call('/v1/intake', user, confirmed, undefined, key)).data.order.id, intake.data.order.id)

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQ1sAAAAASUVORK5CYII=', 'base64')
    const mediaReq = await createLocalReq({ user: { ...staff, collection: 'users' } }, payload)
    const photo = await payload.create({ collection: 'media', req: mediaReq, data: { owner: user.id, purpose: 'intake' }, file: { name: `${prefix}.png`, mimetype: 'image/png', data: png, size: png.length } })
    const itemID = intake.data.order.items[0].id, orderID = intake.data.order.id
    const received = await call('/v1/warehouse/orders/:id/receive', staff, { itemID, barcode: prefix, evidence: [photo.id] }, { id: orderID })
    assert.equal(received.status, 200, JSON.stringify(received.data))
    const placed = await call('/v1/warehouse/place', staff, { itemID, orderID, cellID: cell.id, barcode: prefix, cellBarcode: prefix })
    assert.equal(placed.status, 200, JSON.stringify(placed.data))
    const returnInput = { itemIDs: [itemID], fulfillment: 'courier', address: 'Москва, Тверская, 18', consent: true }
    const returnQuote = await call('/v1/returns/quote', user, returnInput)
    assert.equal(returnQuote.status, 200, JSON.stringify(returnQuote.data))
    assert.equal(returnQuote.data.quote.logistics.warehouse.id, warehouse.id)
    const returned = await call('/v1/returns', user, { ...returnInput, quoteHash: returnQuote.data.quote.hash })
    assert.equal(returned.status, 200, JSON.stringify(returned.data))
    assert.equal((await payload.findByID({ collection: 'storage-items', id: itemID })).status, 'reserved')
    assert.equal((await payload.count({ collection: 'payments', where: { owner: { equals: user.id } } })).totalDocs, 0)
  } finally { await payload.destroy() }
})

import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createLocalReq, getPayload } from 'payload'
import config from '../src/payload.config'
import { paymentEndpoints } from '../src/payments'
import { workflowEndpoints } from '../src/workflows'
import { checkoutConfiguration } from '../src/ordering'
import type { User } from '../src/payload-types'

test('manual pilot and public alpha wizard both reach the warehouse and can be returned', { timeout: 120_000 }, async ({ mock }) => {
  const origin = process.env.APP_URL || 'http://localhost:3000'
  mock.property(process, 'env', {
    ...process.env,
    APP_ENV: 'production',
    SIMULATE_INTEGRATIONS: 'false',
    WHM_PRIVATE_PILOT: 'true',
    PUBLIC_USER_AGREEMENT_URL: '',
    PUBLIC_PRIVACY_POLICY_URL: '',
    PUBLIC_SERVICE_AGREEMENT_URL: '',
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

    process.env.WHM_PRIVATE_PILOT = 'false'
    process.env.WHM_PUBLIC_ALPHA = 'true'
    process.env.WHM_ALPHA_WAREHOUSE_ID = warehouse.id
    assert.equal((await call('/v1/intake/quote', user, input)).data.code, 'DOCUMENTS_NOT_CONFIGURED')
    process.env.PUBLIC_PRIVACY_POLICY_URL = 'https://whm.invalid/privacy'
    const other = await payload.create({ collection: 'warehouses', data: { name: prefix + '-other', address: 'Другой склад', active: true } })
    const clientReq = await createLocalReq({ user: { ...user, collection: 'users' } }, payload)
    const wizard = await checkoutConfiguration(clientReq)
    assert.deepEqual(wizard.warehouses.map(w => w.id), [warehouse.id])
    assert.equal(wizard.dates.length, 14)
    assert.equal(wizard.slots.length, 6)
    assert.deepEqual(wizard.options.map(o => o.id), ['photos', 'inventory', 'materials'])
    assert.equal((await call('/v1/intake/quote', user, { ...input, warehouseID: other.id })).status, 400)
    const courier = { ...input, fulfillment: 'courier', service: 'turnkey', phone: user.phone,
      address: 'Москва, Тверская, 18', date: wizard.dates[0].id, slot: wizard.slots[1],
      options: ['photos', 'materials'], insuranceValue: 50000 }
    assert.equal((await call('/v1/intake/quote', user, { ...courier, slot: '' })).status, 400)
    const alphaQuote = await call('/v1/intake/quote', user, courier)
    assert.equal(alphaQuote.status, 200, JSON.stringify(alphaQuote.data))
    assert.equal(alphaQuote.data.quote.publicAlpha, true)
    assert.equal(alphaQuote.data.quote.simulation, true)
    assert.equal(alphaQuote.data.quote.monthly, 124 + 290)
    assert.equal(alphaQuote.data.quote.once, 1490 + 390 + 990)
    assert.equal(alphaQuote.data.quote.logistics.slot, courier.slot)
    assert.equal(alphaQuote.data.quote.logistics.warehouse.id, warehouse.id)
    assert.equal((await call('/v1/intake', user, { ...courier, quoteHash: alphaQuote.data.quote.hash })).status, 409)
    assert.equal((await call('/v1/payment-method/simulate', user, {})).status, 200)
    assert.equal((await call('/v1/payments', user, { tariffID: tariff.id })).status, 503)
    const checkout = await call('/v1/checkouts', user, { kind: 'intake', input: courier, quoteHash: alphaQuote.data.quote.hash })
    assert.equal(checkout.status, 200, JSON.stringify(checkout.data))
    assert.equal(checkout.data.payment.provider, 'simulation')
    const params = { id: checkout.data.payment.id }
    const declined = await call('/v1/payments/:id/simulate', user, { result: 'failed' }, params)
    assert.equal(declined.data.payment.status, 'failed')
    const paid = await call('/v1/payments/:id/simulate', user, { result: 'paid' }, params)
    assert.equal(paid.status, 200, JSON.stringify(paid.data))
    assert.equal(paid.data.payment.status, 'paid')
    assert.equal(paid.data.order.status, 'created')
    const alphaOrder = await payload.findByID({ collection: 'orders', id: paid.data.order.id })
    assert.equal((alphaOrder.details as { publicAlpha?: boolean }).publicAlpha, true)
    assert.equal((await call('/v1/payments/:id/simulate', user, { result: 'paid' }, params)).data.payment.orderID, alphaOrder.id)
    const alphaItem = paid.data.order.items[0].id
    const scan = { itemID: alphaItem, barcode: prefix + '-alpha', evidence: [photo.id] }
    assert.equal((await call('/v1/warehouse/orders/:id/receive', staff, scan, { id: alphaOrder.id })).status, 200)
    const placement = { ...scan, orderID: alphaOrder.id, cellID: cell.id, cellBarcode: prefix }
    assert.equal((await call('/v1/warehouse/place', staff, placement)).status, 200)
    const delivery = { ...returnInput, itemIDs: [alphaItem], date: courier.date, slot: courier.slot, phone: user.phone }
    const pickup = await call('/v1/returns/quote', user, { ...delivery, fulfillment: 'pickup' })
    assert.equal(pickup.data.quote.amount, 0)
    const quoteBack = await call('/v1/returns/quote', user, delivery)
    assert.equal(quoteBack.data.quote.amount, 1490)
    const checkoutBack = await call('/v1/checkouts', user, { kind: 'return', input: delivery, quoteHash: quoteBack.data.quote.hash })
    assert.equal(checkoutBack.status, 200)
    const returnParams = { id: checkoutBack.data.payment.id }
    assert.equal((await call('/v1/payments/:id/simulate', user, { result: 'failed' }, returnParams)).status, 200)
    assert.equal((await payload.findByID({ collection: 'storage-items', id: alphaItem })).status, 'stored')
    const result = await call('/v1/payments/:id/simulate', user, { result: 'paid' }, returnParams)
    assert.equal(result.status, 200, JSON.stringify(result.data))
    assert.equal(result.data.order.publicAlpha, true)
    assert.equal((await payload.findByID({ collection: 'storage-items', id: alphaItem })).status, 'reserved')
  } finally { await payload.destroy() }
})

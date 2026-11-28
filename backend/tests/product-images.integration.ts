import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import slots from '../src/product-assets/slots.json'

const base = process.env.APP_URL || 'http://localhost:3000'
const headers = { Origin: base }
const file = (slot: string) => readFile(new URL(`../src/product-assets/${slot}.webp`, import.meta.url))

async function assignedImages() {
  const response = await fetch(`${base}/api/v1/product-images`, { headers })
  assert.equal(response.status, 200)
  const { images } = await response.json()
  return images
}

test('assigned illustrations are public, office uploads replace the image used on the screen', async () => {
  const originals = await assignedImages()
  assert.deepEqual(Object.keys(originals).sort(), slots.map(({ slot }) => slot).sort())
  const slot = 'onboarding-pickup'
  const response = await fetch(new URL(originals[slot].url, base))
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') || '', /^image\/webp/)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), await file(slot))

  const lookup = await fetch(`${base}/api/product-images?where[slot][equals]=${slot}`, { headers })
  assert.equal(lookup.status, 200)
  const { docs: [record] } = await lookup.json()
  assert.ok(record.id)
  const endpoint = `${base}/api/product-images/${record.id}`
  const blocked = await fetch(endpoint, { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(blocked.status, 403)

  const login = await fetch(`${base}/api/users/login`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.BOOTSTRAP_ADMIN_EMAIL, password: process.env.BOOTSTRAP_ADMIN_PASSWORD }) })
  assert.equal(login.status, 200)
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('payload-token='))!.split(';')[0]
  async function replace(source: string) {
    const body = new FormData()
    body.set('_payload', '{}')
    body.set('file', new Blob([await file(source)], { type: 'image/webp' }), `${source}.webp`)
    const result = await fetch(endpoint, { method: 'PATCH', headers: { ...headers, Cookie: cookie }, body })
    assert.equal(result.status, 200)
  }

  await replace('item-other')
  try {
    const { [slot]: updated } = await assignedImages()
    assert.notEqual(updated.url, originals[slot].url)
    assert.equal(updated.width, 1254)
    assert.deepEqual(Buffer.from(await (await fetch(new URL(updated.url, base))).arrayBuffer()), await file('item-other'))
  } finally {
    await replace(slot)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import slots from '../src/product-assets/slots.json'

const base = process.env.APP_URL || 'http://localhost:3000'
const headers = { Origin: base }
const file = (slot: string) => readFile(new URL(`../src/product-assets/${slot}.webp`, import.meta.url))
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function request(path: string, options: RequestInit = {}) {
  const url = new URL(path, base)
  try {
    return await fetch(url, { ...options, signal: AbortSignal.timeout(12_000) })
  } catch (cause) {
    throw new Error(`Illustrations test request failed: ${options.method || 'GET'} ${url.pathname}`, { cause })
  }
}

async function assignedImages() {
  const response = await request('/api/v1/product-images', { headers })
  assert.equal(response.status, 200)
  const { images } = await response.json()
  return images
}

test('assigned illustrations are public, office uploads replace the image used on the screen', { timeout: 90_000 }, async () => {
  const originals = await assignedImages()
  assert.deepEqual(Object.keys(originals).sort(), slots.map(({ slot }) => slot).sort())
  const slot = 'onboarding-pickup'
  const response = await request(originals[slot].url, { redirect: 'manual' })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type') || '', /^image\/webp/)
  assert.match(response.headers.get('cache-control') || '', /public, max-age=300/)
  const etag = response.headers.get('etag')
  assert.ok(etag)
  const original = Buffer.from(await response.arrayBuffer())
  const unchanged = await request(originals[slot].url, { headers: { 'If-None-Match': etag }, redirect: 'manual' })
  assert.equal(unchanged.status, 304)
  const originalSize = await sharp(original).metadata()
  assert.equal(originalSize.width, originals[slot].width)
  assert.equal(originalSize.height, originals[slot].height)

  const lookup = await request(`/api/product-images?where[slot][equals]=${slot}`, { headers })
  assert.equal(lookup.status, 200)
  const { docs: [record] } = await lookup.json()
  assert.ok(record.id)
  const endpoint = `/api/product-images/${record.id}`
  const blocked = await request(endpoint, { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal(blocked.status, 403)

  const login = await request('/api/users/login', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.BOOTSTRAP_ADMIN_EMAIL, password: process.env.BOOTSTRAP_ADMIN_PASSWORD }) })
  assert.equal(login.status, 200)
  const cookie = login.headers.getSetCookie().find(value => value.startsWith('payload-token='))!.split(';')[0]
  async function replace(source: string) {
    const body = new FormData()
    body.set('_payload', '{}')
    body.set('file', new Blob([await file(source)], { type: 'image/webp' }), `${source}.webp`)
    const result = await request(endpoint, { method: 'PATCH', headers: { ...headers, Cookie: cookie }, body })
    assert.equal(result.status, 200)
  }

  await replace('item-other')
  try {
    const { [slot]: updated } = await assignedImages()
    assert.notEqual(updated.url, originals[slot].url)
    assert.equal(updated.width, 1254)
    const replacement = await request(updated.url)
    assert.equal(replacement.status, 200)
    const replaced = Buffer.from(await replacement.arrayBuffer())
    const replacementSize = await sharp(replaced).metadata()
    assert.equal(replacementSize.width, updated.width)
    assert.equal(replacementSize.height, updated.height)
    assert.notEqual(digest(replaced), digest(original), 'Replacement image served from S3')
  } finally {
    await replace(slot)
  }
})

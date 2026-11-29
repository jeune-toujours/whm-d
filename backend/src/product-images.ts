import type { CollectionConfig, Payload } from 'payload'
import { fileURLToPath } from 'node:url'
import { office, never } from './access'
import { audit } from './audit'
import { endpoint, json } from './http'
import type { ProductImage } from './payload-types'
import slots from './product-assets/slots.json'

export const productImages: CollectionConfig = {
  slug: 'product-images',
  labels: { singular: 'Иллюстрация продукта', plural: 'Иллюстрации продукта' },
  admin: {
    group: 'Контент', useAsTitle: 'slot', defaultColumns: ['slot', 'filename', 'updatedAt'],
    description: 'Откройте нужное место в интерфейсе, замените файл и сохраните. Поддерживаются WebP, AVIF, JPEG и PNG.',
  },
  access: { create: office, read: () => true, update: office, delete: never },
  lockDocuments: false,
  upload: {
    bulkUpload: false, crop: false, focalPoint: false, pasteURL: false, mimeTypes: ['image/webp', 'image/avif', 'image/jpeg', 'image/png'],
    modifyResponseHeaders: ({ headers }) => {
      headers.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=86400')
      return headers
    },
  },
  hooks: { afterChange: [audit] },
  fields: [
    {
      name: 'slot', label: 'Место в интерфейсе', type: 'select', required: true, unique: true,
      options: slots.map(({ label, slot }) => ({ label, value: slot })), access: { update: () => false },
    },
  ],
}

// Called under the deployment advisory lock. Reapply missing records without replacing CMS edits.
export async function seedProductImages(payload: Payload) {
  const { docs } = await payload.find({ collection: 'product-images', pagination: false, select: { slot: true } })
  const installed = new Set<string>(docs.map(doc => doc.slot))
  for (const { slot } of slots) {
    if (installed.has(slot)) continue
    await payload.create({
      collection: 'product-images', data: { slot: slot as ProductImage['slot'] },
      filePath: fileURLToPath(new URL(`./product-assets/${slot}.webp`, import.meta.url)),
    })
  }
}

export const productImagesEndpoint = endpoint('/v1/product-images', 'get', async req => {
  const { docs } = await req.payload.find({
    collection: 'product-images', req, overrideAccess: false, pagination: false, depth: 0,
    select: { slot: true, filename: true, width: true, height: true, updatedAt: true },
  })
  const images = Object.fromEntries(docs.filter(doc => doc.filename && doc.width && doc.height).map(doc => [doc.slot, {
    url: `/api/product-images/file/${encodeURIComponent(doc.filename!)}?v=${encodeURIComponent(doc.updatedAt)}`,
    width: doc.width, height: doc.height,
  }]))
  return json({ ok: true, images }, 200, { 'Cache-Control': 'public, max-age=30' })
})

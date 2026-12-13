import type { Payload } from 'payload'

export async function bootstrapAdmin(payload: Payload, email?: string, password?: string) {
  if (!email || !password || password.length < 16) throw new Error('Set BOOTSTRAP_ADMIN_EMAIL and a unique BOOTSTRAP_ADMIN_PASSWORD of at least 16 characters')
  const existing = (await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1, overrideAccess: true, depth: 0 })).docs[0]
  if (existing) {
    if (existing.role !== 'admin' || existing.active === false) throw new Error('The bootstrap address already belongs to an account without active administrator access')
    return false
  }
  await payload.create({ collection: 'users', overrideAccess: true, context: { bootstrapAdmin: true }, data: { email, password, role: 'admin', active: true, firstName: 'Администратор' } })
  return true
}

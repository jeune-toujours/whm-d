import { getPayload } from 'payload'
import config from './payload.config'
import { bootstrapAdmin } from './bootstrap-admin'
const payload = await getPayload({ config })
const created = await bootstrapAdmin(payload, process.env.BOOTSTRAP_ADMIN_EMAIL, process.env.BOOTSTRAP_ADMIN_PASSWORD)
console.log(created ? 'Administrator created. Remove bootstrap password from runtime environment.' : 'Administrator already exists. Credentials were not changed.')
await payload.destroy()
process.exit(0)

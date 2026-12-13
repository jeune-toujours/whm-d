import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { getPayload, createLocalReq, jwtSign, type Payload } from 'payload'
import { addSessionToUser, generatePayloadCookie } from 'payload/shared'
import config from '../src/payload.config'

const base = process.env.APP_URL || 'http://localhost:3000'
const suffix = randomUUID()
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQ1sAAAAASUVORK5CYII=', 'base64')
const pdf = (() => {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>']
  let content = '%PDF-1.4\n'; const offsets = [0]
  objects.forEach((object,index) => { offsets.push(Buffer.byteLength(content)); content += `${index+1} 0 obj\n${object}\nendobj\n` })
  const xref = Buffer.byteLength(content)
  content += `xref\n0 4\n0000000000 65535 f \n${offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n \n`).join('')}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(content)
})()
async function session(payload: Payload, user: any) {
  const req = await createLocalReq({ user: { ...user, collection: 'users' } }, payload), cfg = payload.collections.users.config
  const { sid } = await addSessionToUser({ collectionConfig: cfg, payload, req, user: { ...user, collection: 'users' } })
  const { token } = await jwtSign({ fieldsToSign: { id:user.id, collection:'users', sid }, secret:payload.secret, tokenExpiration:3600 })
  return generatePayloadCookie({ collectionAuthConfig:cfg.auth, cookiePrefix:user.role === 'client' ? 'whm-client' : payload.config.cookiePrefix, token }).split(';')[0]
}
async function request(path: string, cookie: string, data?: unknown, key?: string, method = 'POST') {
  const response = await fetch(`${base}/api${path}`, { method:data === undefined ? 'GET' : method, headers:{ Origin:base, Cookie:cookie, 'Content-Type':'application/json', ...(cookie.startsWith('whm-client-token=') ? { 'X-WHM-Client':'1' } : {}), ...(key ? { 'Idempotency-Key':key } : {}) }, body:data === undefined ? undefined : JSON.stringify(data), signal:AbortSignal.timeout(20000) })
  return { status:response.status, data:await response.json() }
}
async function upload(cookie: string, owner: string, purpose: string, document = false) {
  const form = new FormData(); form.set('_payload', JSON.stringify({ owner, purpose })); form.set('file', new Blob([document ? pdf : png], { type:document ? 'application/pdf' : 'image/png' }), `integration-${suffix}-${purpose}.${document ? 'pdf' : 'png'}`)
  const r = await fetch(`${base}/api/media`, { method:'POST', headers:{ Cookie:cookie, Origin:base, ...(cookie.startsWith('whm-client-token=') ? { 'X-WHM-Client':'1' } : {}) }, body:form })
  const data = await r.json(); assert.equal(r.status, 201, `Upload ${purpose}: ${data.errors?.[0]?.message || data.message || ''}`)
  return data.doc.id as string
}
test('persistent intake, payments, media, four warehouse stages, ownership, capacity and support', { timeout:180000 }, async () => {
  const payload = await getPayload({ config })
  try {
    const admin = await payload.create({ collection:'users', overrideAccess:true, context:{ bootstrapAdmin:true }, data:{ email:`admin-${suffix}@test.invalid`, password:randomBytes(32).toString('hex'), role:'admin', active:true } })
    const adminReq = await createLocalReq({ user:{ ...admin, collection:'users' } }, payload)
    const warehouse = await payload.create({ collection:'users', req:adminReq, overrideAccess:true, data:{ email:`warehouse-${suffix}@test.invalid`, password:randomBytes(32).toString('hex'), role:'warehouse', active:true } })
    const client = await payload.create({ collection:'users', overrideAccess:true, context:{ otpRegistration:true }, data:{ email:`client-${suffix}@test.invalid`, password:randomBytes(32).toString('hex'), role:'client', active:true } })
    const other = await payload.create({ collection:'users', overrideAccess:true, context:{ otpRegistration:true }, data:{ email:`other-${suffix}@test.invalid`, password:randomBytes(32).toString('hex'), role:'client', active:true } })
    const [a, w, c, o] = await Promise.all([session(payload, admin), session(payload, warehouse), session(payload, client), session(payload, other)])
    const tariff = await payload.create({ collection:'tariffs', req:adminReq, overrideAccess:true, data:{ code:`test-${suffix}`, name:'Test box', kind:'storage', itemType:'box', testOnly:true, monthlyPrice:640, itemLimit:1, active:true } })
    const wh = await payload.create({ collection:'warehouses', overrideAccess:true, data:{ name:`Test ${suffix}`, active:true } })
    const cell = await payload.create({ collection:'cells', overrideAccess:true, data:{ name:`Test capacity ${suffix}`, warehouse:wh.id, barcode:`CELL-${suffix}`, capacity:1, active:true } })
    const configuration = (await request('/v1/checkout-config',c)).data.config;
    const schedule = { date:configuration.dates[0].id,slot:configuration.slots[0],consent:true };
    const orderData = { service:'self',consent:true,items:[{ tariffID:tariff.id, quantity:2, description:'Test inventory', price:1 }], fulfillment:'pickup', amount:1 }
    const faq = { question: 'Как проверить FAQ?', answer: 'Ответ для проверки публикации.', position: 1, published: false }
    assert.equal((await request('/faqs', w, faq)).status, 403)
    assert.equal((await request('/faqs', c, faq)).status, 403)
    const draftFaq = await request('/faqs', a, faq)
    assert.equal(draftFaq.status, 201)
    const faqID = draftFaq.data.doc.id
    assert.ok(!(await request('/v1/faq', c)).data.questions.some((entry: any) => entry.id === faqID))
    assert.equal((await request('/faqs/' + faqID, a, { published: true, answer: 'Обновлённый ответ.' }, undefined, 'PATCH')).status, 200)
    assert.deepEqual((await request('/v1/faq', c)).data.questions[0], {
      id: faqID, question: faq.question, answer: 'Обновлённый ответ.',
    })

    const archiveOrder = await request('/v1/intake', c, { ...orderData, items: [{ ...orderData.items[0], quantity: 1 }] }, suffix + '-archive')
    assert.equal(archiveOrder.status, 200)
    const archivedOrder = archiveOrder.data.order
    const archiveURL = '/v1/warehouse/orders/' + archivedOrder.id + '/archive-item'
    const archiveBody = { itemID: archivedOrder.items[0].id, reason: 'Клиент не привёз коробку' }
    assert.equal((await request(archiveURL, c, archiveBody)).status, 403)
    assert.equal((await request(archiveURL, w, { ...archiveBody, reason: ' ' })).status, 400)
    const archiveResults = await Promise.all([request(archiveURL, w, archiveBody), request(archiveURL, w, archiveBody)])
    assert.deepEqual(archiveResults.map(result => result.status), [200, 200])
    const archivedItem = await payload.findByID({ collection: 'storage-items', id: archiveBody.itemID, overrideAccess: true, depth: 0 })
    assert.equal(archivedItem.status, 'archived')
    assert.equal(archivedItem.archiveReason, archiveBody.reason)
    assert.equal((await request('/v1/orders/' + archivedOrder.id, c)).data.order.backendStatus, 'cancelled')

    const manualCourier={...orderData,...schedule,fulfillment:'courier',address:'  Садовническая  набережная 1  ',phone:'8 (999) 000-00-01'}
    const manualQuote=await request('/v1/intake/quote',c,manualCourier)
    assert.equal(manualQuote.status,200);assert.equal(manualQuote.data.quote.logistics.address,'Садовническая набережная 1');assert.equal(manualQuote.data.quote.logistics.phone,'+79990000001')
    for(const address of ['', 'Дом 1', 'химки,  ленинградское шоссе, 5']) assert.equal((await request('/v1/intake/quote',c,{...manualCourier,address})).status,400)
    const requests = await Promise.all([request('/v1/intake',c,orderData,suffix), request('/v1/intake',c,orderData,suffix)])
    assert.deepEqual(requests.map(r => r.status), [200,200]); assert.equal(requests[0].data.order.id, requests[1].data.order.id)
    const order = requests[0].data.order, itemID = order.items[0].id, secondID = order.items[1].id
    assert.equal((await payload.count({ collection:'storage-items', where:{ owner:{ equals:client.id } }, overrideAccess:true })).totalDocs, 3, 'Retry does not create extra items')
    assert.equal((await request('/v1/intake',c,{ ...orderData, fulfillment:'courier', address:'changed' },suffix)).status,409,'Key cannot be reused with different payload')
    assert.equal((await request(`/v1/orders/${order.id}`,o)).status,404)
    assert.equal((await request(`/v1/orders/${order.id}/cancel`,o,{})).status,404)
    assert.equal((await request('/v1/warehouse',c)).status,403)
    assert.ok([403,404].includes((await request('/payments',w)).status),'Warehouse cannot read finance')
    assert.ok([403,404].includes((await request('/payload-jobs',c)).status),'Clients cannot read SMS jobs')
    const p = await request('/v1/payments',c,{ orderID:order.id, amount:1 }); assert.equal(p.status,200); assert.equal(p.data.payment.amount,1280)
    const paymentID = p.data.payment.id
    assert.equal((await request('/v1/payments',c,{ orderID:order.id })).data.payment.id,paymentID)
    assert.equal((await request(`/v1/payments/${paymentID}/simulate`,o,{ result:'paid' })).status,404)
    assert.equal((await request(`/v1/payments/${paymentID}/simulate`,c,{ result:'failed' })).data.payment.status,'failed')
    assert.equal((await request(`/v1/payments/${paymentID}/simulate`,c,{ result:'paid' })).data.payment.status,'paid')
    assert.equal((await request(`/v1/payments/${paymentID}/simulate`,c,{ result:'failed' })).data.payment.status,'paid','Late failure cannot overwrite paid')
    assert.equal((await request(`/v1/payments/${paymentID}/receipt`,c)).status,200)
    const intakeMedia = await upload(w,client.id,'intake')
    assert.ok([403,404].includes((await request(`/media/${intakeMedia}`,o)).status),'S3 metadata remains private')
    const receive = { itemID, barcode:`ITEM-${suffix}`, contents:'Books\nClothes', evidence:[intakeMedia] }
    assert.equal((await request(`/v1/warehouse/orders/${order.id}/receive`,w,receive)).status,400,'Box needs a seal')
    assert.equal((await request(`/v1/warehouse/orders/${order.id}/receive`,w,{ ...receive, seal:'TEST-SEAL' })).status,400,'Box needs a separate seal photo')
    const sealPhoto = await upload(w,client.id,'intake'), foreignPhoto = await upload(w,other.id,'intake'), returnPhoto = await upload(w,client.id,'return'), document = await upload(w,client.id,'intake',true)
    for (const photo of [foreignPhoto,returnPhoto,document]) assert.equal((await request(`/v1/warehouse/orders/${order.id}/receive`,w,{ ...receive,seal:'TEST-SEAL',sealPhoto:photo })).status,400,'Seal photo must be an intake image belonging to this client')
    assert.equal((await request(`/v1/warehouse/orders/${order.id}/receive`,w,{ ...receive,sealPhoto })).status,400,'Seal photo also requires its number')
    assert.equal((await request(`/v1/warehouse/orders/${order.id}/receive`,w,{ ...receive, seal:'TEST-SEAL',sealPhoto })).status,200)
    const receivedItem = (await request('/v1/dashboard',c)).data.units.find((item:any)=>item.id===itemID)
    assert.equal(receivedItem.sealPhoto.id,sealPhoto); assert.ok(receivedItem.sealPhoto.url)
    assert.ok([403,404].includes((await request(`/media/${sealPhoto}`,o)).status),'Seal photo metadata remains private to its owner')
    assert.equal((await request('/v1/warehouse/place',w,{ orderID:order.id,itemID,cellID:cell.id,barcode:receive.barcode,cellBarcode:cell.barcode })).status,409,'Whole intake must be received before placement')
    assert.equal((await request(`/v1/warehouse/orders/${order.id}/receive`,w,{ ...receive,itemID:secondID,barcode:`ITEM2-${suffix}`,seal:'TEST-SEAL2',sealPhoto })).status,200)
    assert.equal((await request(`/v1/orders/${order.id}`,c)).data.order.backendStatus,'received','All received items advance intake to placement')
    assert.equal((await request(`/storage-items/${itemID}`,w,{ status:'returned' },undefined,'PATCH')).status,403,'Native CRUD cannot bypass workflow')
    assert.equal((await request(`/storage-items/${itemID}`,w,{ sealPhoto:foreignPhoto },undefined,'PATCH')).status,403,'Native CRUD cannot replace the seal photo outside intake')
    const placement = { orderID:order.id,itemID,cellID:cell.id,barcode:receive.barcode,cellBarcode:cell.barcode }
    assert.equal((await request('/v1/warehouse/place',w,{ ...placement,barcode:'wrong' })).status,400)
    const competing = await Promise.all([request('/v1/warehouse/place',w,placement),request('/v1/warehouse/place',w,{ ...placement,itemID:secondID,barcode:`ITEM2-${suffix}` })])
    assert.deepEqual(competing.map(r => r.status).sort(),[200,409],'Cell capacity holds under concurrent placement')
    const firstPlaced = competing[0].status === 200 ? itemID : secondID, lastID = firstPlaced === itemID ? secondID : itemID
    const partialHome = (await request('/v1/dashboard',c)).data
    assert.equal(partialHome.homeUnits.length,0,'Incomplete intake stays out of home even when one item is stored')
    assert.equal(partialHome.profile.monthlyPrice,640,'Actual stored item remains billable')
    assert.equal((await request('/v1/returns/quote',c,{...schedule,itemIDs:[firstPlaced],fulfillment:'pickup'})).status,409,'Active intake blocks a partially placed item')
    const nextCell = await payload.create({ collection:'cells', overrideAccess:true, data:{ name:`Spare ${suffix}`, warehouse:wh.id, barcode:`SPARE-${suffix}`, capacity:1, active:true } })
    assert.equal((await request('/v1/warehouse/place',w,{ ...placement,itemID:lastID,cellID:nextCell.id,cellBarcode:nextCell.barcode,barcode:lastID === itemID ? receive.barcode : `ITEM2-${suffix}` })).status,200)
    assert.equal((await request(`/v1/orders/${order.id}`,c)).data.order.backendStatus,'completed')
    const historic = (await request(`/v1/history/${order.id}`,c)).data.order;
    assert.equal(historic.items.length,2); assert.equal(historic.financial.paid,1280);
    assert.equal((await request(`/v1/history/${order.id}`,o)).status,404);
    await payload.update({collection:'storage-items',id:firstPlaced,overrideAccess:true,data:{title:'Renamed after completion'}});
    assert.equal((await request(`/v1/history/${order.id}`,c)).data.order.items.find((i:any)=>i.id === firstPlaced).title,'Test box','History uses operation snapshot');
    const courierInput={...schedule,itemIDs:[firstPlaced],fulfillment:'courier',address:'Садовническая набережная 1',phone:'+79990000001'};
    const quote=(await request('/v1/returns/quote',c,courierInput)).data.quote;
    const proposal=await request('/v1/checkouts',c,{kind:'return',input:courierInput,quoteHash:quote.hash},`${suffix}-proposal`);
    assert.equal(proposal.status,200);assert.equal(proposal.data.payment.amount,1490);
    assert.equal((await request('/v1/returns',c,courierInput,`${suffix}-bypass`)).status,409,'Paid return requires checkout');
    await request(`/v1/payments/${proposal.data.payment.id}/simulate`,c,{result:'failed'});
    assert.equal((await payload.findByID({collection:'storage-items',id:firstPlaced,overrideAccess:true})).status,'stored','Failed payment does not reserve inventory');
    assert.equal((await payload.count({collection:'orders',overrideAccess:true,where:{and:[{owner:{equals:client.id}},{type:{equals:'return'}}]}})).totalDocs,0,'Failed payment creates no return');
    const returns = await Promise.all([request('/v1/returns',c,{ ...schedule,itemIDs:[firstPlaced],fulfillment:'pickup' },`${suffix}-return1`),request('/v1/returns',c,{ ...schedule,itemIDs:[firstPlaced],fulfillment:'pickup' },`${suffix}-return2`)])
    assert.deepEqual(returns.map(r => r.status).sort(),[200,409],'An item cannot enter two concurrent returns')
    const back = returns.find(r => r.status === 200)!.data.order
    assert.equal((await request(`/v1/orders/${back.id}/cancel`,c,{})).status,409,'Even newly created return cannot be cancelled');
    assert.equal((await request(`/v1/payments/${proposal.data.payment.id}/simulate`,c,{result:'paid'})).status,409,'Changed inventory rejects stale checkout');
    const reservedHome=(await request('/v1/dashboard',c)).data;
    assert.equal(reservedHome.homeUnits.length,1);assert.equal(reservedHome.profile.monthlyPrice,1280,'Reservation does not change billing');
    assert.equal((await request(`/v1/warehouse/orders/${back.id}/pick`,w,{ itemID:firstPlaced,barcode:'wrong' })).status,400)
    const correct = firstPlaced === itemID ? receive.barcode : `ITEM2-${suffix}`
    assert.equal((await request(`/v1/warehouse/orders/${back.id}/pick`,w,{ itemID:firstPlaced,barcode:correct })).status,200)
    assert.equal((await request(`/v1/orders/${back.id}/cancel`,c,{})).status,409,'Picked return cannot be cancelled')
    const photo = await upload(w,client.id,'return'), signature = await upload(w,client.id,'signature')
    assert.equal((await request(`/v1/warehouse/orders/${back.id}/complete`,w,{ signature:intakeMedia,evidence:[photo] })).status,400,'Signature purpose is checked')
    assert.equal((await request(`/v1/warehouse/orders/${back.id}/complete`,w,{ signature,evidence:[photo] })).status,200)
    const returned = await payload.findByID({ collection:'storage-items',id:firstPlaced,overrideAccess:true,depth:0 }); assert.equal(returned.status,'returned'); assert.equal(returned.cell,null)
    const report = await request(`/v1/orders/${back.id}/report`,c); assert.equal(report.status,200); assert.equal(report.data.materials.length,2)
    const attachment = await upload(c,other.id,'support')
    assert.ok([403,404].includes((await request(`/media/${attachment}`,w)).status),'Warehouse cannot read support attachments')
    assert.equal((await payload.findByID({ collection:'media',id:attachment,overrideAccess:true,depth:0 })).owner,client.id,'Client upload cannot impersonate an owner')
    const ticket = await request('/v1/support',c,{ type:'incident',orderId:back.id,description:'Test support case',attachments:[attachment] },`${suffix}-support`); assert.equal(ticket.status,200)
    const tid = ticket.data.ticketId
    assert.equal((await request('/v1/support',c,{type:'incident',orderId:back.id,description:'Test support case',attachments:[attachment]},`${suffix}-support`)).data.ticketId,tid);
    const technical=await request('/v1/support',c,{type:'technical',description:'Test app bug'},`${suffix}-technical`);
    assert.equal(technical.status,200);
    assert.ok([403,404].includes((await request(`/support-tickets/${technical.data.ticketId}`,a)).status),'Technical tickets bypass office');
    assert.equal((await request('/v1/warehouse',a)).data.tickets.some((t:any)=>t.id === technical.data.ticketId),false);
    assert.equal((await request(`/support-tickets/${tid}`,a,{ owner:other.id },undefined,'PATCH')).status,403,'Support ownership cannot be reassigned')
    assert.equal((await request(`/v1/support/${tid}/reply`,o,{ text:'forbidden' },`${suffix}-forbidden`)).status,404)
    assert.equal((await request(`/v1/support/${tid}/reply`,w,{ text:'forbidden' },`${suffix}-forbidden`)).status,403)
    assert.equal((await request(`/v1/support/${tid}/reply`,a,{ text:'Сотрудник отвечает клиенту' },`${suffix}-reply`)).status,200)
    const dashboard = await request('/v1/dashboard',c); assert.equal(dashboard.status,200); assert.equal(dashboard.data.tickets.find((t:any) => t.id === tid).messages.length,2)
    for (const closeReason of [undefined, '', '   ']) assert.equal((await request(`/support-tickets/${tid}`,a,{ status:'resolved',closeReason },undefined,'PATCH')).status,400,'Closure requires a nonblank reason')
    assert.equal((await request(`/support-tickets/${tid}`,c,{ status:'resolved',closeReason:'Client cannot close' },undefined,'PATCH')).status,403)
    assert.equal((await request(`/support-tickets/${tid}`,w,{ status:'resolved',closeReason:'Warehouse cannot close' },undefined,'PATCH')).status,403)
    const closeReason = 'Вопрос решён, результат согласован с клиентом.'
    assert.equal((await request(`/support-tickets/${tid}`,a,{ status:'resolved',closeReason },undefined,'PATCH')).status,200)
    assert.equal((await request('/v1/warehouse',a)).data.tickets.find((t:any)=>t.id===tid).closeReason,closeReason,'Staff sees the saved reason')
    const closedTicket = (await request('/v1/dashboard',c)).data.tickets.find((t:any)=>t.id===tid)
    assert.equal(closedTicket.status,'resolved'); assert.equal(closedTicket.closeReason,closeReason,'Client sees the saved closure result')
    assert.equal((await request(`/v1/support/${tid}/reply`,a,{ text:'Reply to closed case' },`${suffix}-closed-reply`)).status,409)
    const courierInput2 = {...schedule,itemIDs:[lastID],fulfillment:'courier',address:configuration.addresses[0].value,phone:'+79990000001'}
    const courierQuote2 = (await request('/v1/returns/quote',c,courierInput2)).data.quote
    const checkout2 = await request('/v1/checkouts',c,{kind:'return',input:courierInput2,quoteHash:courierQuote2.hash},`${suffix}-courier-success`)
    assert.equal(checkout2.status,200)
    const successful = await request(`/v1/payments/${checkout2.data.payment.id}/simulate`,c,{result:'paid'})
    assert.equal(successful.status,200);assert.equal(successful.data.order.items[0].itemStatus,'reserved')
    assert.equal((await request(`/v1/payments/${checkout2.data.payment.id}/simulate`,c,{result:'paid'})).data.payment.orderID,successful.data.order.id,'Successful retry reuses the return')
    assert.ok((await payload.count({ collection:'audit-log',overrideAccess:true,where:{ entityID:{ equals:back.id } } })).totalDocs > 0)
    const plan = await payload.create({ collection:'tariffs', overrideAccess:true, data:{ code:`plan-${suffix}`,name:'Test subscription',kind:'subscription',itemType:'box',testOnly:true,active:true,itemLimit:1,monthlyPrice:900 } })
    const planPayment = await request('/v1/payments',c,{ tariffID:plan.id },`${suffix}-plan`)
    assert.equal(planPayment.status,200)
    assert.equal((await request('/v1/payments',c,{ tariffID:plan.id },`${suffix}-plan`)).data.payment.id,planPayment.data.payment.id)
    assert.equal((await request(`/v1/payments/${planPayment.data.payment.id}/simulate`,c,{ result:'paid' })).status,200)
    assert.equal((await request('/v1/dashboard',c)).data.profile.planId,plan.id)
    assert.equal((await request('/v1/subscription/pause',c,{})).status,409,'Active inventory prevents pause')
    const emptyPlanPayment = await request('/v1/payments',o,{ tariffID:plan.id },`${suffix}-empty-plan`)
    assert.equal((await request(`/v1/payments/${emptyPlanPayment.data.payment.id}/simulate`,o,{ result:'paid' })).status,200)
    assert.equal((await request('/v1/subscription/pause',o,{})).status,200)
    assert.equal((await request('/v1/dashboard',o)).data.profile.subscriptionStatus,'paused')
    assert.equal((await request('/v1/payment-method/simulate',c,{})).status,200)
    assert.equal((await request('/v1/dashboard',c)).data.profile.paymentMethod.last4,'4242')
    const changedPhone = `+7999000${String(1000 + Math.floor(Math.random()*8000))}`
    const phoneChange = await request('/v1/profile/phone/request',o,{ phone:changedPhone })
    assert.equal(phoneChange.status,200)
    const phoneCode = phoneChange.data.simulationCode
    assert.equal((await request('/auth/verify-otp','',{ phone:changedPhone,code:phoneCode })).status,400,'A phone-change challenge cannot log in')
    assert.equal((await request('/v1/profile/phone/confirm',c,{ phone:changedPhone,code:phoneCode })).status,400,'A challenge is bound to its account')
    assert.equal((await request('/v1/profile/phone/confirm',o,{ phone:changedPhone,code:phoneCode })).status,200)
    assert.equal((await request('/me',o)).data.user.phone,changedPhone)
    assert.equal((await request('/v1/profile/phone/confirm',o,{ phone:changedPhone,code:phoneCode })).status,400,'Phone-change code cannot be replayed')
    assert.equal((await request('/v1/profile/phone/request',c,{ phone:changedPhone })).status,409)
    // Cancellation refunds a simulated payment once and releases the expected items.
    const cancelled = (await request('/v1/intake',c,{ ...orderData,...schedule,fulfillment:'courier',address:configuration.addresses[0].value,phone:'+79990000001',items:[{ tariffID:tariff.id,quantity:1 }] },`${suffix}-cancel`)).data.order
    const cp = (await request('/v1/payments',c,{ orderID:cancelled.id })).data.payment
    await request(`/v1/payments/${cp.id}/simulate`,c,{ result:'paid' })
    assert.equal((await request(`/v1/orders/${cancelled.id}/cancel`,c,{})).status,200)
    assert.equal((await request(`/v1/orders/${cancelled.id}/cancel`,c,{})).status,200)
    assert.equal((await payload.findByID({ collection: 'storage-items', id: cancelled.items[0].id, overrideAccess: true, depth: 0 })).status, 'archived')
    assert.equal((await request(`/v1/payments/${cp.id}`,c)).data.payment.status,'refunded')
    assert.equal((await request(`/v1/payments/${cp.id}/simulate`,c,{ result:'paid' })).data.payment.status,'refunded')
    const partial = (await request('/v1/intake',c,{...orderData,...schedule,fulfillment:'courier',address:configuration.addresses[0].value,phone:'+79990000001'},`${suffix}-partial-courier`)).data.order
    assert.equal(partial.cancelAllowed,true)
    const partialPayment = (await request('/v1/payments',c,{orderID:partial.id})).data.payment
    await request(`/v1/payments/${partialPayment.id}/simulate`,c,{result:'paid'})
    assert.equal((await request(`/v1/warehouse/orders/${partial.id}/receive`,w,{itemID:partial.items[0].id,barcode:`PARTIAL-${suffix}`,seal:'PARTIAL-SEAL',sealPhoto,evidence:[intakeMedia]})).status,200)
    const partiallyReceived = (await request(`/v1/orders/${partial.id}`,c)).data.order
    assert.equal(partiallyReceived.backendStatus,'created','Partial reception retains intake stage until every item arrives')
    assert.equal(partiallyReceived.cancelAllowed,false,'Client receives server cancellation eligibility')
    assert.equal((await request(`/v1/orders/${partial.id}/cancel`,c,{})).status,409,'A single physically received item prevents cancellation')
    assert.equal((await request(`/v1/payments/${partialPayment.id}`,c)).data.payment.status,'paid','Rejected cancellation does not refund payment')
    assert.equal((await request(`/v1/warehouse/orders/${partial.id}/archive-item`, w, { itemID: partial.items[0].id, reason: 'Проверка ограничения' })).status, 409)
    assert.equal((await request(`/v1/warehouse/orders/${partial.id}/archive-item`, w, { itemID: partial.items[1].id, reason: 'Вторая коробка не поступила' })).status, 200)
    assert.equal((await request(`/v1/orders/${partial.id}`, c)).data.order.backendStatus, 'received')
    const historyMarker = `cursor-fixture-${suffix}`, closedAt = new Date().toISOString()
    for (let i=0;i<21;i++) await payload.create({collection:'orders',overrideAccess:true,data:{owner:client.id,number:`CURSOR-${suffix}-${i}`,type:'intake',status:'completed',items:[lastID],fulfillment:'pickup',idempotencyKey:`${suffix}-history-${i}`,closedAt,historySearch:historyMarker,details:{version:2,units:[]}}})
    const firstPage = await request(`/v1/history?search=${historyMarker}`,c)
    assert.equal(firstPage.status,200); assert.equal(firstPage.data.orders.length,20);assert.ok(firstPage.data.nextCursor)
    const secondPage = await request(`/v1/history?search=${historyMarker}&cursor=${firstPage.data.nextCursor}`,c)
    assert.equal(secondPage.status,200);assert.equal(secondPage.data.orders.length,1)
    assert.equal(new Set([...firstPage.data.orders,...secondPage.data.orders].map((r:any)=>r.id)).size,21,'History cursor neither skips nor duplicates records')
    assert.equal((await request(`/v1/history?search=${historyMarker}&cursor=${firstPage.data.nextCursor}&type=return`,c)).status,400,'Cursor cannot be reused with another filter')

    const bulk = '/v1/warehouse/archive-items', reason = 'Тестовая массовая архивация'
    const created = await Promise.all(['bulk-a', 'bulk-b'].map(key => request('/v1/intake', c, orderData, `${suffix}-${key}`)))
    assert.deepEqual(created.map(result => result.status), [200, 200])
    const [first, second] = created.map(result => result.data.order)
    const firstTargets = first.items.map((item: { id: string }) => ({ orderID: first.id, itemID: item.id }))
    const secondTarget = { orderID: second.id, itemID: second.items[0].id }
    const targets = [...firstTargets, secondTarget]
    assert.equal((await request(bulk, c, { items: targets, reason })).status, 403)
    assert.equal((await request(bulk, w, { items: [secondTarget, secondTarget], reason })).status, 400)
    assert.equal((await request(bulk, w, { items: [firstTargets[0], { orderID: partial.id, itemID: partial.items[0].id }], reason })).status, 409)
    assert.equal((await payload.findByID({ collection: 'storage-items', id: firstTargets[0].itemID, overrideAccess: true })).status, 'expected', 'A stale position rolls back the entire batch')
    const repeatedBulk = await Promise.all([request(bulk, w, { items: targets, reason }), request(bulk, w, { items: targets, reason })])
    assert.deepEqual(repeatedBulk.map(result => result.status), [200, 200])
    assert.deepEqual(repeatedBulk.map(result => result.data.archivedCount).sort(), [0, 3], 'Overlapping requests archive each item only once')
    for (const { itemID } of targets) {
      const item = await payload.findByID({ collection: 'storage-items', id: itemID, overrideAccess: true })
      assert.equal(item.status, 'archived')
      assert.equal(item.archiveReason, reason)
    }
    assert.equal((await request('/v1/orders/' + first.id, c)).data.order.backendStatus, 'cancelled')
    assert.equal((await request('/v1/orders/' + second.id, c)).data.order.backendStatus, 'created')
  } finally { await payload.destroy() }
})

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installTestCamera, scanBarcode, verifyCameraLifecycle } from './camera-smoke.mjs';
import { verifyInventoryFlow } from './inventory-smoke.mjs';
import { verifyProblemsFlow } from './problems-smoke.mjs';
import {verifyCourierAddressFields,manualCourierAddress} from './courier-smoke.mjs';
const base = process.env.WHM_BASE_URL || 'http://localhost:4174', backend = process.env.WHM_API_BASE || base;
let adminEmail = process.env.WHM_ADMIN_EMAIL, adminPassword = process.env.WHM_ADMIN_PASSWORD;
if (process.env.WHM_ADMIN_SECRET_SSH === '1') {
  const command = "python3 -c 'import json; from pathlib import Path; e=dict(line.split(\"=\",1) for line in Path(\"/home/pavel/.config/whm/staging-admin.env\").read_text().splitlines() if \"=\" in line); print(json.dumps(e))'";
  const secrets = JSON.parse(execFileSync('ssh', ['-F','C:/Users/pashr/.ssh/config','-o','BatchMode=yes','-o','ConnectTimeout=30','whm',command], { encoding:'utf8', stdio:['ignore','pipe','pipe'] }));
  adminEmail = secrets.BOOTSTRAP_ADMIN_EMAIL; adminPassword = secrets.BOOTSTRAP_ADMIN_PASSWORD;
}
assert.ok(adminEmail && adminPassword, 'Provide test administrator credentials through environment or protected SSH file');
const executablePath = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined);
const browser = await chromium.launch({ executablePath, headless:true });
const errors = [], marker = `Browser ${Date.now()}`, phone = `999000${1000 + Math.floor(Math.random()*8000)}`;
const image = { name:'verification.png', mimeType:'image/png', buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQ1sAAAAASUVORK5CYII=', 'base64') };
try {
  const sharedContext = await browser.newContext({ viewport:{ width:1280,height:900 } });
  const page = await sharedContext.newPage(); page.setDefaultTimeout(20000); page.on('pageerror', e => errors.push(e.message));
  async function capture(name) { if (process.env.WHM_SCREENSHOT_DIR) { await mkdir(process.env.WHM_SCREENSHOT_DIR,{recursive:true}); await page.screenshot({path:join(process.env.WHM_SCREENSHOT_DIR,`${name}.png`),fullPage:true}); } }
  page.on('response', r => { if (r.status() >= 400) console.error(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(`${base}/#/signin`);
  await page.getByRole('button',{ name:'Начать хранение',exact:true }).click();
  await page.setViewportSize({width:320,height:740});
  await page.getByLabel('Номер телефона').fill(phone);
  await page.getByRole('button',{ name:'Получить код',exact:true }).click();
  const inbox = page.getByTestId('simulation-otp'); await inbox.waitFor();
  assert.ok(await page.evaluate(()=>{const row=document.querySelector('.otp-row').getBoundingClientRect();return [...document.querySelectorAll('.otp-cell')].every(e=>{const b=e.getBoundingClientRect();return b.left>=row.left-1&&b.right<=row.right+1})}),'Six OTP cells fit their form at 320 px');
  const code = (await inbox.textContent()).match(/\d{6}/)?.[0]; assert.ok(code);
  for (let i=0;i<6;i++) await page.locator(`#otp-cell-${i}`).fill(code[i]);
  await page.getByLabel('Имя',{ exact:true }).fill('Тестовый'); await page.getByLabel('Фамилия',{ exact:true }).fill('Проверка');
  await page.getByRole('button',{ name:'Продолжить',exact:true }).click(); await page.getByRole('button',{ name:'Пропустить',exact:true }).click(); await page.waitForURL('**/#/home');
  await page.setViewportSize({width:1280,height:900});
  await page.goto(`${base}/#/intake`);
  await page.locator('.service-card').filter({hasText:'Я упакую сам'}).getByRole('button',{name:'Выбрать',exact:true}).click();
  const individualItems = page.getByRole('region', { name: 'Отдельные предметы' });
  for (const [name, price] of [['Одежда', '690'], ['Мебель', '1 790']]) {
    const item = individualItems.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await item.waitFor();
    assert.ok((await item.textContent()).replace(/\s/g, ' ').includes(`${price} ₽ / мес.`), `Catalog price for ${name}`);
  }
  assert.equal(await individualItems.getByRole('heading', { name: /Лыжи/ }).count(), 0);
  await capture('intake-items-desktop');
  await page.getByRole('button',{name:/Увеличить количество/}).first().click();
  await page.reload();
  assert.equal(await page.getByRole('button',{name:/Уменьшить количество/}).first().isEnabled(),true,'Intake draft survives reload');
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Пропустить',exact:true}).click();
  await page.getByRole('button',{name:'Пропустить',exact:true}).click();
  await page.getByRole('button',{name:/Курьер заберёт/}).click();
  await page.locator('.slot-grid button:not([disabled])').first().click();
  await page.locator('.sticky-bar .primary-button').click();
  await verifyCourierAddressFields(page);
  await capture('intake-review-desktop');
  await page.locator('.terms-card .custom-checkbox').click();
  await page.setViewportSize({width:320,height:740});
  await page.getByRole('button',{name:'Оплатить',exact:true}).click();
  await page.getByRole('dialog',{name:'Симулятор оплаты'}).waitFor();
  assert.ok(await page.evaluate(()=>{const frame=document.querySelector('.payment-frame');return frame.scrollWidth<=frame.clientWidth&&document.documentElement.scrollWidth<=320}),'Payment dialog fits a 320 px viewport');
  await page.getByRole('button',{name:'Симулировать отказ',exact:true}).click();
  await page.getByText('Оплата отклонена. Можно повторить попытку.',{exact:false}).waitFor();
  await page.getByRole('button',{name:'Симулировать успешную оплату',exact:true}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).click();
  await page.getByRole('button',{name:'Перейти к заказу',exact:true}).click();
  await page.waitForURL('**/#/order/*');
  const orderID = page.url().split('/order/')[1], response = await page.request.get(`${backend}/api/v1/orders/${orderID}`, { headers:{ Origin:base, 'X-WHM-Client':'1' } }); assert.equal(response.status(),200);
  const order = (await response.json()).order;
  assert.equal(order.fulfillment,'courier');assert.equal(order.address,manualCourierAddress,'Courier order persists the manually entered address');
  const clientIdentity = (await (await page.request.get(`${backend}/api/me`, { headers:{Origin:base} })).json()).user.id;
  console.log('Client: OTP, onboarding, catalog, persistent intake, failed payment and successful retry passed.');
  // One browser profile: the regression was the employee and client replacing
  // each other's cookie. Separate contexts would hide that bug.
  const staff = page.context(), login = await staff.request.post(`${backend}/api/users/login`, { data:{ email:adminEmail,password:adminPassword }, headers:{ Origin:backend } }); assert.equal(login.status(),200); adminPassword = undefined;
  assert.equal((await (await page.request.get(`${backend}/api/me`, { headers:{ Origin:base } })).json()).user.id, clientIdentity, 'Staff login preserves the client in the same browser');
  // Keep the staging session and real catalog, but exercise the public alpha
  // routes too. The production API contract is covered by production-orders.
  const alpha = await staff.newPage();
  alpha.setDefaultTimeout(15000);
  alpha.on('pageerror', e => errors.push(e.message));
  await alpha.setViewportSize({width:390,height:844});
  await alpha.route('**/api/v1/site-settings', async route => {
    const response = await route.fetch();
    const data = await response.json();
    Object.assign(data.settings, { production:true, publicAlpha:true, privatePilot:false, documentsReady:true, documents:{'privacy-policy':'https://whm.invalid/privacy'} });
    await route.fulfill({ response, json:data });
  });
  await alpha.goto(`${base}/#/home`);
  await alpha.locator('.active-order-banner').first().waitFor();
  await alpha.getByRole('button', { name:'Сдать вещи', exact:true }).click();
  await alpha.getByRole('heading', { name:'Как вы хотите сдать вещи?' }).waitFor();
  assert.equal(await alpha.locator('.service-card').count(), 2);
  await alpha.goto(`${base}/#/return`);
  await alpha.getByRole('heading', { name:'Что хотите вернуть?' }).waitFor();
  await alpha.goto(`${base}/#/profile`);
  await alpha.getByRole('heading', { name:'Последние платежи' }).waitFor();
  await alpha.getByRole('button', { name:'Вся история', exact:true }).click();
  await alpha.getByText('Оплачено', { exact:true }).first().waitFor();
  await alpha.close();
  const panel = await staff.newPage(); panel.setDefaultTimeout(20000); panel.on('pageerror', e => errors.push(e.message)); await installTestCamera(panel);
  await verifyProblemsFlow({panel,page,backend,base,order,image});
  await panel.goto(`${backend}/admin/warehouse/receive`);
  await panel.getByRole('button',{name:`Открыть ${order.items[0].internalID}`,exact:true}).click();
  const intake = panel.locator('.whm-order').filter({ hasText:order.number });
  await verifyCameraLifecycle(panel,intake);
  const barcode = `SCAN-${Date.now()}`; await scanBarcode(panel,intake,'Скан вещи',barcode);
  await intake.getByLabel(/^Номер пломбы/).fill(`SEAL-${Date.now()}`); await intake.getByLabel('Опись').fill('Тестовая опись\nПроверка браузером');
  const sealInput = intake.getByLabel(/^Фото пломбы/);
  assert.equal(await sealInput.getAttribute('capture'),'environment','Seal photo offers the phone camera');
  assert.equal(await sealInput.evaluate(el=>el.required),true,'A box requires a separate seal photo');
  await sealInput.setInputFiles({...image,name:'seal-verification.png'});
  await intake.getByLabel('Фото или видео',{ exact:true }).setInputFiles(image); await intake.getByRole('button',{ name:'Принять',exact:true }).click(); await intake.waitFor({ state:'detached' });
  await panel.goto(`${backend}/admin/warehouse/place`);
  await panel.getByRole('button',{name:`Открыть ${order.items[0].internalID}`,exact:true}).click();
  const place = panel.locator('.whm-order').filter({ hasText:order.number }); await scanBarcode(panel,place,'Скан вещи',barcode);
  await place.getByRole('link',{name:'Открыть фото пломбы',exact:true}).waitFor();
  const option = place.getByLabel('Ячейка',{ exact:true }).locator('option').filter({ hasText:'TEST-CELL-' }).first(), value = await option.getAttribute('value'), label = await option.textContent(), cellBarcode = label.match(/TEST-CELL-[A-Z]-\d+/)?.[0]; assert.ok(value && cellBarcode);
  await place.getByLabel('Ячейка',{ exact:true }).selectOption(value); await scanBarcode(panel,place,'Скан ячейки',cellBarcode); await place.getByRole('button',{ name:'Разместить',exact:true }).click(); await place.waitFor({ state:'detached' });
  await verifyInventoryFlow({panel,context:staff,backend,itemID:order.items[0].id});
  await page.reload(); await page.getByText('Заказ завершён',{ exact:true }).first().waitFor(); await page.goto(`${base}/#/home`); await page.getByText(order.items[0].internalID,{exact:false}).first().waitFor();
  for(const width of [320,390,768,1440]) {
    await page.setViewportSize({width,height:844});await page.goto(`${base}/#/item/${order.items[0].id}`);await page.locator('.copy').waitFor();
    assert.equal(await page.locator('.copy').innerText(),order.items[0].internalID,'Item card shows the public number');
    const sealLink = page.getByRole('link',{name:'Открыть фото пломбы',exact:true}); await sealLink.waitFor();
    if(width===320){
      const ownerOnly=await browser.newContext(),anonymous=await browser.newContext();
      await ownerOnly.addCookies((await sharedContext.cookies()).filter(cookie=>cookie.name==='whm-client-token'));
      const href=await sealLink.getAttribute('href'); let photo;
      assert.equal(new URL(href).searchParams.get('whm-client'),'1','A client file link selects the client cookie');
      try{photo=await ownerOnly.request.get(href,{headers:{Origin:base}});}catch{throw new Error('Protected seal photo download failed; URL omitted');}
      assert.equal(photo.status(),200);assert.deepEqual(await photo.body(),image.buffer,'Owner downloads the exact seal photo without any staff session');
      assert.ok([403,404].includes((await anonymous.request.get(href,{headers:{Origin:base}})).status()),'Anonymous users cannot download the seal photo');
      await ownerOnly.close();await anonymous.close();
    }
    assert.ok(await page.evaluate(()=>{const width=document.documentElement.clientWidth,button=document.querySelector('.navigation-back'),b=button.getBoundingClientRect(),s=button.querySelector('svg').getBoundingClientRect(),main=document.querySelector('.shell'),m=main.getBoundingClientRect();return document.documentElement.scrollWidth<=width&&b.width>=40&&Math.abs(b.y+b.height/2-s.y-s.height/2)<=1&&Math.abs(b.x-m.x-parseFloat(getComputedStyle(main).paddingLeft))<=1}),'Item card header and content grid fit each viewport');
  }
  await page.setViewportSize({width:320,height:740});
  await page.goto(`${base}/#/return`);
  await page.locator('.storage-card').filter({hasText:order.items[0].internalID}).locator('.storage-select').click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).filter({visible:true}).first().click();
  await page.getByRole('button',{name:/Заберу со склада/}).click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).filter({visible:true}).first().click();
  await page.locator('.date-row button:not(:disabled)').first().click();
  await page.locator('.slot-grid button:not(:disabled)').first().click();
  await page.getByRole('button',{name:'Продолжить',exact:true}).filter({visible:true}).first().click();
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:/Подтвердить возврат/}).filter({visible:true}).first().click();
  await page.getByRole('button',{name:'Перейти к заказу',exact:true}).click();
  await page.waitForURL('**/#/order/*');
  const returnID = page.url().split('/order/')[1], back = (await (await page.request.get(`${backend}/api/v1/orders/${returnID}`, { headers:{ Origin:base, 'X-WHM-Client':'1' } })).json()).order;
  await panel.goto(`${backend}/admin/warehouse/pick`);
  await panel.getByRole('button',{name:`Открыть ${order.items[0].internalID}`,exact:true}).click();
  const pick = panel.locator('.whm-order').filter({ hasText:back.number }); await scanBarcode(panel,pick,'Скан вещи',barcode); await pick.getByRole('button',{ name:'Подобрать',exact:true }).click(); await pick.waitFor({ state:'detached' });
  await panel.goto(`${backend}/admin/warehouse/return`);
  const handover = panel.locator('.whm-order').filter({ hasText:back.number }); await handover.getByLabel('Фото или видео выдачи').setInputFiles(image);
  const bounds = await handover.locator('canvas').boundingBox(); assert.ok(bounds);
  await panel.mouse.move(bounds.x+30,bounds.y+40); await panel.mouse.down(); await panel.mouse.move(bounds.x+100,bounds.y+80,{ steps:5 }); await panel.mouse.move(bounds.x+200,bounds.y+40,{ steps:5 }); await panel.mouse.up();
  await handover.getByLabel('Все вещи переданы получателю').check(); await handover.getByRole('button',{ name:'Завершить выдачу',exact:true }).click(); await handover.waitFor({ state:'detached' });
  await page.reload(); await page.getByText('Заказ завершён',{ exact:true }).first().waitFor(); await page.goto(`${base}/#/history`); await page.getByText(back.number,{ exact:true }).first().waitFor();
  const filteredHistory = page.waitForResponse(response=>{const url=new URL(response.url());return url.pathname.endsWith('/v1/history')&&url.searchParams.get('type')==='return'&&response.status()===200;});
  await page.getByRole('tab',{name:'Возврат',exact:true}).click();await filteredHistory;
  const delayedDetail = `${backend}/api/v1/history/${order.id}`;
  await page.route(delayedDetail,async route=>{await new Promise(resolve=>setTimeout(resolve,450));await route.continue();});
  await page.locator('.order-card').filter({hasText:back.number}).click();
  await page.locator('.related-order').filter({hasText:order.number}).waitFor();
  assert.match(await page.locator('.related-order').filter({hasText:order.number}).innerText(),/1 единица/,'Related order summary works without an items array');
  await page.locator('.related-order').filter({hasText:order.number}).click();await page.getByRole('heading',{name:order.number,exact:true}).waitFor();
  await page.goBack();await page.getByRole('heading',{name:back.number,exact:true}).waitFor();
  await page.goForward();await page.getByRole('heading',{name:order.number,exact:true}).waitFor();
  await page.unrouteAll({behavior:'wait'});
  console.log('History: filtered return → related intake, delayed detail response and browser Back/Forward passed.');
  await page.goto(`${base}/#/payments`); await page.getByText('Оплачено',{ exact:true }).first().waitFor();
  const clientHeaders = { Origin:base,'X-WHM-Client':'1' };
  const dashboard = await (await page.request.get(`${backend}/api/v1/dashboard`, {headers:clientHeaders})).json();
  const tariffID = dashboard.tariffs.find(tariff => tariff.kind === 'storage' && tariff.itemType === 'box').id;
  const bulkFixture = await page.request.post(`${backend}/api/v1/intake`, {
    headers:{...clientHeaders,'Idempotency-Key':crypto.randomUUID()},
    data:{service:'self',fulfillment:'pickup',consent:true,items:[{tariffID,quantity:2}]},
  });
  assert.equal(bulkFixture.status(),200);
  const bulkOrder = (await bulkFixture.json()).order;
  await panel.goto(`${backend}/admin/warehouse/receive`);
  const queue = panel.getByRole('table',{name:'Позиции складской очереди'});
  await panel.getByLabel('Поиск по очереди').fill(bulkOrder.number);
  await expect(queue.getByRole('row')).toHaveCount(3);
  await panel.setViewportSize({width:320,height:780});
  assert.ok(await panel.evaluate(()=>document.documentElement.scrollWidth<=320),'Queue scrolls inside the table at mobile widths');
  await queue.getByRole('checkbox',{name:'Выбрать видимые позиции'}).check();
  await expect(panel.getByText('Выбрано: 2 из 50',{exact:true})).toBeVisible();
  await panel.getByRole('button',{name:'В архив выбранные'}).click();
  const archive = panel.getByRole('dialog',{name:'Отправить выбранные вещи в архив?'});
  await archive.getByLabel('Причина архивации').fill('Тестовая массовая архивация');
  await archive.getByRole('button',{name:'Подтвердить архивацию'}).click();
  await expect(panel.getByText('Отправлено в архив: 2',{exact:true})).toBeVisible();
  await expect(queue).toHaveCount(0);
  const archivedOrder = (await (await page.request.get(`${backend}/api/v1/orders/${bulkOrder.id}`,{headers:clientHeaders})).json()).order;
  assert.equal(archivedOrder.backendStatus,'cancelled');
  assert.ok(archivedOrder.items.every(item=>item.itemStatus==='archived'));
  await page.setViewportSize({ width:390,height:844 });
  for (const route of ['home','intake','return','history','profile','subscription','payments']) {
    await page.goto(`${base}/#/${route}`);
    await page.locator('h1').first().waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), `Mobile width: ${route}`);
    if (route === 'history') {
      assert.equal(await page.getByText('Ваши заказы', { exact: true }).count(), 0);
      assert.equal(await page.getByText('Все платежи', { exact: true }).count(), 0);
    }
  }
  const clientLogout = await page.request.post(`${backend}/api/auth/logout`, { data:{}, headers:{Origin:base} }); assert.equal(clientLogout.status(),200);
  assert.equal((await (await staff.request.get(`${backend}/api/users/me`,{headers:{Origin:backend}})).json()).user.role,'admin','Client logout preserves the employee in the same browser');
  await panel.reload(); await panel.locator('.whm-work').waitFor(); assert.ok(!panel.url().includes('/login'),'Warehouse remains open after client logout');
  assert.deepEqual(errors,[],'No browser runtime errors'); console.log('Warehouse: real camera decoding, denial/retry/cancellation, S3 upload, placement, pick, photo/signature; client history, payments and mobile routes; staff/client session isolation in one browser passed.');
} finally { await browser.close(); }

import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createDemo } from '../src/demo.js';

const base = process.env.WHM_BASE_URL || 'http://127.0.0.1:4173';
const executablePath = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined);
const browser = await chromium.launch({ executablePath, headless:true });
const errors = [];
let checked = 0;
const viewports = [[320,740],[360,800],[390,844],[768,1024],[1024,768],[1440,900],[1920,1080],[844,390]];
async function inspect(page, name, mobileBrand = false) {
  await page.waitForTimeout(120);
  const result = await page.evaluate(mobileBrand => {
    const width = document.documentElement.clientWidth;
    const rect = e => e.getBoundingClientRect();
    const visible = e => rect(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
    const problems = [];
    if (document.documentElement.scrollWidth > width + 1) problems.push('horizontal page overflow');
    const [appHeader, extraHeader] = document.querySelectorAll('.client-layout .app-header');
    if (!appHeader || extraHeader) problems.push('expected one shared app header');
    if (appHeader) {
      const bounds = rect(appHeader);
      const mobile = matchMedia('(width < 40rem)').matches;
      const brand = appHeader.querySelector('.brand');
      if (Math.abs(bounds.width - width) > 1) problems.push('app header is not full width');
      if (Math.abs(bounds.height - 72) > 1) problems.push('app header height is inconsistent');
      if (visible(brand) !== (!mobile || mobileBrand)) problems.push('unexpected logo visibility');
      if (mobileBrand && appHeader.querySelector('.navigation-back')) problems.push('main tab has a back button');
      if (visible(brand)) {
        const expectedLogo = document.documentElement.dataset.whmTheme === 'halloween' ? 'wordmark-dark' : 'wordmark-light';
        if (!brand.querySelector('img').currentSrc.includes(expectedLogo)) problems.push('header does not use the current theme wordmark');
      }
      for (const control of appHeader.querySelectorAll('button')) {
        if (!visible(control)) continue;
        const area = rect(control);
        if (area.width < 44 || area.height < 44) problems.push('header control falls below 44 px');
      }
      const leading = appHeader.firstElementChild;
      const actions = appHeader.lastElementChild;
      const progress = appHeader.querySelector('[role="progressbar"]');
      if (rect(leading).right > rect(actions).left + 1) problems.push('header groups overlap');
      if (progress && (rect(leading).right > rect(progress).left + 1 || rect(progress).right > rect(actions).left + 1)) problems.push('wizard progress overlaps header controls');
    }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const titleSize = Math.min(2.75 * rem, Math.max(2 * rem, 1.65 * rem + 0.0175 * innerWidth));
    for (const title of document.querySelectorAll('main h1')) {
      if (!visible(title)) continue;
      const style = getComputedStyle(title);
      if (Math.abs(parseFloat(style.fontSize) - titleSize) > 0.1 || Math.abs(parseFloat(style.lineHeight) - titleSize * 1.12) > 0.1) {
        problems.push('page title differs from the shared type scale');
      }
    }
    for (const field of document.querySelectorAll('main :is(input:not([type="checkbox"], [type="radio"], [type="hidden"], [type="range"], .otp-cell), textarea, select)')) {
      if (visible(field) && Math.abs(parseFloat(getComputedStyle(field).fontSize) - rem) > 0.1) problems.push('form field text differs from the body text size');
    }
    for (const button of document.querySelectorAll(':is(.flow-shell .segmented-control, .history-shell .type-filters) button')) {
      if (!visible(button)) continue;
      const text = document.createRange();
      text.selectNodeContents(button);
      const lines = text.getClientRects();
      const bounds = rect(button);
      if (lines.length !== 1 || lines[0].left < bounds.left || lines[0].right > bounds.right) problems.push('filter label does not fit on one line');
    }
    for (const button of document.querySelectorAll('button[aria-label]')) {
      if (!/^Назад/.test(button.getAttribute('aria-label')) || !visible(button)) continue;
      const b = rect(button), svg = button.querySelector('svg'), s = svg && rect(svg);
      if (b.width < 40 || b.height < 40) problems.push('back button shrinks below 40 px');
      if (s && (Math.abs(b.x+b.width/2-s.x-s.width/2)>1 || Math.abs(b.y+b.height/2-s.y-s.height/2)>1)) problems.push('back icon is off centre');
    }
    for (const header of document.querySelectorAll('header')) {
      const h=rect(header); if (!visible(header)) continue;
      for (const button of header.querySelectorAll('button')) { const b=rect(button); if (visible(button) && (b.x<h.x-1 || b.right>h.right+1)) problems.push('header control leaves its container'); }
    }
    for (const row of document.querySelectorAll('.otp-row')) {
      const b=rect(row);
      for (const cell of row.querySelectorAll('input')) { const c=rect(cell); if (c.x<b.x-1 || c.right>b.right+1) problems.push('OTP cells leave their form'); }
    }
    for (const title of document.querySelectorAll('.item-info h3, .separate-copy h3')) {
      const copy = title.parentElement;
      const gap = rect(title.nextElementSibling).top - rect(title).bottom;
      if (rect(title).top - rect(copy).top > 1 || gap > parseFloat(getComputedStyle(copy).rowGap) + 1) {
        problems.push(`unexpected spacing around intake card title: ${title.textContent}`);
      }
    }
    for (const card of document.querySelectorAll('article.service-card')) {
      const media = rect(card.querySelector('.service-media'));
      const copy = rect(card.querySelector('.service-card-copy'));
      if (media.bottom > copy.top + 1 || Math.abs(media.width - copy.width) > 1) {
        problems.push('service card illustration does not span the row above its copy');
      }
      const badge = card.querySelector('.status-badge');
      if (badge) {
        const title = rect(card.querySelector('h2')), b = rect(badge);
        if (title.left < b.right && title.right > b.left && title.top < b.bottom && title.bottom > b.top) {
          problems.push('service card badge overlaps its title');
        }
      }
    }
    for (const selector of ['.detail-page', '.subscription-page', '.info']) {
      const page=document.querySelector(selector), back=page?.querySelector('.navigation-back'), main=page?.querySelector('.shell, .content');
      if (back && main) { const b=rect(back),m=rect(main);const left=m.x+parseFloat(getComputedStyle(main).paddingLeft);if(Math.abs(b.x-left)>1)problems.push('back button is off the content grid'); }
    }
    return problems;
  }, mobileBrand);
  errors.push(...result.map(message=>`${name}: ${message}`));
  checked++;
}
try {
  for (const theme of ['bumblebee','halloween']) {
    const context=await browser.newContext({ reducedMotion:'reduce' });
    const fixture=createDemo();
    // Exercise real UUID-length identifiers and long values, not just short demo labels.
    fixture.units[0].id='86b6e7f2-c693-4d18-a1d8-97f7b4b7c64c';
    fixture.units[0].internalID='WHM-REGRESSION-001';
    fixture.units[0].title='Коробка с зимней одеждой и сезонными принадлежностями';
    fixture.units[0].description='Длинное описание содержимого коробки для проверки переноса текста на узком экране';
    await context.addInitScript(({theme,fixture})=>{localStorage.setItem('whm-theme',theme);localStorage.setItem('whm-d-client-preview-v1',JSON.stringify(fixture));},{theme,fixture});
    const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
    for(const [width,height]of viewports){
      await page.setViewportSize({width,height});
      for(const route of ['home',`item/${fixture.units[0].id}`,'order','intake','return','history','support','profile','subscription','payments','info','documents/privacy-policy','preview']){
        await page.goto(`${base}/#/${route}`,{waitUntil:'domcontentloaded'});
        await page.locator('h1').first().waitFor();await inspect(page,`${theme}/${width}x${height}/${route}`, ['home','history','support','profile'].includes(route));
      }
      if([320,390,768,1440,844].includes(width)){
        await page.goto(`${base}/#/signin`);
        await page.getByRole('button', { name:'Войти', exact:true }).click();
        await inspect(page,`${width}/signin/phone`);
        await page.evaluate(()=>localStorage.removeItem('whm-7-storage-intake-draft'));
        // Navigate away first: the route matrix ends on a different screen today,
        // and this also makes repeated checks independent of an open wizard.
        await page.goto(`${base}/#/home`);
        await page.goto(`${base}/#/intake`);
        await page.locator('article.service-card').last().waitFor();await inspect(page,`${width}/intake/service`);
        await page.locator('.service-card').filter({hasText:'Я упакую сам'}).getByRole('button',{name:'Выбрать',exact:true}).click();await inspect(page,`${width}/intake/items`);
        await page.getByRole('button',{name:/Увеличить количество/}).first().click();await page.locator('.sticky-bar .primary-button').click();await inspect(page,`${width}/intake/options`);
        await page.getByRole('button',{name:'Пропустить',exact:true}).click();await inspect(page,`${width}/intake/insurance`);
        await page.getByRole('button',{name:'Пропустить',exact:true}).click();await inspect(page,`${width}/intake/logistics`);
        await page.getByRole('button',{name:/Я привезу сам/}).click();await page.getByRole('button',{name:'Перейти к проверке',exact:true}).click();await inspect(page,`${width}/intake/review`);
        await page.getByRole('button',{name:'Назад',exact:true}).click();await inspect(page,`${width}/intake/back`);
        await page.goto(`${base}/#/return`);
        await page.locator('.storage-card .storage-select').first().click();
        assert.equal(await page.locator('.storage-card input[type=checkbox]').first().isChecked(),true,'Card tap selects a return item');
        await page.getByRole('button',{name:'Продолжить',exact:true}).filter({visible:true}).first().click();await inspect(page,`${width}/return/method`);
        await page.getByRole('button',{name:/Заберу со склада/}).click();await page.getByRole('button',{name:'Продолжить',exact:true}).filter({visible:true}).first().click();await inspect(page,`${width}/return/schedule`);
        await page.locator('.date-row button:not(:disabled)').first().click();await page.locator('.slot-grid button:not(:disabled)').first().click();await page.getByRole('button',{name:'Продолжить',exact:true}).filter({visible:true}).first().click();await inspect(page,`${width}/return/review`);
        await page.getByRole('button',{name:'Назад',exact:true}).click();await inspect(page,`${width}/return/back`);
        await page.goto(`${base}/#/support`);await page.getByRole('button',{name:/Проблема с приложением/}).click();await inspect(page,`${width}/support/form`);
        await page.goto(`${base}/#/profile`);await page.getByRole('button',{name:'Изменить',exact:true}).first().click();await page.getByRole('dialog').waitFor();await inspect(page,`${width}/profile/dialog`,true);
      }
    }
    await context.close();
  }
  assert.deepEqual(errors,[]);
  console.log(`Layout: ${checked} states, ${viewports.length} viewports, both themes, wizard back navigation and dialogs passed.`);
}finally{await browser.close();}

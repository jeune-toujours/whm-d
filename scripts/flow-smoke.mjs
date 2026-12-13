import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import {verifyCourierAddressFields} from './courier-smoke.mjs';

const base = process.env.WHM_BASE_URL || 'http://127.0.0.1:4173';
const executablePath = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined);
const browser = await chromium.launch({ executablePath, headless: true });

async function pageFor(route) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/#/${route}`);
  return { page, errors };
}

try {
  for (const theme of ['bumblebee', 'halloween']) {
    const { page, errors } = await pageFor('signin');
    await page.evaluate(value => localStorage.setItem('whm-theme', value), theme);
    await page.reload();
    const logo = page.locator('.welcome-cover').getByRole('img', { name: 'HIVEBOX.PRO' });
    const logoSource = await logo.getAttribute('src');
    assert.equal(logoSource.includes('full-dark'), theme === 'halloween', 'Welcome logo matches the saved theme');
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    const phone = page.getByLabel('Номер телефона', { exact: true });
    await phone.focus();
    const rings = () => phone.evaluate(input => {
      const control = getComputedStyle(input);
      const group = getComputedStyle(input.closest('.phone-field'));
      return [control.outlineStyle, control.boxShadow, group.outlineStyle, group.outlineWidth, group.boxShadow];
    });
    const singleRing = ['none', 'none', 'solid', '2px', 'none'];
    assert.deepEqual(await rings(), singleRing, 'Phone has one focus ring around the entire field');
    await page.getByRole('button', { name: 'Получить код' }).click();
    assert.equal(await phone.getAttribute('aria-invalid'), 'true');
    await phone.focus();
    assert.deepEqual(await rings(), singleRing, 'Invalid phone still has one focus ring');
    await page.goto(`${base}/#/home`);
    const homeLogo = page.locator('.app-header .brand img');
    const logoAsset = theme === 'halloween' ? 'wordmark-dark' : 'wordmark-light';
    await expect.poll(() => homeLogo.evaluate(img => img.currentSrc)).toContain(logoAsset);
    await page.setViewportSize({ width: 320, height: 780 });
    await expect(homeLogo).toBeVisible();
    await expect.poll(() => homeLogo.evaluate(img => img.currentSrc)).toContain(logoAsset);
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    const { page, errors } = await pageFor('home');
    await page.getByRole('region', { name: 'Хранение сейчас' }).getByText(/^Следующее списание \d/).waitFor();
    assert.equal(await page.locator('.item-placeholder .product-image').first().evaluate(img => getComputedStyle(img).objectFit), 'cover');
    await page.getByRole('button', { name: /Сдача.*Курьер в пути.*Детали/ }).click();
    await page.waitForURL('**/#/order');
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    const { page, errors } = await pageFor('home');
    const url = '/api/media/file/portrait.svg';
    await page.route(`**${url}*`, route => route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="300"><rect width="180" height="300" fill="gold"/></svg>'
    }));
    await page.evaluate(url => localStorage.setItem('whm-d-client-preview-v1', JSON.stringify({
      version: 1,
      units: [{
        id: 'PORTRAIT', type: 'item', title: 'Предмет с фото', status: 'stored', monthlyPrice: 690,
        media: [{ mimeType: 'image/svg+xml', width: 180, height: 300, url }]
      }],
      profile: { firstName: 'Тест' }
    })), url);
    await page.reload();
    const tile = page.locator('.item-placeholder img');
    await tile.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.item-placeholder img')?.naturalWidth === 180);
    assert.ok(await tile.evaluate(img => Math.abs(img.clientWidth - img.clientHeight) <= 1), 'Portrait photo is contained within its square thumbnail');
    await page.goto(`${base}/#/item/PORTRAIT`);
    const photo = page.locator('.visual-card img');
    await page.waitForFunction(() => document.querySelector('.visual-card img')?.naturalHeight === 300);
    assert.ok(await photo.evaluate(img => Math.abs(img.clientHeight / img.clientWidth - 300 / 180) < 0.01), 'Photo detail uses its intrinsic ratio');
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    const { page, errors } = await pageFor('profile');
    await page.getByText('Стоимость хранения в месяц', { exact: true }).waitFor();
    assert.equal(await page.getByText(/Текущий тариф|Изменить тариф/).count(), 0);
    const footer = page.getByRole('contentinfo');
    const menu = page.getByRole('navigation', { name: 'Основная навигация' });
    assert.deepEqual(await footer.getByRole('link').allTextContents(), [
      'Пользовательское соглашение', 'Политика конфиденциальности', 'Соглашение о предоставлении услуг'
    ]);
    await footer.getByRole('link', { name: 'Соглашение о предоставлении услуг' }).click();
    await page.getByRole('heading', { name: 'Соглашение о предоставлении услуг' }).waitFor();
    await page.getByRole('button', { name: 'Вернуться назад', exact: true }).click();
    await page.waitForURL('**/#/profile');
    await menu.getByRole('link', { name: 'Помощь', exact: true }).click();
    await expect(menu.getByRole('link', { name: 'Помощь' })).toHaveAttribute('aria-current', 'page');
    const faq = await page.getByRole('heading', { name: 'Частые вопросы' }).boundingBox();
    const [itemTopic, appTopic] = await Promise.all([
      page.getByRole('button', { name: /Проблема с вещью/ }).boundingBox(),
      page.getByRole('button', { name: /Проблема с приложением/ }).boundingBox()
    ]);
    assert.equal(itemTopic.y, appTopic.y, 'Support topics share a row on desktops');
    assert.ok(faq.y > appTopic.y + appTopic.height, 'FAQ follows both topics');
    const question = page.locator('summary').filter({ hasText: 'Как вернуть вещи?' });
    await question.focus();
    await page.keyboard.press('Enter');
    await page.getByText(/отметьте нужные позиции/).waitFor();
    await expect(page.locator('.app-header .navigation-back')).toHaveCount(0);
    await menu.getByRole('link', { name: 'Профиль', exact: true }).click();
    await page.waitForURL('**/#/profile');
    await menu.getByRole('link', { name: 'Мои вещи', exact: true }).click();
    await page.getByRole('button', { name: 'Поддержка' }).click();
    await page.getByRole('button', { name: 'Проблема с приложением', exact: false }).click();
    await page.getByRole('button', { name: 'Назад', exact: true }).click();
    await page.getByRole('heading', { name: 'Частые вопросы' }).waitFor();
    await page.getByRole('link', { name: 'HIVEBOX.PRO — на главную', exact: true }).click();
    await page.waitForURL('**/#/home');
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    const { page, errors } = await pageFor('profile');
    const trigger = page.getByRole('button', { name: 'Изменить', exact: true }).first();
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Изменить личные данные' });
    await dialog.waitFor();
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)), 'Tab stays inside the profile dialog');
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(node => node === document.activeElement, await trigger.elementHandle());
    assert.deepEqual(errors, []);
    await page.close();
  }
  {
    const {page,errors}=await pageFor('intake');
    await page.locator('.service-card').filter({hasText:'Я упакую сам'}).getByRole('button',{name:'Выбрать',exact:true}).click();
    const individualItems = page.getByRole('region', { name: 'Отдельные предметы' });
    await individualItems.getByRole('heading', { name: 'Одежда' }).waitFor();
    await individualItems.getByRole('heading', { name: 'Мебель' }).waitFor();
    assert.equal(await individualItems.getByRole('heading', { name: /Лыжи/ }).count(), 0);
    await individualItems.getByRole('button', { name: /Другое — негабарит/ }).click();
    const oversize = page.getByRole('dialog', { name: 'Негабаритный предмет' });
    const photo = oversize.getByLabel('Фотография предмета', { exact: true });
    await oversize.getByLabel('Описание предмета').fill('Кресло размером 90 × 80 см');
    const addItem = oversize.getByRole('button', { name: 'Добавить предмет' });
    assert.equal(await addItem.isEnabled(), false);
    await photo.setInputFiles({ name: 'document.txt', mimeType: 'text/plain', buffer: Buffer.from('text') });
    await oversize.getByRole('alert').waitFor();
    await photo.setInputFiles({
      name: 'chair.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQ1sAAAAASUVORK5CYII=', 'base64')
    });
    await oversize.getByText('chair.png', { exact: true }).waitFor();
    assert.equal(await addItem.isEnabled(), true);
    await oversize.getByRole('button', { name: 'Закрыть' }).click();
    await individualItems.getByRole('button', { name: /Другое — негабарит/ }).click();
    assert.equal(await photo.evaluate(input => input.files.length), 0);
    await oversize.getByRole('button', { name: 'Закрыть' }).click();
    await page.getByRole('button',{name:/Увеличить количество/}).first().click();
    await page.locator('.sticky-bar .primary-button').click();
    const skip = page.getByRole('button', { name: 'Пропустить', exact: true });
    const skipStyle = await skip.getAttribute('class');
    await skip.click();
    assert.equal(await skip.getAttribute('class'), skipStyle);
    await skip.click();
    await page.getByRole('button',{name:/Курьер заберёт/}).click();
    const calendarTrigger = page.getByRole('button', { name: 'Выбрать дату в календаре' });
    await calendarTrigger.click();
    const calendar = page.getByRole('dialog', { name: 'Выберите дату' });
    await calendar.locator('.calendar-day:not([data-disabled]):not([data-selected])').first().click();
    await calendar.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement?.matches('.calendar-trigger'));
    await expect(page.locator('.date-scroller button[aria-pressed="true"]')).toHaveCount(1);
    await page.locator('.slot-grid button:not([disabled])').first().click();await page.locator('.sticky-bar .primary-button').click();
    const address = page.getByRole('combobox', { name: 'Новый адрес' });
    await address.fill('Тверская');
    await page.getByRole('option', { name: /Тверская/ }).waitFor();
    await address.press('ArrowDown');
    assert.ok(await address.getAttribute('aria-activedescendant'));
    await address.press('Enter');
    assert.match(await address.inputValue(), /Тверская, 18/);
    await verifyCourierAddressFields(page);assert.deepEqual(errors,[]);await page.close();
  }
  {
    const { page, errors } = await pageFor('intake');
    await page.locator('.service-card .card-link-button').first().click();
    await page.locator('.item-card .stepper button:last-child').first().click();
    await page.locator('.sticky-bar .primary-button').click();
    await page.locator('.sticky-bar .primary-button').click();
    await page.getByRole('button', { name: 'Пропустить', exact: true }).click();
    await page.locator('.slot-grid button:not([disabled])').first().click();
    await page.locator('.sticky-bar .primary-button').click();
    await page.locator('.saved-address').click();
    await page.locator('.sticky-bar .primary-button').click();
    const handover = page.getByRole('region', { name: 'Передача вещей' });
    await handover.getByText('Адрес забора вещей', { exact: true }).waitFor();
    await handover.getByText('Дата и время', { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Промежуточный итог', exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Итого', exact: true }).waitFor();
    console.log('Intake review reached');
    await page.locator('.terms-card .custom-checkbox').click();
    await page.locator('.review-submit').click();
    await page.locator('.success-actions .primary-button').waitFor({ timeout: 10000 });
    await page.locator('.success-actions .primary-button').click();
    assert.equal(new URL(page.url()).hash, '#/order');
    assert.match(await page.locator('body').innerText(), /WHM-S-/);
    assert.deepEqual(errors, []);
    console.log('Intake → active order: passed');
    await page.close();
  }

  {
    const { page, errors } = await pageFor('item/BX-104');
    await page.locator('.summary .primary').click();
    assert.equal(new URL(page.url()).hash, '#/return');
    assert.equal(await page.locator('.storage-card input[type=checkbox]').first().isChecked(), true);
    await page.locator('.panel-actions .primary-button').click();
    await page.locator('.method-select').first().click();
    await page.locator('.panel-actions .primary-button').click();
    await page.getByRole('combobox', { name: 'Адрес доставки' }).fill('Садовническая набережная 1');
    await page.locator('.phone-field input').fill('8 (999) 000-00-01');
    assert.equal(await page.locator('.phone-field input').inputValue(),'999 000 00 01');
    await page.getByRole('button', { name: 'Выбрать дату в календаре' }).click();
    await page.getByRole('dialog', { name: 'Выберите дату' }).locator('.calendar-day:not([data-disabled])').first().click();
    await expect(page.locator('.date-row button[aria-pressed="true"]')).toHaveCount(1);
    await page.locator('.slot-grid button').first().click();
    await page.locator('.panel-actions .primary-button').click();
    await page.locator('.consent-item input').check();
    await page.locator('.panel-actions .primary-button').click();
    await page.locator('.success-actions .primary-button').waitFor({ timeout: 10000 });
    await page.locator('.success-actions .primary-button').click();
    assert.equal(new URL(page.url()).hash, '#/order');
    assert.match(await page.locator('body').innerText(), /WHM-R-/);
    assert.deepEqual(errors, []);
    console.log('Item → return → active order: passed');
    await page.close();
  }
} finally {
  await browser.close();
}

<script>
  import AppHeader from '../components/AppHeader.svelte';
  import AddressInput from '../components/AddressInput.svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';

  let { kind, theme, catalog, units, selectedIDs, warehouses, phone, documents, privatePilot = false, publicAlpha = false, suggestAddress, onQuote, onSend, onBack, onSupport, onOpen } = $props();
  const intake = $derived(kind === 'intake');
  const availableItems = $derived(units.filter(unit => unit.status === 'stored' && !unit.lockReason));
  const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2 });
  let quantities = $state({}), selection = $state(null), fulfillment = $state('pickup'), warehouseID = $state(''), address = $state(''), comment = $state('');
  let service = $state('self'), consent = $state(false), busy = $state(false), error = $state(''), review = $state(null), order = $state(null);
  const key = crypto.randomUUID();
  const visibleSelection = $derived(selection ?? selectedIDs);
  const items = $derived(catalog.filter(tariff => Number(quantities[tariff.id]) > 0).map(tariff => ({ tariffID: tariff.id, quantity: Number(quantities[tariff.id]) })));
  const itemIDs = $derived(availableItems.filter(unit => visibleSelection.includes(unit.id)).map(unit => unit.id));
  const selectedWarehouse = $derived(warehouseID || warehouses[0]?.id || '');
  const canReview = $derived((intake ? items.length > 0 && selectedWarehouse : itemIDs.length > 0) && (fulfillment !== 'courier' || address.trim().length >= 8));
  const documentsAvailable = $derived(publicAlpha ? Boolean(documents['privacy-policy']) : Object.keys(documents).length === 3);
  const testCheckout = $derived(publicAlpha && review?.amount > 0);

  function toggleItem(id, checked) {
    selection = checked ? [...itemIDs, id] : itemIDs.filter(value => value !== id);
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    error = '';
    busy = true;
    try {
      if (review) {
        if (!consent) return;
        const result = await onSend({ ...review.input, consent: true, quoteHash: review.hash }, key, review.amount);
        if (!result.ok) error = result.message;
        else order = result.order;
      } else {
        if (!canReview) return;
        const result = await onQuote({
          items, itemIDs, fulfillment, service: fulfillment === 'courier' ? service : 'self',
          ...(intake && { warehouseID: selectedWarehouse }), address, comment,
        });
        if (!result.ok) error = result.message;
        else { review = result.quote; consent = false; }
      }
    } finally { busy = false; }
  }
</script>

<div class="live-page" class:dark={theme === 'halloween'}>
  <AppHeader {theme} {onBack} />
  <main class="live-shell request">
    {#if order}
      <section class="card">
        <h1>Заявка {order.number} принята</h1>
        <p>{publicAlpha ? 'Заявка поступила на виртуальный склад. Передавать вещи не нужно.' : `Сотрудник свяжется с вами по номеру ${phone}, чтобы согласовать передачу.`}</p>
        <button class={buttonVariants()} type="button" onclick={() => onOpen(order.id)}>Открыть заявку</button>
      </section>
    {:else}
      <h1>{intake ? 'Сдать вещи на хранение' : 'Вернуть вещи'}</h1>
      <p>{publicAlpha ? 'Виртуальный склад. Передача вещей и списание денег не выполняются.' : 'Время и условия передачи согласует сотрудник. Онлайн-оплата недоступна.'}</p>
      {#if (!privatePilot && !documentsAvailable) || (intake && (!catalog.length || !warehouses.length))}
        <p role="status">Приём заявок пока недоступен. Обратитесь в поддержку.</p>
        <button class={buttonVariants()} type="button" onclick={() => onSupport()}>Открыть поддержку</button>
      {:else}
        <form class="card fields" onsubmit={submit}>
          {#if review}
            <h2>Проверьте заявку</h2>
            <ul>
              {#each (intake ? review.lines : review.units) as item}
                <li>{item.title}{#if intake} × {item.quantity}{/if}</li>
              {/each}
            </ul>
            <p>{review.logistics.address}</p>
            {#if intake}<p>Хранение в месяц · <strong>{money.format(review.monthly)}</strong></p>{/if}
            {#if review.logistics.fulfillment === 'courier' && !publicAlpha}<p>Время и стоимость выезда согласует сотрудник.</p>{/if}
            <label class="inline">
              <input type="checkbox" required bind:checked={consent} />
              {#if privatePilot || publicAlpha}<span>Подтверждаю параметры тестовой заявки.{#if publicAlpha} <a href={documents['privacy-policy']} target="_blank" rel="noopener noreferrer">Политика конфиденциальности</a>.{/if}</span>
              {:else}<span>Я ознакомился с <a href={documents['user-agreement']} target="_blank" rel="noopener noreferrer">пользовательским соглашением</a>, <a href={documents['privacy-policy']} target="_blank" rel="noopener noreferrer">политикой конфиденциальности</a> и <a href={documents['service-agreement']} target="_blank" rel="noopener noreferrer">соглашением об услугах</a>.</span>{/if}
            </label>
            <div class="actions">
              <button class={buttonVariants()} type="submit" disabled={busy || !consent}>{busy ? 'Обрабатываем…' : testCheckout ? 'Перейти к тестовой оплате' : 'Отправить заявку'}</button>
              <button class={buttonVariants({ variant: 'outline' })} type="button" disabled={busy} onclick={() => { review = null; error = ''; }}>Изменить</button>
            </div>
          {:else}
            <fieldset>
              <legend>Вещи</legend>
              {#if intake}
                {#each catalog as tariff (tariff.id)}
                  <label class="item"><span>{tariff.title} · {money.format(tariff.monthlyPrice)} в месяц</span><input type="number" min="0" max="20" inputmode="numeric" value={quantities[tariff.id] || 0} oninput={event => quantities[tariff.id] = event.currentTarget.value} /></label>
                {/each}
              {:else}
                {#each availableItems as unit (unit.id)}
                  <label class="inline"><input type="checkbox" checked={itemIDs.includes(unit.id)} onchange={event => toggleItem(unit.id, event.currentTarget.checked)} /> {unit.title} · {unit.internalID}</label>
                {:else}
                  <p>Сейчас нет вещей, доступных для возврата.</p>
                {/each}
              {/if}
            </fieldset>
            <label>Способ передачи
              <select bind:value={fulfillment}><option value="pickup">На складе</option><option value="courier">Курьером</option></select>
            </label>
            {#if intake}
              <label>Склад
                <select value={selectedWarehouse} onchange={event => warehouseID = event.currentTarget.value}>
                  {#each warehouses as warehouse (warehouse.id)}<option value={warehouse.id}>{warehouse.name} · {warehouse.address}</option>{/each}
                </select>
              </label>
            {/if}
            {#if fulfillment === 'courier'}
              {#if intake}
                <label>Упаковка<select bind:value={service}><option value="self">Упакую самостоятельно</option><option value="turnkey">Нужна помощь с упаковкой</option></select></label>
              {/if}
              <div><label for="request-address">Адрес</label>
                <AddressInput id="request-address" value={address} suggest={suggestAddress} onChange={value => address = value} />
              </div>
            {/if}
            <label>Комментарий к передаче<textarea bind:value={comment} maxlength="500" rows="3"></textarea></label>
            <p>Телефон для связи · {phone}</p>
            <button class={buttonVariants()} type="submit" disabled={busy || !canReview}>{busy ? 'Проверяем…' : 'Проверить заявку'}</button>
          {/if}
          {#if error}<p role="alert">{error}</p>{/if}
        </form>
      {/if}
    {/if}
  </main>
</div>

<style>
  .request { max-width: 46rem; }
  .fields, fieldset { display: grid; gap: 1rem; }
  fieldset { border: 0; padding: 0; min-width: 0; margin: 0; }
  legend { font-weight: 700; margin-bottom: .75rem; }
  label { display: grid; gap: .4rem; }
  .inline, .actions, .item { display: flex; align-items: baseline; gap: .75rem; }
  .item { justify-content: space-between; }
  .item input { width: 5rem; }
  .actions { flex-wrap: wrap; }
  select, textarea, input[type="number"] { color: inherit; background: var(--ui-card); border: 1px solid var(--ui-line); padding: .65rem; border-radius: .5rem; }
  select, textarea { max-width: 100%; }
  p, li { overflow-wrap: anywhere; }
  a { text-decoration: underline; }
</style>

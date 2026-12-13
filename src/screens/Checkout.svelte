<script>
  import AppHeader from '../components/AppHeader.svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import { onMount } from 'svelte';
  import { CreditCard, CheckCircle, XCircle } from '@lucide/svelte';
  import { api, safe, download } from '../api.js';
  import '../live.css';
  let { id, initialTheme = 'bumblebee', onBack, onComplete, embedded = false } = $props();
  let payment = $state(null), simulation = $state(false), error = $state(''), busy = $state(false);
  async function load() { const r = await safe(() => api(`/v1/payments/${id}`)); if (r.ok === false) error = r.message; else { payment = r.payment; simulation = r.simulation; error = ''; } }
  onMount(() => { void load(); });
  async function result(status) {
    if (busy) return; busy = true; error = '';
    const r = await safe(() => api(`/v1/payments/${id}/simulate`, { result:status }));
    if (r.ok === false) error = r.message; else { payment = r.payment; await onComplete(payment, false); }
    busy = false;
  }
</script>
<svelte:head><title>Тестовая оплата · WHM</title></svelte:head>
<div class:dark={initialTheme === 'halloween'} class:embedded class="live-page"><AppHeader theme={initialTheme} onBack={embedded ? undefined : onBack}
    homeHref="" onClose={embedded ? onBack : undefined} closeLabel="Отменить оплату" />
  <main class="live-shell checkout-shell"><span class="eyebrow">ОПЛАТА</span>
    <svelte:element this={embedded ? 'h2' : 'h1'} class="checkout-title">Подтверждение платежа</svelte:element>
    {#if payment}<section data-slot="card" class="card"><CreditCard size={32} /><h2>{new Intl.NumberFormat('ru-RU', { style:'currency', currency:'RUB', maximumFractionDigits:0 }).format(payment.amount)}</h2><p class="muted">{payment.checkoutKind === 'return' ? 'Обратная доставка вещей' : payment.checkoutKind === 'intake' || payment.orderID ? 'Оформление сдачи на хранение' : 'Изменение тарифа подписки'}</p>
      {#if ['paid','refunded'].includes(payment.status)}<p role="status"><CheckCircle size={20} /> {payment.status === 'refunded' ? 'Тестовый платёж возвращён' : 'Тестовый платёж подтверждён'}</p><div class="actions"><button data-slot="button" class="primary {buttonVariants()}" onclick={() => onComplete(payment, true)}>Продолжить</button><button data-slot="button" class="secondary {buttonVariants({ variant: 'outline' })}" onclick={() => download(`/v1/payments/${id}/receipt`)}>Тестовая квитанция</button></div>
      {:else}<p class="muted">Симулятор платёжного провайдера. Выберите результат. Реквизиты карты не нужны, деньги не списываются.</p>{#if payment.status === 'failed'}<p class="error" role="alert"><XCircle size={18} /> Оплата отклонена. Можно повторить попытку.</p>{/if}<div class="actions"><button data-slot="button" class="primary {buttonVariants()}" disabled={busy || !simulation} onclick={() => result('paid')}>{busy ? 'Подтверждаем…' : 'Симулировать успешную оплату'}</button><button data-slot="button" class="secondary {buttonVariants({ variant: 'outline' })}" disabled={busy || !simulation} onclick={() => result('failed')}>Симулировать отказ</button></div>{/if}
    </section>{:else if !error}<p role="status">Загрузка платежа…</p>{/if}
    {#if error}<p class="error" role="alert">{error}</p><button data-slot="button" class="secondary {buttonVariants({ variant: 'outline' })}" onclick={load}>Повторить загрузку</button>{/if}
  </main>
</div>
<style>
@layer screens {
  .checkout-shell { max-width: 720px; overflow-wrap: anywhere; }
  .checkout-shell .checkout-title { margin: 8px 0 16px; }
  .embedded { min-height: 0; }
  .embedded .live-shell { padding: 20px; }
  .embedded .card { margin: 0; }
}
</style>

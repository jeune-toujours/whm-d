<script>
  import Brand from '$lib/components/Brand.svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import { ArrowRight, CreditCard, Pause } from '@lucide/svelte';
  import BackButton from '../components/BackButton.svelte';
  import { formatMoney } from '../demo.js';

  let {
    simulation = false,
    profile,
    unitCount = 0,
    hasActiveOrder = false,
    initialTheme = 'bumblebee',
    onBack = () => {},
    onPause = async () => ({ ok: true }),
    onOpenPayments = () => {}
  } = $props();

  const plurals = new Intl.PluralRules('ru');
  const unitLabels = { one: 'вещь', few: 'вещи', many: 'вещей', other: 'вещи' };
  let unitLabel = $derived(unitLabels[plurals.select(unitCount)]);
  let busy = $state(false);
  let notice = $state('');
  let pausedHere = $state(false);
  let paused = $derived(pausedHere || profile?.subscriptionStatus === 'paused');
  let pauseBlocked = $derived(unitCount > 0 || hasActiveOrder);

  async function pause() {
    if (pauseBlocked || paused || busy) return;
    notice = '';
    busy = true;
    try {
      const result = await onPause();
      if (result?.ok === false) {
        notice = result.message || 'Не удалось приостановить списания.';
      } else {
        pausedHere = true;
        notice = 'Списания приостановлены.';
      }
    } catch {
      notice = 'Не удалось приостановить списания.';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Оплата хранения · WHM D</title></svelte:head>

<div class:dark={initialTheme === 'halloween'} class="subscription-page">
  <header class="header">
    <BackButton {onBack} />
    <div class="brand"><Brand /></div>
  </header>

  <main class="shell">
    <h1>Оплата хранения</h1>
    <p class="intro">Ежемесячная стоимость зависит от вещей на складе.</p>

    <section data-slot="card" class="current-card">
      <div>
        <h2>Хранение сейчас</h2>
        <p>{unitCount} {unitLabel} на хранении</p>
      </div>
      <div class="current-price">
        <strong>{formatMoney(profile?.monthlyPrice ?? 0)}</strong>
        <span>в месяц</span>
      </div>
      {#if paused || profile?.nextChargeDate}
        <div class="charge-line">
          {paused ? 'Списания приостановлены' : `Следующее списание · ${profile.nextChargeDate}`}
        </div>
      {/if}
    </section>

    <section class="lower-grid" aria-label="Платежи и списания">
      <div data-slot="card" class="info-card">
        <div class="icon"><CreditCard size={20} aria-hidden="true" /></div>
        <h2>История платежей</h2>
        <p>Начисления и доступные чеки по хранению.</p>
        <button data-slot="button" class="text-link {buttonVariants({ variant: 'link', size: 'inline' })}" type="button" onclick={onOpenPayments}>
          Смотреть историю <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
      {#if profile?.subscriptionStatus || !simulation}
        <div data-slot="card" class="info-card">
          <div class="icon"><Pause size={20} aria-hidden="true" /></div>
          <h2>Приостановка списаний</h2>
          <p>Доступна после возврата вещей и завершения заказов.</p>
          <button data-slot="button" class="text-link {buttonVariants({ variant: 'link', size: 'inline' })}" type="button" disabled={busy || pauseBlocked || paused} onclick={pause}>
            {paused ? 'Списания приостановлены' : busy ? 'Приостанавливаем…' : 'Приостановить списания'}
          </button>
        </div>
      {/if}
    </section>
    {#if notice}<p class="notice" role="status">{notice}</p>{/if}
  </main>
</div>

<style>
  @layer screens {
    .subscription-page {
      --bg: #fff;
      --soft: #f8f8f6;
      --line: #e8e8e5;
      --ink: #22221f;
      --muted: #777873;
      min-height: 100dvh;
      background: var(--bg);
      color: var(--ink);
      font: 16px/1.5 'Open Sans', sans-serif;
    }
    .subscription-page.dark {
      --bg: #24231f;
      --soft: #313029;
      --line: #47453d;
      --ink: #f3f0e8;
      --muted: #b2afa5;
    }
    .header { display: flex; align-items: center; gap: 16px; }
    .shell { padding: 0 24px 48px; }
    h1 { margin: 0 0 8px; font-size: clamp(34px, 5vw, 56px); line-height: 1.1; }
    .intro { margin: 0 0 24px; color: var(--muted); }
    .current-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 16px 24px;
      padding: clamp(18px, 4vw, 30px);
      border-radius: 22px;
    }
    .current-card h2 { margin: 0 0 4px; font-size: 1.35rem; }
    .current-card p { margin: 0; }
    .current-price { display: grid; justify-items: end; }
    .current-price strong { font-size: 2rem; line-height: 1.15; font-variant-numeric: tabular-nums; }
    .current-price span { font-size: 0.85rem; }
    .charge-line { grid-column: 1 / -1; border-top: 1px solid #a19e9259; padding-top: 14px; font-size: 0.9rem; }
    .lower-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr)); gap: 16px; margin-top: 24px; }
    .info-card { border: 1px solid var(--line); border-radius: 17px; padding: 20px; }
    .icon { width: 36px; height: 36px; display: grid; place-items: center; background: #fff2c1; border-radius: 9px; color: #5d4b11; }
    .info-card h2 { font-size: 1.1rem; margin: 12px 0 4px; }
    .info-card p { font-size: 0.875rem; color: var(--muted); margin: 0 0 10px; }
    .text-link:disabled { opacity: .6; }
    .notice { padding: 14px 16px; border-radius: 10px; margin: 16px 0 0; background: var(--soft); }
    @media (max-width: 540px) {
      .current-card { grid-template-columns: 1fr; gap: 12px; }
      .current-price { justify-items: start; }
    }
  }
</style>

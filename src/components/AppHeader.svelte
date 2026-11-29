<script>
  import { CircleHelp, Moon, Sun, User, X } from '@lucide/svelte';
  import Brand from '$lib/components/Brand.svelte';
  import { Button } from '$lib/components/ui/button/index.js';
  import BackButton from './BackButton.svelte';

  let {
    theme = 'bumblebee', homeHref = '#/home', mobileBrand = false, onBack, backLabel = 'Назад',
    onSupport, supportLabel = 'Поддержка', onProfile, onClose, closeLabel = 'Закрыть оформление',
    onBrand, step, totalSteps, sticky = false, actions,
  } = $props();

  let dark = $derived(theme === 'halloween');
  let themeLabel = $derived(dark ? 'Включить светлую тему' : 'Включить тёмную тему');

  function toggleTheme() {
    window.dispatchEvent(new CustomEvent('whm-theme-change', { detail: dark ? 'bumblebee' : 'halloween' }));
  }
</script>

<header class="app-header" class:with-progress={step && totalSteps} class:sticky>
  <div class="leading">
    {#if onBack}<BackButton {onBack} label={backLabel} />{/if}
    {#if onBrand}
      <button class="brand" class:desktop-only={!mobileBrand} type="button" aria-label="HIVEBOX.PRO — на главную" onclick={onBrand}><Brand wordmark {dark} /></button>
    {:else if homeHref}
      <a class="brand" class:desktop-only={!mobileBrand} href={homeHref} aria-label="HIVEBOX.PRO — на главную"><Brand wordmark {dark} /></a>
    {:else}
      <span class="brand" class:desktop-only={!mobileBrand}><Brand wordmark {dark} /></span>
    {/if}
  </div>

  {#if step && totalSteps}
    <div class="progress" role="progressbar" aria-label="Этапы оформления" aria-valuemin="1"
      aria-valuemax={totalSteps} aria-valuenow={step} aria-valuetext={`Шаг ${step} из ${totalSteps}`}>
      <span aria-hidden="true">Шаг {step} из {totalSteps}</span>
      <div class="segments" aria-hidden="true">
        {#each Array(totalSteps) as _, index}
          <span class:complete={index < step}></span>
        {/each}
      </div>
    </div>
  {/if}

  <div class="actions">
    {#if onSupport}
      <Button variant="outline" size="icon" aria-label={supportLabel} title={supportLabel} onclick={onSupport}>
        <CircleHelp size={20} aria-hidden="true" />
      </Button>
    {/if}
    <Button variant="outline" size="icon" aria-label={themeLabel} title={themeLabel} onclick={toggleTheme}>
      {#if dark}<Sun size={20} aria-hidden="true" />{:else}<Moon size={20} aria-hidden="true" />{/if}
    </Button>
    {#if onProfile}
      <Button variant="outline" size="icon" aria-label="Профиль и биллинг" title="Профиль и биллинг" onclick={onProfile}>
        <User size={20} aria-hidden="true" />
      </Button>
    {/if}
    {#if onClose}
      <Button variant="outline" size="icon" aria-label={closeLabel} title={closeLabel} onclick={onClose}>
        <X size={20} aria-hidden="true" />
      </Button>
    {/if}
    {@render actions?.()}
  </div>
</header>

<style>
  .app-header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: .375rem;
    min-height: var(--layout-header-height);
    padding: .75rem var(--layout-inset);
    color: var(--ui-foreground);
    background-color: var(--ui-card);
    border-bottom: 1px solid var(--ui-line);
  }
  .app-header.with-progress { grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr); }
  .sticky { position: sticky; inset-block-start: 0; z-index: 30; }
  .leading, .actions { display: flex; align-items: center; gap: .5rem; }
  .actions { justify-self: end; }
  .brand {
    display: grid;
    place-items: center;
    min-height: 2.75rem;
    background: transparent;
    border: 0;
    border-radius: .5rem;
    padding: 0;
    text-decoration: none;
  }
  button.brand { cursor: pointer; }
  .progress {
    display: grid;
    justify-items: center;
    gap: .35rem;
    color: var(--ui-muted-foreground);
    font-size: var(--type-meta);
    font-weight: 650;
    white-space: nowrap;
  }
  .segments { display: flex; gap: .2rem; }
  .segments span { width: .45rem; height: .25rem; border-radius: 999px; background: var(--ui-line); }
  .segments span.complete { background: var(--ui-primary); }
  @media (width < 40rem) {
    .brand.desktop-only { display: none; }
  }
  @media (min-width: 40rem) {
    .app-header { gap: .75rem; }
    .progress { font-size: var(--type-caption); }
    .segments { gap: .3rem; }
    .segments span { width: .9rem; }
  }
</style>

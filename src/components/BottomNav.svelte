<script>
  import { Archive, History, LifeBuoy, UserRound } from '@lucide/svelte';

  let { current } = $props();
  const tabs = [
    { route: 'home', label: 'Мои вещи', icon: Archive, matches: ['home', 'item'] },
    { route: 'history', label: 'История', icon: History, matches: ['history', 'orders', 'order', 'payments'] },
    { route: 'support/help', label: 'Помощь', icon: LifeBuoy, matches: ['support'] },
    { route: 'profile', label: 'Профиль', icon: UserRound, matches: ['profile', 'subscription'] }
  ];
</script>

<nav class="bottom-nav" aria-label="Основная навигация">
  {#each tabs as { route, label, icon: Icon, matches } (route)}
    <a href={'#/' + route} aria-current={matches.includes(current) ? 'page' : undefined}>
      <Icon size={20} aria-hidden="true" />
      <span>{label}</span>
    </a>
  {/each}
</nav>

<style>
  .bottom-nav {
    position: fixed;
    z-index: 25;
    inset-inline: 0;
    inset-block-end: max(.65rem, env(safe-area-inset-bottom));
    width: min(calc(100% - 1.25rem), 32rem);
    margin-inline: auto;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: .25rem;
    padding: .35rem;
    border: 1px solid var(--ui-line);
    border-radius: 1.65rem;
    background: color-mix(in oklab, var(--ui-card) 94%, transparent);
    box-shadow: 0 .5rem 2rem rgb(0 0 0 / .16);
    backdrop-filter: blur(16px);
  }
  a {
    min-height: 3.35rem;
    display: grid;
    grid-template-rows: auto auto;
    place-content: center;
    justify-items: center;
    gap: .25rem;
    padding: .25rem;
    border-radius: 1.25rem;
    color: var(--ui-muted-foreground);
    text-decoration: none;
    font-size: clamp(var(--type-meta), 2.9vw, var(--type-caption));
    line-height: 1.2;
    text-align: center;
  }
  a:hover { color: var(--ui-foreground); background: var(--ui-muted); }
  a[aria-current='page'] {
    color: var(--ui-foreground);
    background: color-mix(in oklab, var(--ui-primary) 17%, var(--ui-card));
    font-weight: 750;
  }
</style>

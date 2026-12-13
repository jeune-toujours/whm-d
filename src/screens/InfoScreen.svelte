<script>
  import AppHeader from '../components/AppHeader.svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import ProductImage from '../components/ProductImage.svelte';
  let { title = 'Документ', description = 'Информация пока недоступна в демонстрационном контуре.', initialTheme = 'bumblebee', live = false, production = false, documentURL, image, homeHref, onBack = () => {} } = $props();
</script>

<svelte:head><title>{title} · Клиентский интерфейс</title></svelte:head>
<div class:dark={initialTheme === 'halloween'} class="info">
  <AppHeader theme={initialTheme} {onBack} {homeHref} />
  <main class="content" class:illustrated={image}>
    {#if image}<div class="error-art"><ProductImage slot={initialTheme === 'halloween' ? `${image}-dark` : image} eager /></div>{/if}
    {#if !production}<span>{live ? 'ТЕСТОВЫЙ КОНТУР' : 'ДЕМО-КОНТУР'}</span>{/if}
    <h1>{title}</h1>
    {#if documentURL}<p><a href={documentURL} target="_blank" rel="noopener noreferrer">Открыть документ</a></p>{:else}<p>{description}</p>{/if}
    <button data-slot="button" class="primary {buttonVariants()}" type="button" onclick={onBack}>Вернуться назад</button>
  </main>
</div>
<style>
@layer screens {
  .info { --bg:#fff; --surface:#fff; --line:#e8e8e5; --ink:#22221f; --muted:#777873; --yellow:#f5c844; min-height:100dvh; background:var(--bg); color:var(--ink); font:16px/1.5 'Open Sans',sans-serif; }
  .info.dark { --bg:#24231f; --surface:#292824; --line:#47453d; --ink:#f3f0e8; --muted:#b2afa5; --yellow:#e6aa35; }
  .content { max-width:800px; margin:12vh auto; padding:0 24px; }
  .content.illustrated { margin-top: 2.5rem; }
  .error-art { width: min(100%, 28rem); margin-bottom: 1.25rem; }
  .content span { font-size:var(--type-meta); letter-spacing:.1em; font-weight:800; color:var(--muted); }
  .content h1 {   margin:10px 0; overflow-wrap:anywhere; }
  .content p { color:var(--muted); max-width:550px; overflow-wrap:anywhere; }
  .primary { margin-top:22px; padding:15px 22px; border:0; border-radius:10px; background:var(--yellow); color:#171717; font-weight:800; }
  @media(max-width:760px) { .content { padding:0 16px; } }
}
</style>

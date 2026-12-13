<script>
  import { documents } from '../documents.js';
  let { production = false, publishedDocuments = {} } = $props();
  const links = $derived(production ? documents.filter(({ slug }) => publishedDocuments[slug]) : documents);
</script>

{#if links.length}
<footer class="app-footer">
  <div class="footer-inner">
    <nav aria-label="Документы">
      {#each links as { slug, title } (slug)}
        <a href={'#/documents/' + slug}>{title}</a>
      {/each}
    </nav>
    {#if !production}<address aria-label="Тестовые контактные данные">
      <span>ООО «Хайвбокс»</span>
      <span>+7 (000) 000-00-00</span>
      <span>support@hivebox.example</span>
      <span>г. Москва, адрес уточняется</span>
    </address>{/if}
  </div>
</footer>
{/if}

<style>
  .app-footer {
    border-block-start: 1px solid var(--ui-line);
    background: var(--ui-card);
    color: var(--ui-muted-foreground);
  }
  .footer-inner {
    width: min(calc(100% - 2 * var(--layout-gutter)), var(--layout-width));
    margin: auto;
    display: grid;
    padding-block: 1rem;
    gap: .7rem;
    font-size: var(--type-secondary);
  }
  nav, address { display: flex; flex-wrap: wrap; column-gap: 1.35rem; }
  address { row-gap: .35rem; font-style: normal; overflow-wrap: anywhere; }
  a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--ui-foreground);
    text-decoration: underline;
    text-underline-offset: .23em;
  }
</style>

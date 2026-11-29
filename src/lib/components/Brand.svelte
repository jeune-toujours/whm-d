<script>
  import symbol from '../../assets/brand/hivebox-symbol.webp';
  import fullLogo from '../../assets/brand/hivebox-full.webp';
  import fullLogoDark from '../../assets/brand/hivebox-full-dark.png';
  import wordmarkLight from '../../assets/brand/hivebox-wordmark-light.png';
  import wordmarkDark from '../../assets/brand/hivebox-wordmark-dark.png';
  let { full = false, wordmark = false, dark = false } = $props();
</script>

{#if full}
  <img class="full-logo" src={dark ? fullLogoDark : fullLogo} alt="HIVEBOX.PRO" width="1000" height="625" translate="no" />
{:else}
  <picture class="brand-logo" class:wordmark>
    {#if wordmark}
      <source media="(min-width: 40rem)" srcset={dark ? wordmarkDark : wordmarkLight}
        width={dark ? 1066 : 1031} height={dark ? 273 : 263} />
    {/if}
    <img src={symbol} alt="HIVEBOX.PRO" width="1112" height="874" translate="no" />
  </picture>
{/if}

<style>
  .brand-logo { display: block; flex: none; }
  .brand-logo img { display: block; width: 3.135rem; height: auto; }
  @media (min-width: 40rem) {
    .wordmark img { width: clamp(9rem, 13vw, 11rem); }
  }
  .full-logo { display: block; width: min(100%, 15rem); height: auto; }
</style>

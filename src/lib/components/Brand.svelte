<script>
  import fullLogo from '../../assets/brand/hivebox-full.webp';
  import fullLogoDark from '../../assets/brand/hivebox-full-dark.png';
  import wordmarkLight from '../../assets/brand/hivebox-wordmark-light.png';
  import wordmarkDark from '../../assets/brand/hivebox-wordmark-dark.png';
  let { full = false, dark = false } = $props();
</script>

{#if full}
  <img class="full-logo" src={dark ? fullLogoDark : fullLogo} alt="HIVEBOX.PRO" width="1000" height="625" translate="no" />
{:else}
  <img class="wordmark" src={dark ? wordmarkDark : wordmarkLight} alt="HIVEBOX.PRO"
    width={dark ? 1066 : 1031} height={dark ? 273 : 263} translate="no" />
{/if}

<style>
  .wordmark { display: block; width: clamp(7.75rem, 38vw, 9.5rem); max-width: 100%; height: auto; }
  @media (min-width: 40rem) {
    .wordmark { width: clamp(9rem, 13vw, 11rem); }
  }
  .full-logo { display: block; width: min(100%, 15rem); height: auto; }
</style>

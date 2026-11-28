<script>
  import symbol from '../../assets/brand/hivebox-symbol.webp';
  import fullLogo from '../../assets/brand/hivebox-full.webp';
  import fullLogoWithBackground from '../../assets/brand/hivebox-full-light-background.webp';
  let { full = false, dark = false } = $props();
</script>

{#if full}
  <img class="full-logo" src={dark ? fullLogoWithBackground : fullLogo} alt="HIVEBOX.PRO" width="1000" height="625" translate="no" />
{:else}
  <img class="brand-symbol" src={symbol} alt="WHM D" width="1112" height="874" translate="no" />
{/if}

<style>
  .brand-symbol { display: block; width: 2.85rem; height: auto; flex: none; }
  .full-logo { display: block; width: min(100%, 15rem); height: auto; border-radius: .85rem; }
</style>

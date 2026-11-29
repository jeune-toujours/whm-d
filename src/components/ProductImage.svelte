<script>
  import { getContext } from 'svelte';
  import { builtInImages, productImagesContext } from '../product-images.js';
  import { clientMediaURL } from '../api.js';

  let { slot, photo, alt = '', class: className = '', eager = false } = $props();
  const images = getContext(productImagesContext);
  let failedPhoto = $state('');
  let failedOverride = $state('');
  let fallback = $derived(builtInImages[slot]);
  let override = $derived(images?.()?.[slot]);
  let photoURL = $derived(photo?.url ? clientMediaURL(photo.url) : '');
  let overrideURL = $derived(override?.url ? clientMediaURL(override.url) : '');
  let usePhoto = $derived(photoURL && photoURL !== failedPhoto);
  let useOverride = $derived(overrideURL && overrideURL !== failedOverride);
</script>

<img
  class="product-image {className}"
  data-product-image={slot}
  src={usePhoto ? photoURL : useOverride ? overrideURL : fallback.url}
  width={usePhoto ? photo.width || undefined : useOverride ? override.width : fallback.width}
  height={usePhoto ? photo.height || undefined : useOverride ? override.height : fallback.height}
  {alt}
  loading={eager ? 'eager' : 'lazy'}
  fetchpriority={eager ? 'high' : 'auto'}
  decoding="async"
  onerror={() => {
    if (usePhoto) failedPhoto = photoURL;
    else if (useOverride) failedOverride = overrideURL;
  }}
/>

<style>
  @layer base {
    img { display: block; width: 100%; height: auto; object-fit: contain; }
  }
</style>

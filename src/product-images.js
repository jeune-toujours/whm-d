import slots from '../backend/src/product-assets/slots.json';

const files = import.meta.glob('../backend/src/product-assets/*.webp', { eager: true, import: 'default', query: '?url' });
export const builtInImages = Object.fromEntries(slots.map(({ slot, width, height }) => [slot, {
  url: files[`../backend/src/product-assets/${slot}.webp`], width, height,
}]));
export const productImagesContext = Symbol('product-images');

export function itemImageSlot(item, dark = false) {
  const code = (item.code || item.id || '').toLowerCase();
  const title = (item.title || '').toLowerCase();
  const box = code.match(/(?:^|-)box-(s|m|l|xl)$/)?.[1] ?? title.match(/^коробка\s+(s|m|l|xl)\b/)?.[1];
  if (box) return `box-${box}`;
  if (/(?:^|-)(?:bike|bicycle)$/.test(code) || /^велосипед/.test(title)) return 'item-bicycle';
  if (/(?:^|-)(?:suitcase|luggage)$/.test(code) || /^чемодан/.test(title)) return 'item-luggage';
  if (/(?:^|-)(?:picture|painting)$/.test(code) || /^(картина|зеркало)/.test(title)) return 'item-painting';
  if (/(?:^|-)(?:clothes|clothing)$/.test(code) || /^одежда/.test(title)) return 'item-clothing';
  if (/(?:^|-)furniture$/.test(code) || /^(мебель|диван|кресло|стул|стол|шкаф|комод)(?:\s|$)/u.test(title)) return 'item-furniture';
  if (/(?:^|-)other$/.test(code) || /^(другое|негабарит)/.test(title)) return 'item-other';
  return dark ? 'item-photo-placeholder-dark' : 'item-photo-placeholder';
}

export function itemPhoto(item) {
  return item.media?.find(file => typeof file.url === 'string' && file.mimeType?.startsWith('image/'))?.url;
}

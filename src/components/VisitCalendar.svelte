<script>
  import { Calendar } from 'bits-ui';
  import { parseDate } from '@internationalized/date';
  import { CalendarDays, ChevronLeft, ChevronRight, X } from '@lucide/svelte';
  import { buttonVariants } from '$lib/components/ui/button/index.js';
  import DialogFrame from '$lib/components/ui/dialog.svelte';

  let { dates, selected, onSelect } = $props();
  let open = $state(false);
  const uid = $props.id();
  const titleId = `${uid}-calendar-title`;
  let available = $derived(dates.filter(date => !date.disabled && !date.soldOut && (!date.slots || date.slots.some(slot => !slot.disabled))));
  let keys = $derived(new Set(available.map(date => date.id)));
  let min = $derived(available.length ? parseDate(available[0].id) : undefined);
  let max = $derived(available.length ? parseDate(available.at(-1).id) : undefined);
  let value = $derived(keys.has(selected) ? parseDate(selected) : undefined);

  function pick(date) {
    if (!date || !keys.has(date.toString())) return;
    onSelect(date.toString());
    open = false;
  }
</script>

<button data-slot="button" type="button" class="calendar-trigger {buttonVariants({ variant: 'outline', size: 'icon' })}"
  aria-label="Выбрать дату в календаре" aria-haspopup="dialog" disabled={!available.length} onclick={() => (open = true)}>
  <CalendarDays size={21} aria-hidden="true" />
</button>

{#if open && min && max}
  <DialogFrame onDismiss={() => (open = false)}>
    {#snippet children(dialogProps)}
      <div {...dialogProps} class="calendar-dialog" role="dialog" aria-labelledby={titleId}>
        <div class="calendar-title">
          <h2 id={titleId}>Выберите дату</h2>
          <button data-slot="button" type="button" class={buttonVariants({ variant: 'outline', size: 'icon' })} aria-label="Закрыть календарь" onclick={() => (open = false)}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <Calendar.Root type="single" {value} placeholder={value ?? min} minValue={min} maxValue={max} locale="ru-RU" weekStartsOn={1} weekdayFormat="short"
          preventDeselect isDateDisabled={date => !keys.has(date.toString())} onValueChange={pick}>
          {#snippet children({ months, weekdays })}
            <Calendar.Header class="calendar-month">
              <Calendar.PrevButton class="month-button" aria-label="Предыдущий месяц"><ChevronLeft size={18} aria-hidden="true" /></Calendar.PrevButton>
              <Calendar.Heading class="month-name" />
              <Calendar.NextButton class="month-button" aria-label="Следующий месяц"><ChevronRight size={18} aria-hidden="true" /></Calendar.NextButton>
            </Calendar.Header>
            {#each months as month (month.value.toString())}
              <Calendar.Grid class="calendar-grid">
                <Calendar.GridHead>
                  <Calendar.GridRow>
                    {#each weekdays as day}
                      <Calendar.HeadCell class="calendar-weekday">{day}</Calendar.HeadCell>
                    {/each}
                  </Calendar.GridRow>
                </Calendar.GridHead>
                <Calendar.GridBody>
                  {#each month.weeks as week}
                    <Calendar.GridRow>
                      {#each week as day (day.toString())}
                        <Calendar.Cell date={day} month={month.value}><Calendar.Day class="calendar-day" /></Calendar.Cell>
                      {/each}
                    </Calendar.GridRow>
                  {/each}
                </Calendar.GridBody>
              </Calendar.Grid>
            {/each}
          {/snippet}
        </Calendar.Root>
      </div>
    {/snippet}
  </DialogFrame>
{/if}

<style>
  .calendar-trigger { flex: none; min-height: 44px; display: grid; place-items: center; }
  .calendar-dialog { width: min(100%, 22rem); padding: .75rem; border-radius: 1rem; }
  .calendar-title {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: .5rem;
    margin-bottom: .65rem;
  }
  .calendar-title h2 { margin: 0; font-size: 1.05rem; }
  .calendar-dialog :global(.calendar-month) { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: .5rem; }
  .calendar-dialog :global(.month-name) { text-align: center; font-weight: 700; }
  .calendar-dialog :global(.month-button) {
    min-height: 44px;
    width: 44px;
    display: grid;
    place-items: center;
    background: var(--ui-card);
    color: var(--ui-foreground);
    border: 1px solid var(--ui-line);
    border-radius: .55rem;
    cursor: pointer;
  }
  .calendar-dialog :global(.month-button:disabled) { opacity: .45; cursor: default; }
  .calendar-dialog :global(.calendar-grid) { width: 100%; table-layout: fixed; border-spacing: 2px; }
  .calendar-dialog :global(.calendar-weekday) { height: 2rem; color: var(--ui-muted-foreground); font-size: .8rem; }
  .calendar-dialog :global(.calendar-day) {
    display: grid;
    min-height: 2.65rem;
    place-items: center;
    border-radius: .55rem;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }
  .calendar-dialog :global(.calendar-day:hover:not([data-disabled])) { background: var(--ui-muted); }
  .calendar-dialog :global(.calendar-day[data-selected]) { background: var(--ui-primary); color: var(--color-primary-foreground); font-weight: 750; }
  .calendar-dialog :global(.calendar-day[data-disabled]) { color: var(--ui-muted-foreground); opacity: .5; cursor: default; }
</style>

'use client'

import { useState } from 'react'
import { ArchiveIntakeAction } from './ArchiveIntakeItem'
import { Button } from './ui/Button'

export type QueueRow = {
  item: { id: string; title: string; internalID: string; barcode: string; statusLabel: string }
  order: { id: string; number: string; clientName: string; visitWindow: string; publicAlpha?: boolean }
}

const selectionLimit = 50

export function WarehouseQueueTable({ rows, canArchive, busy, detailID, openID, onOpen, refresh }: {
  rows: QueueRow[]
  canArchive: boolean
  busy: boolean
  detailID: string
  openID: string | null
  onOpen: (id: string) => void
  refresh: () => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [selection, setSelection] = useState(new Set<string>())
  const [notice, setNotice] = useState('')
  const filter = query.trim().toLocaleLowerCase('ru-RU')
  const visible = filter ? rows.filter(({ item, order }) =>
    [item.title, item.internalID, item.barcode, order.number, order.clientName].some(value =>
      value?.toLocaleLowerCase('ru-RU').includes(filter))) : rows
  const selected = rows.filter(({ item }) => selection.has(item.id))
  const allVisible = visible.length > 0 && visible.every(({ item }) => selection.has(item.id))
  const someVisible = visible.some(({ item }) => selection.has(item.id))

  function toggleSelection(ids: string[], checked: boolean) {
    setNotice('')
    setSelection(current => {
      const next = new Set(rows.filter(({ item }) => current.has(item.id)).map(({ item }) => item.id))
      for (const id of ids) {
        if (!checked) next.delete(id)
        else if (next.size < selectionLimit) next.add(id)
      }
      return next
    })
  }

  return <div className="whm-queue">
    <div className="whm-queue-tools">
      <label>Поиск по очереди
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Заявка, вещь, штрихкод или клиент…" />
      </label>
      {canArchive && <div className="whm-toolbar-actions">
        <span role="status" className="whm-count">Выбрано: {selected.length} из {selectionLimit}</span>
        <ArchiveIntakeAction bulk busy={busy} items={selected.map(({ order, item }) => ({ orderID: order.id, item }))}
          refresh={async count => {
            setSelection(new Set())
            setNotice(count ? `Отправлено в архив: ${count}` : 'Выбранные позиции уже в архиве.')
            await refresh()
          }} />
        {selected.length > 0 && <Button disabled={busy} onClick={() => setSelection(new Set())}>Снять выбор</Button>}
      </div>}
    </div>
    {notice && <p role="status">{notice}</p>}
    {visible.length ? <div className="whm-table-scroll" role="region" aria-label="Таблица складской очереди" tabIndex={0}>
      <table className="whm-queue-table">
        <caption className="whm-visually-hidden">Позиции складской очереди</caption>
        <thead><tr>
          {canArchive && <th scope="col"><input type="checkbox" aria-label="Выбрать видимые позиции"
            checked={allVisible} disabled={busy} ref={input => { if (input) input.indeterminate = someVisible && !allVisible }}
            onChange={e => toggleSelection(visible.map(({ item }) => item.id), e.target.checked)} /></th>}
          <th scope="col">Вещь</th><th scope="col">Заявка</th><th scope="col">Клиент</th><th scope="col">Статус</th><th scope="col">Действие</th>
        </tr></thead>
        <tbody>{visible.map(({ item, order }) => <tr key={item.id} data-selected={selection.has(item.id) || undefined}>
          {canArchive && <td><input type="checkbox" aria-label={`Выбрать ${item.internalID}`} checked={selection.has(item.id)}
            disabled={busy || (!selection.has(item.id) && selected.length >= selectionLimit)}
            onChange={e => toggleSelection([item.id], e.target.checked)} /></td>}
          <th scope="row"><strong>{item.title}</strong><small translate="no">{item.internalID}{item.barcode && ` · ${item.barcode}`}</small></th>
          <td><span translate="no">{order.number}</span>{order.publicAlpha && <small>Тестовая заявка</small>}{order.visitWindow && <small>{order.visitWindow}</small>}</td>
          <td>{order.clientName || 'Клиент'}</td><td>{item.statusLabel}</td>
          <td><Button id={`queue-open-${item.id}`} aria-label={`Открыть ${item.internalID}`}
            aria-controls={openID === item.id ? detailID : undefined} aria-expanded={openID === item.id}
            disabled={busy} onClick={() => onOpen(item.id)}>Открыть</Button></td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="whm-empty">{rows.length ? 'По запросу ничего не найдено.' : 'Очередь пуста.'}</p>}
  </div>
}

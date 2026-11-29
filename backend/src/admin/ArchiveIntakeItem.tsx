'use client'

import { useId, useRef, useState } from 'react'
import { Archive } from 'lucide-react'
import { Button } from './ui/Button'
import { api } from './warehouse-api'

type Item = { id: string; title: string; internalID: string }
export type IntakeSelection = { orderID: string; item: Item }

type Props = {
  items: IntakeSelection[]
  bulk?: boolean
  busy: boolean
  refresh: (archivedCount: number) => Promise<void>
}

export function ArchiveIntakeItem({ orderID, item, busy, refresh }: IntakeSelection & { busy: boolean; refresh: () => Promise<void> }) {
  return <ArchiveIntakeAction items={[{ orderID, item }]} busy={busy} refresh={refresh} />
}

export function ArchiveIntakeAction({ items, bulk = false, busy, refresh }: Props) {
  const title = useId()
  const modal = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [targets, setTargets] = useState<IntakeSelection[]>([])

  return <>
    <Button disabled={busy || !items.length} onClick={() => {
      setTargets(items)
      setError('')
      modal.current?.querySelector('form')?.reset()
      modal.current?.showModal()
    }}>
      <Archive size={17} aria-hidden="true" /> {bulk ? 'В архив выбранные' : 'В архив'}
    </Button>
    <dialog ref={modal} className="whm-archive-dialog" aria-labelledby={title}
      onCancel={event => { if (submitting.current) event.preventDefault() }}>
      <form onSubmit={async event => {
        event.preventDefault()
        if (submitting.current || !targets.length) return
        const reason = String(new FormData(event.currentTarget).get('reason') || '').trim()
        if (!reason) { setError('Укажите причину архивации.'); return }
        submitting.current = true
        setSaving(true)
        setError('')
        try {
          const result = bulk
            ? await api('/v1/warehouse/archive-items', { items: targets.map(({ orderID, item }) => ({ orderID, itemID: item.id })), reason })
            : await api(`/v1/warehouse/orders/${targets[0].orderID}/archive-item`, { itemID: targets[0].item.id, reason })
          modal.current?.close()
          await refresh(result.archivedCount ?? 1)
        } catch (failure) {
          setError((failure as Error).message)
        } finally {
          submitting.current = false
          setSaving(false)
        }
      }}>
        <h2 id={title}>{bulk ? 'Отправить выбранные вещи в архив?' : 'Отправить вещь в архив?'}</h2>
        {bulk ? <>
          <p>Выбрано позиций: <strong>{targets.length}</strong></p>
          <ul className="whm-archive-targets">{targets.map(({ item }) => <li key={item.id}>{item.title} · <span translate="no">{item.internalID}</span></li>)}</ul>
          <p>Причина сохранится у каждой выбранной позиции. Заявки без принятых и ожидаемых вещей закроются.</p>
        </> : targets[0] && <>
          <p><strong>{targets[0].item.title}</strong> · <span translate="no">{targets[0].item.internalID}</span></p>
          <p>Склад перестанет ждать эту вещь. Если в заявке не останется вещей для приёмки или размещения, заявка закроется.</p>
        </>}
        <label>Причина архивации
          <textarea name="reason" required readOnly={saving} maxLength={500} placeholder="Например, клиент не привёз вещь…" />
        </label>
        {error && <p className="whm-error" role="alert">{error}</p>}
        <div className="whm-toolbar-actions">
          <Button disabled={saving} onClick={() => modal.current?.close()}>Оставить в очереди</Button>
          <Button variant="default" type="submit" disabled={saving}>{saving ? 'Архивируем…' : 'Подтвердить архивацию'}</Button>
        </div>
      </form>
    </dialog>
  </>
}

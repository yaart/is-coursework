import { useEffect, useState } from 'react';
import { api, query } from '../../api.js';
import { PatientPicker } from '../../components/BookingForm.jsx';
import { Badge, Card, EmptyState, ErrorText, Field, Notice, PageHeader, Pagination, Spinner, Table, pageSlice } from '../../components/ui.jsx';
import { addDays, fmtDateTime, toIsoOffset } from '../../lib.js';
import { useConfirm } from '../../components/ConfirmDialog.jsx';

function initialForm() {
  return {
    patientId: null,
    specialtyId: '',
    bookingType: 'self',
    careActionId: '',
    preferredFrom: `${addDays(1)}T09:00`,
    preferredUntil: `${addDays(21)}T18:00`,
  };
}

export default function RegistrarWaitlist() {
  const confirm = useConfirm();
  const [specialties, setSpecialties] = useState([]);
  const [entries, setEntries] = useState([]);
  const [status, setStatus] = useState('waiting');
  const [specialtyFilter, setSpecialtyFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [status, specialtyFilter, entries.length]);
  const [form, setForm] = useState(initialForm());
  const [careActions, setCareActions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [offer, setOffer] = useState({
    specialtyId: '',
    entryId: '',
    from: `${addDays(1)}T00:00`,
    until: `${addDays(21)}T23:59`,
  });
  const [slots, setSlots] = useState([]);
  const [slotId, setSlotId] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [sp, list] = await Promise.all([
        api('/catalog/specialties'),
        api(`/waitlist${query({ status: status || undefined, specialtyId: specialtyFilter || undefined })}`),
      ]);
      setSpecialties(sp);
      setEntries(list);
      if (!form.specialtyId && sp.length > 0) {
        const preferred = sp.find((item) => item.selfBookingAllowed) || sp[0];
        setForm((current) => ({ ...current, specialtyId: String(preferred.id) }));
        setOffer((current) => ({ ...current, specialtyId: String(preferred.id) }));
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [status, specialtyFilter]);

  useEffect(() => {
    setForm((current) => ({ ...current, careActionId: '' }));
    if (form.bookingType === 'self' || !form.patientId || !form.specialtyId) {
      setCareActions([]);
      return;
    }
    api(`/catalog/care-actions${query({
      patientId: form.patientId,
      kind: form.bookingType,
      specialtyId: form.specialtyId,
    })}`).then(setCareActions).catch(() => setCareActions([]));
  }, [form.bookingType, form.patientId, form.specialtyId]);

  const waitingInSpecialty = entries.filter((entry) => entry.status === 'waiting'
    && (!offer.specialtyId || String(entry.specialtyId) === String(offer.specialtyId)));

  async function join(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const entry = await api('/waitlist', {
        method: 'POST',
        body: {
          patientId: form.patientId,
          specialtyId: Number(form.specialtyId),
          bookingType: form.bookingType,
          careActionId: form.bookingType === 'self' ? null : Number(form.careActionId),
          preferredFrom: toIsoOffset(form.preferredFrom),
          preferredUntil: toIsoOffset(form.preferredUntil),
        },
      });
      setNotice(`Пациент добавлен в лист ожидания. Позиция: ${entry.queuePosition ?? '—'}.`);
      setForm(initialForm());
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelEntry(id) {
    const confirmed = await confirm({
      title: 'Отмена заявки',
      message: 'Отменить заявку в листе ожидания?',
      detail: 'Пациент больше не получит автоматические предложения по этой заявке.',
      confirmLabel: 'Отменить заявку',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await api(`/waitlist/${id}/cancel`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadSlots() {
    const entry = entries.find((item) => String(item.id) === String(offer.entryId));
    if (!entry) {
      setError('Выберите заявку, для которой ищете слот');
      return;
    }
    setSlotsLoading(true);
    setSlotId('');
    setError('');
    try {
      const result = await api(`/catalog/slots${query({
        specialtyId: offer.specialtyId,
        bookingType: entry.bookingType,
        careActionId: entry.careActionId || undefined,
        patientId: entry.patientId,
        from: toIsoOffset(offer.from),
        until: toIsoOffset(offer.until),
      })}`);
      setSlots(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setSlotsLoading(false);
    }
  }

  async function offerSlot() {
    if (!slotId) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api(`/waitlist/offer-slot/${slotId}`, { method: 'POST' });
      if (result.offered) {
        setNotice(`Слот предложен пациенту ${result.hold.patientName}: ${fmtDateTime(result.hold.startsAt)}. Действует до ${fmtDateTime(result.hold.expiresAt)}.`);
      } else {
        setNotice(result.message || 'Подходящих пациентов нет');
      }
      setSlotId('');
      setSlots((current) => current.filter((slot) => slot.slotId !== Number(slotId)));
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Регистратура"
        title="Лист ожидания"
        description="Постановка пациента в очередь и предложение освободившихся слотов. Медицинские данные пациентов регистратуре недоступны."
      />

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <div className="page-grid two-columns">
        <Card title="Добавить пациента в лист ожидания">
          <form className="form-grid" onSubmit={join}>
            <Field label="Пациент" required>
              <PatientPicker value={form.patientId} onChange={(id) => setForm((current) => ({ ...current, patientId: id }))} />
            </Field>
            <div className="form-row two">
              <Field label="Специальность" required>
                <select
                  value={form.specialtyId}
                  onChange={(event) => setForm((current) => ({ ...current, specialtyId: event.target.value }))}
                  required
                >
                  {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
              <Field label="Тип записи" required>
                <select
                  value={form.bookingType}
                  onChange={(event) => setForm((current) => ({ ...current, bookingType: event.target.value }))}
                >
                  <option value="self">Самостоятельно</option>
                  <option value="referral">По направлению</option>
                  <option value="followup">Повторный приём</option>
                </select>
              </Field>
            </div>
            {form.bookingType !== 'self' && (
              <Field label="Назначение" required>
                <select
                  value={form.careActionId}
                  onChange={(event) => setForm((current) => ({ ...current, careActionId: event.target.value }))}
                  required
                >
                  <option value="">Выберите назначение</option>
                  {careActions.map((item) => <option key={item.actionId} value={item.actionId}>{item.title}</option>)}
                </select>
              </Field>
            )}
            <div className="form-row two">
              <Field label="Удобно с" required>
                <input
                  type="datetime-local"
                  value={form.preferredFrom}
                  onChange={(event) => setForm((current) => ({ ...current, preferredFrom: event.target.value }))}
                  required
                />
              </Field>
              <Field label="Удобно до" required>
                <input
                  type="datetime-local"
                  value={form.preferredUntil}
                  onChange={(event) => setForm((current) => ({ ...current, preferredUntil: event.target.value }))}
                  required
                />
              </Field>
            </div>
            <button type="submit" className="button primary" disabled={busy || !form.patientId}>
              {busy ? 'Сохраняем…' : 'Добавить в лист ожидания'}
            </button>
          </form>
        </Card>

        <Card title="Предложить освободившийся слот" subtitle="Система выберет первого подходящего пациента по FIFO">
          <div className="form-row two">
            <Field label="Специальность" required>
              <select
                value={offer.specialtyId}
                onChange={(event) => setOffer((current) => ({ ...current, specialtyId: event.target.value, entryId: '' }))}
              >
                {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <Field label="Заявка для поиска слотов" hint="нужна для проверки пересечений">
              <select value={offer.entryId} onChange={(event) => setOffer((current) => ({ ...current, entryId: event.target.value }))}>
                <option value="">Выберите заявку</option>
                {waitingInSpecialty.map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.patientName} · {entry.bookingType}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="form-row two">
            <Field label="С">
              <input type="datetime-local" value={offer.from} onChange={(event) => setOffer((current) => ({ ...current, from: event.target.value }))} />
            </Field>
            <Field label="По">
              <input type="datetime-local" value={offer.until} onChange={(event) => setOffer((current) => ({ ...current, until: event.target.value }))} />
            </Field>
          </div>
          <div className="form-actions left">
            <button type="button" className="button secondary" onClick={loadSlots} disabled={slotsLoading || !offer.entryId}>
              {slotsLoading ? 'Ищем…' : 'Найти свободные слоты'}
            </button>
          </div>
          {slots.length > 0 && (
            <>
              <div className="slot-grid">
                {slots.map((slot) => (
                  <button
                    type="button"
                    key={slot.slotId}
                    className={String(slotId) === String(slot.slotId) ? 'slot active' : 'slot'}
                    onClick={() => setSlotId(slot.slotId)}
                  >
                    <strong>{fmtDateTime(slot.startsAt)}</strong>
                    <span>{slot.doctorName}</span>
                  </button>
                ))}
              </div>
              <button type="button" className="button primary" onClick={offerSlot} disabled={busy || !slotId}>
                Предложить выбранный слот
              </button>
            </>
          )}
          {!slotsLoading && slots.length === 0 && offer.entryId && (
            <p className="muted small">Свободных слотов в периоде нет или заявка не подходит по типу записи.</p>
          )}
        </Card>
      </div>

      <Card title="Лист ожидания" actions={<button type="button" className="button small ghost" onClick={load}>Обновить</button>}>
        <div className="filter-bar">
          <Field label="Статус">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Все</option>
              <option value="waiting">Ожидают</option>
              <option value="offered">Предложено</option>
              <option value="accepted">Принято</option>
              <option value="cancelled">Отменено</option>
              <option value="expired">Истекло</option>
            </select>
          </Field>
          <Field label="Специальность">
            <select value={specialtyFilter} onChange={(event) => setSpecialtyFilter(event.target.value)}>
              <option value="">Все</option>
              {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </Field>
        </div>
        {loading ? <Spinner /> : entries.length === 0 ? <EmptyState title="Заявок нет" /> : (
          <>
          <Table head={['Пациент', 'Специальность', 'Тип', 'Период', 'Позиция', 'Статус', 'Создана', '']}>
            {pageSlice(entries, page, pageSize).map((entry) => (
              <tr key={entry.id}>
                <td>{entry.patientName}</td>
                <td>{entry.specialtyName}</td>
                <td>{entry.bookingType === 'self' ? 'Самостоятельно' : entry.bookingType === 'referral' ? 'По направлению' : 'Повторный приём'}</td>
                <td>{fmtDateTime(entry.preferredFrom)} — {fmtDateTime(entry.preferredUntil)}</td>
                <td>{entry.queuePosition ?? '—'}</td>
                <td><Badge value={entry.status} /></td>
                <td>{fmtDateTime(entry.createdAt)}</td>
                <td>
                  {entry.status === 'waiting' && (
                    <button type="button" className="link-button danger" onClick={() => cancelEntry(entry.id)}>Отменить</button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <Pagination total={entries.length} page={page} pageSize={pageSize} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}

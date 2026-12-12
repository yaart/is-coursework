import { useEffect, useState } from 'react';
import { api, query } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { addDays, fmtDateTime, toIsoOffset } from '../../lib.js';
import { Badge, Card, EmptyState, ErrorText, Field, Notice, Pagination, Spinner, Table, pageSlice } from '../../components/ui.jsx';
import { useConfirm } from '../../components/ConfirmDialog.jsx';

function defaultFrom() {
  return `${addDays(1)}T09:00`;
}

function defaultUntil() {
  return `${addDays(14)}T18:00`;
}

export default function PatientWaitlist() {
  const confirm = useConfirm();
  const { user } = useAuth();
  const [specialties, setSpecialties] = useState([]);
  const [entries, setEntries] = useState([]);
  const [offers, setOffers] = useState([]);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [entries.length]);
  const [form, setForm] = useState({
    specialtyId: '',
    bookingType: 'self',
    careActionId: '',
    preferredFrom: defaultFrom(),
    preferredUntil: defaultUntil(),
  });
  const [careActions, setCareActions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    try {
      const [sp, list, offerList] = await Promise.all([
        api('/catalog/specialties'),
        api('/waitlist'),
        api('/waitlist/offers'),
      ]);
      setSpecialties(sp);
      setEntries(list);
      setOffers(offerList);
      if (!form.specialtyId && sp.length > 0) {
        const preferred = sp.find((item) => item.selfBookingAllowed) || sp[0];
        setForm((current) => ({ ...current, specialtyId: String(preferred.id) }));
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
  }, []);

  useEffect(() => {
    setForm((current) => ({ ...current, careActionId: '' }));
    if (form.bookingType === 'self' || !form.specialtyId) {
      setCareActions([]);
      return;
    }
    api(`/catalog/care-actions${query({
      patientId: user.patientId,
      kind: form.bookingType,
      specialtyId: form.specialtyId,
    })}`).then(setCareActions).catch(() => setCareActions([]));
  }, [form.bookingType, form.specialtyId, user.patientId]);

  const specialty = specialties.find((item) => String(item.id) === String(form.specialtyId));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const entry = await api('/waitlist', {
        method: 'POST',
        body: {
          specialtyId: Number(form.specialtyId),
          bookingType: form.bookingType,
          careActionId: form.bookingType === 'self' ? null : Number(form.careActionId),
          preferredFrom: toIsoOffset(form.preferredFrom),
          preferredUntil: toIsoOffset(form.preferredUntil),
        },
      });
      setNotice(`Вы в листе ожидания. Позиция в очереди: ${entry.queuePosition ?? '—'}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function act(holdId, action) {
    setBusy(true);
    try {
      await api(`/waitlist/holds/${holdId}/${action}`, { method: 'POST' });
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
      message: 'Убрать заявку из листа ожидания?',
      detail: 'Автоматические предложения слота по этой заявке прекратятся.',
      confirmLabel: 'Убрать заявку',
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

  if (loading) return <Spinner />;

  return (
    <div className="page-grid two-columns">
      <Card title="Встать в лист ожидания" subtitle="Система предложит первый подходящий освободившийся слот">
        <form className="form-grid" onSubmit={submit}>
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
          {form.bookingType !== 'self' && (
            <Field label="Назначение" required>
              <select
                value={form.careActionId}
                onChange={(event) => setForm((current) => ({ ...current, careActionId: event.target.value }))}
                required
              >
                <option value="">Выберите назначение</option>
                {careActions.map((item) => (
                  <option key={item.actionId} value={item.actionId}>{item.title} · {item.episodeTitle}</option>
                ))}
              </select>
            </Field>
          )}
          {specialty && form.bookingType === 'self' && !specialty.selfBookingAllowed && (
            <Notice tone="warn">Для этой специальности самостоятельная запись недоступна.</Notice>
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
          <ErrorText>{error}</ErrorText>
          <Notice tone="success">{notice}</Notice>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'Сохраняем…' : 'Встать в лист ожидания'}
          </button>
        </form>
      </Card>

      <Card title="Активные предложения" subtitle="Предложение действует 30 минут">
        {offers.length === 0 && <EmptyState title="Предложений нет">Когда подходящий слот освободится, он появится здесь и в уведомлениях.</EmptyState>}
        <div className="offer-list">
          {offers.map((offer) => (
            <div className="offer-card" key={offer.holdId}>
              <div>
                <strong>{fmtDateTime(offer.startsAt)}</strong>
                <span>{offer.doctorName} · {offer.specialtyName}</span>
                <small>Действует до {fmtDateTime(offer.expiresAt)}</small>
              </div>
              <div className="row-actions">
                <button type="button" className="button small primary" disabled={busy} onClick={() => act(offer.holdId, 'confirm')}>Подтвердить</button>
                <button type="button" className="button small ghost" disabled={busy} onClick={() => act(offer.holdId, 'decline')}>Отказаться</button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Мои заявки" className="span-two">
        {entries.length === 0 && <EmptyState title="Заявок нет" />}
        {entries.length > 0 && (
          <>
          <Table head={['Специальность', 'Тип', 'Период ожидания', 'Позиция', 'Статус', 'Подана', '']}>
            {pageSlice(entries, page, pageSize).map((entry) => (
              <tr key={entry.id}>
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

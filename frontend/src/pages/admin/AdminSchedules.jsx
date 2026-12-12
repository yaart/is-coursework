import { useEffect, useMemo, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { addDays, fmtDate, fmtTime, toDateTimeInput, toIsoOffset, today } from '../../lib.js';
import {
  Badge, Card, EmptyState, ErrorText, Field, Modal, Notice, PageHeader, Pagination, Spinner, Table, pageSlice,
} from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { useConfirm } from '../../components/ConfirmDialog.jsx';

const EMPTY = {
  doctorId: '',
  specialtyId: '',
  workDate: today(),
  startTime: '09:00',
  endTime: '12:00',
  slotMinutes: 30,
  releaseAt: '',
  breaks: [],
  selfQuota: 0,
  referralQuota: 0,
  followupQuota: 0,
};

function minutes(value) {
  if (!value) return 0;
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

function countSlots(form) {
  const start = minutes(form.startTime);
  const end = minutes(form.endTime);
  const step = Number(form.slotMinutes) || 30;
  if (!start || !end || end <= start || step < 5) return 0;
  let count = 0;
  for (let t = start; t + step <= end; t += step) {
    const overlap = (form.breaks || []).some((br) => br.start && br.end
      && t < minutes(br.end) && t + step > minutes(br.start));
    if (!overlap) count += 1;
  }
  return count;
}

export default function AdminSchedules() {
  const confirm = useConfirm();
  const [schedules, setSchedules] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [doctorSpecialties, setDoctorSpecialties] = useState([]);
  const [from, setFrom] = useState(addDays(-7));
  const [to, setTo] = useState(addDays(60));
  const [doctorFilter, setDoctorFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [modalError, setModalError] = useState('');
  const [slotsFor, setSlotsFor] = useState(null);
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [quotasFor, setQuotasFor] = useState(null);
  const [quotaForm, setQuotaForm] = useState({ selfQuota: 0, referralQuota: 0, followupQuota: 0 });

  const firstLoad = useRef(true);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [schedules.length, doctorFilter, from, to]);

  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const [list, doctorList] = await Promise.all([
        api(`/schedules${query({
          from,
          to,
          doctorId: doctorFilter || undefined,
        })}`),
        api('/catalog/doctors'),
      ]);
      setSchedules(list);
      setDoctors(doctorList);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load({ quiet: !firstLoad.current });
    firstLoad.current = false;
  }, [from, to, doctorFilter]);

  useEffect(() => {
    if (!form.doctorId) {
      setDoctorSpecialties([]);
      return;
    }
    api(`/catalog/doctors/${form.doctorId}/specialties`)
      .then((result) => {
        setDoctorSpecialties(result);
        if (result.length > 0 && !result.some((item) => String(item.id) === String(form.specialtyId))) {
          setForm((current) => ({ ...current, specialtyId: String(result[0].id) }));
        }
      })
      .catch(() => setDoctorSpecialties([]));
  }, [form.doctorId]);

  const slotCount = useMemo(() => countSlots(form), [form]);
  const quotaSum = Number(form.selfQuota) + Number(form.referralQuota) + Number(form.followupQuota);

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY, workDate: today(), releaseAt: '' });
    setModalError('');
    setFormOpen(true);
  }

  async function openEdit(row) {
    setModalError('');
    try {
      const details = await api(`/schedules/${row.scheduleId}`);
      setEditing(details);
      setForm({
        doctorId: String(details.doctorId),
        specialtyId: String(details.specialtyId),
        workDate: details.workDate,
        startTime: details.startTime?.slice(0, 5) || '09:00',
        endTime: details.endTime?.slice(0, 5) || '12:00',
        slotMinutes: details.slotMinutes,
        releaseAt: toDateTimeInput(details.releaseAt),
        breaks: (details.breaks || []).map((item) => ({ start: item.start?.slice(0, 5), end: item.end?.slice(0, 5) })),
        selfQuota: quotaOf(details, 'self'),
        referralQuota: quotaOf(details, 'referral'),
        followupQuota: quotaOf(details, 'followup'),
      });
      setFormOpen(true);
    } catch (err) {
      setError(err.message);
    }
  }

  function quotaOf(row, type) {
    return row.quotas?.find((item) => item.bookingType === type)?.slotLimit || 0;
  }

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateBreak(index, key, value) {
    setForm((current) => ({
      ...current,
      breaks: current.breaks.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    }));
  }

  async function submit(event) {
    event.preventDefault();
    setModalError('');
    if (slotCount > 0 && quotaSum !== slotCount) {
      setModalError(`Сумма квот (${quotaSum}) должна равняться числу слотов (${slotCount}).`);
      return;
    }
    setBusy(true);
    try {
      const body = {
        doctorId: Number(form.doctorId),
        specialtyId: Number(form.specialtyId),
        workDate: form.workDate,
        startTime: form.startTime,
        endTime: form.endTime,
        slotMinutes: Number(form.slotMinutes),
        releaseAt: form.releaseAt ? toIsoOffset(form.releaseAt) : null,
        breaks: form.breaks.filter((item) => item.start && item.end),
        selfQuota: Number(form.selfQuota),
        referralQuota: Number(form.referralQuota),
        followupQuota: Number(form.followupQuota),
      };
      if (editing) {
        await api(`/schedules/${editing.scheduleId}`, { method: 'PUT', body });
        setNotice('Расписание изменено');
      } else {
        await api('/schedules', { method: 'POST', body });
        setNotice('Расписание создано, слоты сгенерированы');
      }
      setFormOpen(false);
      await load({ quiet: true });
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(row) {
    const confirmed = await confirm({
      title: 'Удаление расписания',
      message: `Удалить расписание на ${row.workDate}?`,
      detail: 'Вместе с расписанием будут удалены его свободные слоты. При наличии записей удаление недоступно.',
      confirmLabel: 'Удалить расписание',
    });
    if (!confirmed) return;
    try {
      await api(`/schedules/${row.scheduleId}`, { method: 'DELETE' });
      setNotice('Расписание удалено');
      await load({ quiet: true });
    } catch (err) {
      setError(err.message);
    }
  }

  async function openSlots(row) {
    setSlotsFor(row);
    setSlotsLoading(true);
    try {
      setSlots(await api(`/schedules/${row.scheduleId}/slots`));
    } catch (err) {
      setError(err.message);
    } finally {
      setSlotsLoading(false);
    }
  }

  function openQuotas(row) {
    setQuotasFor(row);
    setQuotaForm({
      selfQuota: quotaOf(row, 'self'),
      referralQuota: quotaOf(row, 'referral'),
      followupQuota: quotaOf(row, 'followup'),
    });
  }

  async function saveQuotas(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api(`/schedules/${quotasFor.scheduleId}/quotas`, {
        method: 'PUT',
        body: {
          selfQuota: Number(quotaForm.selfQuota),
          referralQuota: Number(quotaForm.referralQuota),
          followupQuota: Number(quotaForm.followupQuota),
        },
      });
      setQuotasFor(null);
      setNotice('Квоты обновлены');
      await load({ quiet: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Администрирование"
        title="Расписания врачей"
        description="Слоты генерируются автоматически с учётом перерывов; квоты ограничивают самостоятельную запись и направления."
        actions={(
          <>
            <button type="button" className="button ghost" onClick={() => load({ quiet: true })} disabled={refreshing}>
              <Icon name="refresh" size={16} />
              {refreshing ? 'Обновляем…' : 'Обновить'}
            </button>
            <button type="button" className="button primary" onClick={openCreate}>
              <Icon name="plus" size={16} />
              Новое расписание
            </button>
          </>
        )}
      />

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <Card
        title="Расписания"
        subtitle="Данные не исчезают при обновлении; изменения квот и расписаний доступны в строке"
      >
        <div className="filter-bar">
          <Field label="С даты"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="По дату"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Field label="Врач">
            <select value={doctorFilter} onChange={(event) => setDoctorFilter(event.target.value)}>
              <option value="">Все врачи</option>
              {doctors.map((doctor) => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}
            </select>
          </Field>
        </div>

        {loading ? <Spinner /> : schedules.length === 0 ? <EmptyState title="Расписаний за период нет" icon="calendar" /> : (
          <>
          <Table head={['Дата', 'Врач', 'Специальность', 'Рабочий день', 'Слоты', 'Квоты (сам./напр./повт.)', '']}>
            {pageSlice(schedules, page, pageSize).map((row) => (
              <tr key={row.scheduleId}>
                <td>{fmtDate(row.workDate)}</td>
                <td>{row.doctorName}</td>
                <td>{row.specialtyName}</td>
                <td>{row.startTime?.slice(0, 5)}–{row.endTime?.slice(0, 5)} · {row.slotMinutes} мин</td>
                <td>
                  <strong>{row.occupied} / {row.slotCount}</strong>
                  <small className="cell-sub">занято</small>
                </td>
                <td>
                  {quotaOf(row, 'self')} / {quotaOf(row, 'referral')} / {quotaOf(row, 'followup')}
                </td>
                <td>
                  <div className="row-actions">
                    <button type="button" className="link-button" onClick={() => openSlots(row)}>Слоты</button>
                    <button type="button" className="link-button" onClick={() => openQuotas(row)}>Квоты</button>
                    <button type="button" className="link-button" onClick={() => openEdit(row)}>Изменить</button>
                    <button type="button" className="link-button danger" onClick={() => remove(row)}>Удалить</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
          <Pagination total={schedules.length} page={page} pageSize={pageSize} onChange={setPage} />
          </>
        )}
        {refreshing && !loading && <p className="section-note">Обновляем данные…</p>}
      </Card>

      {formOpen && (
        <Modal title={editing ? 'Изменение расписания' : 'Новое расписание'} onClose={() => setFormOpen(false)} wide footer={
          <div className="form-actions">
            <button type="submit" form="schedule-form" className="button primary" disabled={busy}>
              {busy ? 'Сохраняем…' : editing ? 'Сохранить' : 'Создать расписание'}
            </button>
            <button type="button" className="button ghost" onClick={() => setFormOpen(false)}>Отмена</button>
          </div>
        }>
          <form id="schedule-form" className="form-grid" onSubmit={submit}>
            <div className="form-row three">
              <Field label="Врач" required>
                <select value={form.doctorId} onChange={(event) => update('doctorId', event.target.value)} required>
                  <option value="">Выберите…</option>
                  {doctors.map((doctor) => <option key={doctor.doctorId} value={doctor.doctorId}>{doctor.fullName}</option>)}
                </select>
              </Field>
              <Field label="Специальность" required>
                <select value={form.specialtyId} onChange={(event) => update('specialtyId', event.target.value)} required>
                  <option value="">Выберите…</option>
                  {doctorSpecialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
              <Field label="Дата" required>
                <input type="date" value={form.workDate} onChange={(event) => update('workDate', event.target.value)} required />
              </Field>
            </div>
            <div className="form-row four">
              <Field label="Начало" required>
                <input type="time" value={form.startTime} onChange={(event) => update('startTime', event.target.value)} required />
              </Field>
              <Field label="Конец" required>
                <input type="time" value={form.endTime} onChange={(event) => update('endTime', event.target.value)} required />
              </Field>
              <Field label="Длительность, мин" required>
                <input
                  type="number"
                  min="5"
                  max="240"
                  value={form.slotMinutes}
                  onChange={(event) => update('slotMinutes', event.target.value)}
                  required
                />
              </Field>
              <Field label="Слоты открываются">
                <input type="datetime-local" value={form.releaseAt} onChange={(event) => update('releaseAt', event.target.value)} />
              </Field>
            </div>

            <div className="card inset">
              <div className="card-head">
                <strong>Перерывы</strong>
                <button type="button" className="link-button" onClick={() => update('breaks', [...form.breaks, { start: '', end: '' }])}>
                  + Добавить перерыв
                </button>
              </div>
              {form.breaks.length === 0 && <p className="muted small">Перерывов нет</p>}
              {form.breaks.map((item, index) => (
                <div className="form-row three" key={index}>
                  <Field label="С">
                    <input type="time" value={item.start} onChange={(event) => updateBreak(index, 'start', event.target.value)} />
                  </Field>
                  <Field label="По">
                    <input type="time" value={item.end} onChange={(event) => updateBreak(index, 'end', event.target.value)} />
                  </Field>
                  <div className="field">
                    <span className="field-label">&nbsp;</span>
                    <button
                      type="button"
                      className="button small ghost"
                      onClick={() => update('breaks', form.breaks.filter((_, i) => i !== index))}
                    >
                      Удалить
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <Notice tone={slotCount > 0 && quotaSum === slotCount ? 'success' : 'warn'}>
              Расчётное число слотов: <b>{slotCount}</b>. Сумма квот: <b>{quotaSum}</b>. Сумма должна совпадать,
              иначе сервер отклонит расписание.
            </Notice>

            <div className="form-row three">
              <Field label="Квота самостоятельной записи" required>
                <input type="number" min="0" value={form.selfQuota} onChange={(event) => update('selfQuota', event.target.value)} required />
              </Field>
              <Field label="Квота по направлениям" required>
                <input type="number" min="0" value={form.referralQuota} onChange={(event) => update('referralQuota', event.target.value)} required />
              </Field>
              <Field label="Квота повторных приёмов" required>
                <input type="number" min="0" value={form.followupQuota} onChange={(event) => update('followupQuota', event.target.value)} required />
              </Field>
            </div>

            <ErrorText>{modalError}</ErrorText>
          </form>
        </Modal>
      )}

      {slotsFor && (
        <Modal title={`Слоты · ${slotsFor.doctorName}, ${fmtDate(slotsFor.workDate)}`} onClose={() => setSlotsFor(null)} wide footer={
          <button type="button" className="button ghost" onClick={() => setSlotsFor(null)}>Закрыть</button>
        }>
          {slotsLoading ? <Spinner /> : slots.length === 0 ? <EmptyState title="Слотов нет" /> : (
            <Table head={['Время', 'Статус', 'Пациент', 'Запись']} compact>
              {slots.map((slot) => (
                <tr key={slot.slotId}>
                  <td>{fmtTime(slot.startsAt)}–{fmtTime(slot.endsAt)}</td>
                  <td>{slot.appointmentId ? <Badge value={slot.status} /> : <Badge value="accepted">Свободен</Badge>}</td>
                  <td>{slot.patientName || '—'}</td>
                  <td>{slot.appointmentId ? `№${slot.appointmentId}` : '—'}</td>
                </tr>
              ))}
            </Table>
          )}
        </Modal>
      )}

      {quotasFor && (
        <Modal title={`Квоты · ${quotasFor.doctorName}, ${fmtDate(quotasFor.workDate)}`} onClose={() => setQuotasFor(null)} footer={
          <div className="form-actions">
            <button type="submit" form="quota-form" className="button primary" disabled={busy}>Сохранить</button>
            <button type="button" className="button ghost" onClick={() => setQuotasFor(null)}>Отмена</button>
          </div>
        }>
          <form id="quota-form" className="form-grid" onSubmit={saveQuotas}>
            <p className="muted">Сумма квот должна равняться числу слотов: <b>{quotasFor.slotCount}</b>.</p>
            <div className="form-row three">
              <Field label="Самостоятельная" required>
                <input type="number" min="0" value={quotaForm.selfQuota} onChange={(event) => setQuotaForm((current) => ({ ...current, selfQuota: event.target.value }))} required />
              </Field>
              <Field label="По направлениям" required>
                <input type="number" min="0" value={quotaForm.referralQuota} onChange={(event) => setQuotaForm((current) => ({ ...current, referralQuota: event.target.value }))} required />
              </Field>
              <Field label="Повторные" required>
                <input type="number" min="0" value={quotaForm.followupQuota} onChange={(event) => setQuotaForm((current) => ({ ...current, followupQuota: event.target.value }))} required />
              </Field>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

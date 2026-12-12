import { useEffect, useState } from 'react';
import { api, query } from '../api.js';
import { addDays, bookingLabel, fmtDateTime, fmtDayLong, fmtTime, today } from '../lib.js';
import { Badge, Definition, EmptyState, ErrorText, Field, Modal, Notice, Spinner } from './ui.jsx';

export function NotesModal({ appointmentId, user, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setData(await api(`/appointments/${appointmentId}/notes`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, [appointmentId]);

  async function addAddendum(noteId) {
    if (!content.trim()) return;
    setBusy(true);
    try {
      await api(`/appointments/notes/${noteId}/addenda`, { method: 'POST', body: { content } });
      setContent('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Медицинская запись · приём №${appointmentId}`} onClose={onClose} wide footer={
      <button type="button" className="button ghost" onClick={onClose}>Закрыть</button>
    }>
      {!data && !error && <Spinner />}
      <ErrorText>{error}</ErrorText>
      {data && (
        <>
          <Definition items={[
            { label: 'Пациент', value: data.appointment.patientName },
            { label: 'Врач', value: data.appointment.doctorName },
            { label: 'Дата приёма', value: fmtDateTime(data.appointment.startsAt) },
            { label: 'Статус', value: <Badge value={data.appointment.status} /> },
          ]} />
          {data.notes.length === 0 && (
            <EmptyState title="Медицинская запись ещё не создана">
              Она появится после завершения приёма врачом.
            </EmptyState>
          )}
          {data.notes.map((note) => (
            <div className="note-card" key={note.id}>
              <div className="note-head">
                <strong>Заключение врача</strong>
                <span className="muted">{note.authorName}</span>
              </div>
              <div className="note-grid">
                <div><span>Жалобы</span><p>{note.complaints}</p></div>
                <div><span>Осмотр</span><p>{note.examination}</p></div>
                <div><span>Диагноз</span><p>{note.diagnosis}</p></div>
                <div><span>Рекомендации</span><p>{note.recommendations}</p></div>
              </div>

              <div className="addenda">
                <strong>Дополнения</strong>
                {(note.addenda || []).length === 0 && <p className="muted small">Дополнений нет</p>}
                {(note.addenda || []).map((item) => (
                  <div className="addendum" key={item.id}>
                    <span>{item.content}</span>
                    <small>{item.authorName} · {fmtDateTime(item.createdAt)}</small>
                  </div>
                ))}
                {user.role === 'doctor' && (
                  <div className="addendum-form">
                    <textarea
                      rows={2}
                      value={content}
                      onChange={(event) => setContent(event.target.value)}
                      placeholder="Добавить уточнение к записи"
                    />
                    <button
                      type="button"
                      className="button secondary"
                      disabled={busy || !content.trim()}
                      onClick={() => addAddendum(note.id)}
                    >
                      Добавить
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

export function MoveAppointmentModal({ appointment, onClose, onMoved }) {
  const [slots, setSlots] = useState([]);
  const [slotId, setSlotId] = useState('');
  const [from, setFrom] = useState(today());
  const [until, setUntil] = useState(addDays(60));
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await api(`/catalog/slots${query({
          specialtyId: appointment.specialtyId,
          bookingType: appointment.bookingType,
          careActionId: appointment.careActionId || undefined,
          patientId: appointment.patientId,
          from: `${from}T00:00:00+03:00`,
          until: `${until}T23:59:00+03:00`,
        })}`);
        if (!cancelled) {
          setSlots(result);
          setError('');
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [appointment.specialtyId, appointment.bookingType, appointment.careActionId, appointment.patientId, from, until]);

  async function submit() {
    if (!slotId) {
      setError('Выберите новый слот');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api(`/appointments/${appointment.appointmentId}/move`, {
        method: 'POST',
        body: { slotId: Number(slotId) },
      });
      onMoved?.(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Перенос записи" onClose={onClose} wide footer={
      <div className="form-actions">
        <button type="button" className="button primary" onClick={submit} disabled={busy || !slotId}>
          {busy ? 'Переносим…' : 'Перенести запись'}
        </button>
        <button type="button" className="button ghost" onClick={onClose}>Отмена</button>
      </div>
    }>
      <Notice>
        Текущий приём: <b>{fmtDateTime(appointment.startsAt)}</b>, {appointment.doctorName}, {bookingLabel(appointment.bookingType)}.
        После переноса старый слот попадёт в лист ожидания.
      </Notice>
      <div className="form-row two">
        <Field label="С даты">
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="По дату">
          <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
        </Field>
      </div>
      <ErrorText>{error}</ErrorText>
      {loading && <Spinner />}
      {!loading && slots.length === 0 && <EmptyState title="Свободных слотов нет" />}
      <div className="slot-grid">
        {slots.map((slot) => (
          <button
            type="button"
            key={slot.slotId}
            className={String(slotId) === String(slot.slotId) ? 'slot active' : 'slot'}
            onClick={() => setSlotId(slot.slotId)}
          >
            <strong>{fmtDayLong(slot.startsAt)}, {fmtTime(slot.startsAt)}</strong>
            <span>{slot.doctorName}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function CompleteAppointmentModal({ appointment, onClose, onCompleted }) {
  const isLinked = appointment.bookingType !== 'self';
  const [episodes, setEpisodes] = useState([]);
  const [episodeId, setEpisodeId] = useState(
    appointment.episodeId ? String(appointment.episodeId) : (isLinked ? '' : 'new'),
  );
  const [form, setForm] = useState({
    complaints: '',
    examination: '',
    diagnosis: '',
    recommendations: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api(`/episodes/patient/${appointment.patientId}`)
      .then((result) => setEpisodes(result))
      .catch(() => setEpisodes([]));
  }, [appointment.patientId]);

  const linkedEpisode = isLinked
    ? episodes.find((item) => String(item.id) === String(appointment.episodeId))
    : null;
  const activeEpisodes = episodes.filter((item) => item.status === 'active');
  const linkedMissing = isLinked && !appointment.episodeId;

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (linkedMissing) {
      setError('У записи нет связанного эпизода. Завершение невозможно.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api(`/appointments/${appointment.appointmentId}/complete`, {
        method: 'POST',
        body: {
          episodeId: episodeId === 'new' ? null : Number(episodeId),
          ...form,
        },
      });
      onCompleted?.(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Завершение приёма" onClose={onClose} wide footer={
      <div className="form-actions">
        <button type="submit" form="complete-form" className="button primary" disabled={busy || linkedMissing}>
          {busy ? 'Сохраняем…' : 'Завершить приём'}
        </button>
        <button type="button" className="button ghost" onClick={onClose}>Отмена</button>
      </div>
    }>
      <Definition items={[
        { label: 'Пациент', value: appointment.patientName },
        { label: 'Приём', value: fmtDateTime(appointment.startsAt) },
        { label: 'Тип записи', value: bookingLabel(appointment.bookingType) },
      ]} />
      <form id="complete-form" onSubmit={submit} className="form-grid">
        {isLinked ? (
          <Field
            label="Эпизод заболевания"
            required
            hint="Эпизод определяется направлением или назначением повторного приёма и не может быть изменён."
          >
            <input
              readOnly
              value={linkedEpisode
                ? `${linkedEpisode.title} · эпизод №${linkedEpisode.id}`
                : `Эпизод №${appointment.episodeId || 'не найден'}`}
            />
          </Field>
        ) : (
          <Field label="Эпизод заболевания" required>
            <select value={episodeId} onChange={(event) => setEpisodeId(event.target.value)}>
              <option value="new">Создать новый эпизод</option>
              {activeEpisodes.map((item) => (
                <option key={item.id} value={item.id}>{item.title} · открыт {fmtDateTime(item.openedAt)}</option>
              ))}
            </select>
          </Field>
        )}
        {linkedMissing && (
          <ErrorText>У записи нет связанного эпизода. Завершение невозможно, обратитесь к администратору.</ErrorText>
        )}
        <Field label="Жалобы" required>
          <textarea rows={2} value={form.complaints} onChange={(event) => update('complaints', event.target.value)} required />
        </Field>
        <Field label="Результаты осмотра" required>
          <textarea rows={2} value={form.examination} onChange={(event) => update('examination', event.target.value)} required />
        </Field>
        <Field label="Диагноз" required>
          <textarea rows={2} value={form.diagnosis} onChange={(event) => update('diagnosis', event.target.value)} required />
        </Field>
        <Field label="Рекомендации" required>
          <textarea rows={3} value={form.recommendations} onChange={(event) => update('recommendations', event.target.value)} required />
        </Field>
        <ErrorText>{error}</ErrorText>
      </form>
    </Modal>
  );
}

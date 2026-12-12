import { useEffect, useMemo, useState } from 'react';
import { api, query } from '../api.js';
import { addDays, bookingLabel, fmtDayLong, fmtTime, plural, today } from '../lib.js';
import { EmptyState, ErrorText, Field, Notice, Spinner } from './ui.jsx';
import Icon from './Icon.jsx';

export function PatientPicker({ value, onChange, placeholder = 'Найти пациента по ФИО, логину или полису' }) {
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const result = await api(`/patients${query({ search })}`);
        setItems(result.slice(0, 20));
      } catch {
        setItems([]);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [search, open]);

  const selected = useMemo(() => items.find((item) => item.patientId === value), [items, value]);

  return (
    <div className="patient-picker">
      <input
        value={open ? search : selected ? `${selected.fullName} · ${selected.omsNumber}` : search}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setSearch(event.target.value);
          setOpen(true);
          if (value) onChange(null);
        }}
      />
      {open && (
        <div className="picker-panel">
          {loading && <div className="picker-row muted">Поиск…</div>}
          {!loading && items.length === 0 && <div className="picker-row muted">Ничего не найдено</div>}
          {items.map((item) => (
            <button
              type="button"
              key={item.patientId}
              className="picker-row"
              onClick={() => {
                onChange(item.patientId, item);
                setSearch('');
                setOpen(false);
              }}
            >
              <strong>{item.fullName}</strong>
              <span>{item.birthDate} · полис {item.omsNumber} · {item.login}</span>
            </button>
          ))}
          <button type="button" className="picker-close" onClick={() => setOpen(false)}>Закрыть</button>
        </div>
      )}
    </div>
  );
}

function dayKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export default function BookingForm({ user, staffMode = false, defaultPatientId = null, onBooked }) {
  const [patientId, setPatientId] = useState(defaultPatientId);
  const [specialties, setSpecialties] = useState([]);
  const [specialtyId, setSpecialtyId] = useState('');
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState('');
  const [bookingType, setBookingType] = useState('self');
  const [careActions, setCareActions] = useState([]);
  const [careActionId, setCareActionId] = useState('');
  const [from, setFrom] = useState(today());
  const [until, setUntil] = useState(addDays(30));
  const [slots, setSlots] = useState([]);
  const [slotId, setSlotId] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [slotView, setSlotView] = useState('list');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const start = new Date();
    return new Date(start.getFullYear(), start.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState('');

  const effectivePatientId = staffMode ? patientId : user.patientId;

  useEffect(() => {
    api('/catalog/specialties')
      .then((result) => {
        setSpecialties(result);
        if (result.length > 0) {
          const preferred = result.find((item) => item.selfBookingAllowed) || result[0];
          setSpecialtyId(String(preferred.id));
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    setDoctorId('');
    setCareActionId('');
    if (!specialtyId) {
      setDoctors([]);
      return;
    }
    api(`/catalog/doctors?specialtyId=${specialtyId}`)
      .then(setDoctors)
      .catch(() => setDoctors([]));
  }, [specialtyId]);

  useEffect(() => {
    setCareActionId('');
    if (bookingType === 'self' || !effectivePatientId || !specialtyId) {
      setCareActions([]);
      return;
    }
    api(`/catalog/care-actions${query({ patientId: effectivePatientId, kind: bookingType, specialtyId })}`)
      .then(setCareActions)
      .catch(() => setCareActions([]));
  }, [bookingType, effectivePatientId, specialtyId]);

  useEffect(() => {
    if (!specialtyId) return undefined;
    if (bookingType !== 'self' && !careActionId) {
      setSlots([]);
      setSlotId('');
      return undefined;
    }
    if (staffMode && !effectivePatientId) {
      setSlots([]);
      setSlotId('');
      return undefined;
    }
    let cancelled = false;
    setLoadingSlots(true);
    setSlotId('');
    const timer = setTimeout(async () => {
      try {
        const result = await api(`/catalog/slots${query({
          specialtyId,
          bookingType,
          doctorId: doctorId || undefined,
          careActionId: bookingType === 'self' ? undefined : careActionId,
          patientId: effectivePatientId || undefined,
          from: `${from}T00:00:00+03:00`,
          until: `${until}T23:59:00+03:00`,
        })}`);
        if (!cancelled) setSlots(result);
      } catch (err) {
        if (!cancelled) {
          setSlots([]);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [specialtyId, bookingType, careActionId, doctorId, from, until, effectivePatientId, staffMode]);

  const specialty = specialties.find((item) => String(item.id) === String(specialtyId));
  const selectedSlot = slots.find((item) => String(item.slotId) === String(slotId));
  const slotDays = useMemo(() => {
    const counts = new Map();
    slots.forEach((slot) => {
      const key = dayKey(slot.startsAt);
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [slots]);

  useEffect(() => {
    if (selectedDay && !slotDays.has(selectedDay)) setSelectedDay('');
  }, [slotDays, selectedDay]);

  useEffect(() => {
    const date = new Date(`${from}T00:00:00`);
    if (!Number.isNaN(date.getTime())) setCalendarMonth(new Date(date.getFullYear(), date.getMonth(), 1));
  }, [from]);

  const visibleSlots = slotView === 'calendar' && selectedDay
    ? slots.filter((slot) => dayKey(slot.startsAt) === selectedDay)
    : slots;
  const grouped = visibleSlots.reduce((acc, slot) => {
    const day = fmtDayLong(slot.startsAt);
    (acc[day] = acc[day] || []).push(slot);
    return acc;
  }, {});

  const firstOfMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
  const monthOffset = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
  const calendarCells = [
    ...Array.from({ length: monthOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];

  function shiftMonth(delta) {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  function chooseDay(day) {
    const key = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    setSelectedDay(key);
    setSlotId('');
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!selectedSlot) {
      setError('Выберите слот');
      return;
    }
    if (staffMode && !effectivePatientId) {
      setError('Выберите пациента');
      return;
    }
    setBusy(true);
    try {
      const appointment = await api('/appointments', {
        method: 'POST',
        body: {
          patientId: effectivePatientId,
          slotId: selectedSlot.slotId,
          bookingType,
          careActionId: bookingType === 'self' ? null : Number(careActionId),
        },
      });
      setNotice(`Пациент записан: ${fmtDayLong(appointment.startsAt)}, ${fmtTime(appointment.startsAt)} — ${appointment.doctorName}`);
      setSlotId('');
      setSlots((current) => current.filter((item) => item.slotId !== selectedSlot.slotId));
      onBooked?.(appointment);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="booking-form" onSubmit={submit}>
      {staffMode && (
        <Field label="Пациент" required>
          <PatientPicker value={patientId} onChange={setPatientId} />
        </Field>
      )}

      <div className="form-row three">
        <Field label="Специальность" required>
          <select value={specialtyId} onChange={(event) => setSpecialtyId(event.target.value)} required>
            <option value="">Выберите…</option>
            {specialties.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Тип записи" required>
          <select value={bookingType} onChange={(event) => setBookingType(event.target.value)}>
            <option value="self">Самостоятельно</option>
            <option value="referral">По направлению</option>
            <option value="followup">Повторный приём</option>
          </select>
        </Field>
        <Field label="Врач" hint="Можно не выбирать">
          <select value={doctorId} onChange={(event) => setDoctorId(event.target.value)}>
            <option value="">Любой врач</option>
            {doctors.map((item) => (
              <option key={item.doctorId} value={item.doctorId}>{item.fullName}</option>
            ))}
          </select>
        </Field>
      </div>

      {specialty && bookingType === 'self' && !specialty.selfBookingAllowed && (
        <Notice tone="warn">Для этой специальности самостоятельная запись недоступна — нужно направление врача.</Notice>
      )}

      {bookingType !== 'self' && (
        <Field label={bookingType === 'followup' ? 'Назначение повторного приёма' : 'Направление'} required>
          <select value={careActionId} onChange={(event) => setCareActionId(event.target.value)} required>
            <option value="">Выберите назначение</option>
            {careActions.map((item) => (
              <option key={item.actionId} value={item.actionId}>
                {item.title} · {item.episodeTitle}
              </option>
            ))}
          </select>
        </Field>
      )}
      {bookingType !== 'self' && careActions.length === 0 && effectivePatientId && specialtyId && (
        <Notice tone="warn">
          У пациента нет активного назначения по этой специальности. Врач должен сначала создать его в эпизоде.
        </Notice>
      )}

      <div className="form-row two">
        <Field label="С даты">
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="По дату">
          <input type="date" value={until} onChange={(event) => setUntil(event.target.value)} />
        </Field>
      </div>

      <div className="slot-block">
        <div className="slot-head">
          <strong>Свободные слоты</strong>
          <div className="slot-view-toggle" aria-label="Вид выбора слотов">
            <button
              type="button"
              className={slotView === 'list' ? 'active' : ''}
              onClick={() => setSlotView('list')}
            >Список</button>
            <button
              type="button"
              className={slotView === 'calendar' ? 'active' : ''}
              onClick={() => setSlotView('calendar')}
            >Календарь</button>
          </div>
          {loadingSlots && <span className="muted">Загрузка…</span>}
        </div>
        {!loadingSlots && slots.length === 0 && (
          <EmptyState title="Свободных слотов нет">
            Измените период или выберите другую специальность. Можно встать в лист ожидания.
          </EmptyState>
        )}
        {slotView === 'calendar' && (
          <div className="slot-calendar">
            <div className="calendar-head">
              <button type="button" className="icon-button" onClick={() => shiftMonth(-1)} aria-label="Предыдущий месяц">
                <Icon name="chevron-right" size={17} className="flip" />
              </button>
              <strong>{new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(firstOfMonth)}</strong>
              <button type="button" className="icon-button" onClick={() => shiftMonth(1)} aria-label="Следующий месяц">
                <Icon name="chevron-right" size={17} />
              </button>
            </div>
            <div className="calendar-grid">
              {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((label) => (
                <span key={label} className="calendar-weekday">{label}</span>
              ))}
              {calendarCells.map((day, index) => {
                if (day === null) return <span key={`empty-${index}`} className="calendar-cell empty" />;
                const key = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const count = slotDays.get(key) || 0;
                const classes = ['calendar-cell'];
                if (count > 0) classes.push('has-slots');
                if (selectedDay === key) classes.push('selected');
                return (
                  <button
                    type="button"
                    key={key}
                    className={classes.join(' ')}
                    disabled={count === 0}
                    title={count ? `${count} ${plural(count, 'свободный слот', 'свободных слота', 'свободных слотов')}` : 'Свободных слотов нет'}
                    onClick={() => chooseDay(day)}
                  >
                    <span>{day}</span>
                    {count > 0 && <small>{count}</small>}
                  </button>
                );
              })}
            </div>
            <div className="calendar-selection">
              <strong>
                {selectedDay
                  ? fmtDayLong(new Date(`${selectedDay}T12:00:00`))
                  : 'Выберите день со свободными слотами'}
              </strong>
              {selectedDay && (
                <button type="button" className="link-button" onClick={() => { setSelectedDay(''); setSlotId(''); }}>
                  Показать все дни
                </button>
              )}
            </div>
          </div>
        )}
        {Object.entries(grouped).map(([day, daySlots]) => (
          <div key={day} className="slot-day">
            <div className="slot-day-title">{day}</div>
            <div className="slot-grid">
              {daySlots.map((slot) => (
                <button
                  type="button"
                  key={slot.slotId}
                  className={String(slotId) === String(slot.slotId) ? 'slot active' : 'slot'}
                  onClick={() => setSlotId(slot.slotId)}
                >
                  <strong>{fmtTime(slot.startsAt)}</strong>
                  <span>{slot.doctorName}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <div className="form-actions">
        <button type="submit" className="button primary" disabled={busy || !selectedSlot}>
          {busy ? 'Записываем…' : selectedSlot
            ? `Записаться на ${fmtTime(selectedSlot.startsAt)}`
            : 'Выберите слот'}
        </button>
        {busy && <Spinner center={false} />}
      </div>
      {selectedSlot && (
        <p className="muted small">
          {bookingLabel(bookingType)} · {selectedSlot.doctorName} · {fmtDayLong(selectedSlot.startsAt)}, {fmtTime(selectedSlot.startsAt)}–{fmtTime(selectedSlot.endsAt)}
        </p>
      )}
    </form>
  );
}

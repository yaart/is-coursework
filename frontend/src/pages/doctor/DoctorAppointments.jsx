import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AppointmentsTable from '../../components/AppointmentsTable.jsx';
import BookingForm from '../../components/BookingForm.jsx';
import { Card, ErrorText, Field, PageHeader, Spinner, Stat, Tabs } from '../../components/ui.jsx';
import { addDays, fmtDateTime, fmtDayLong, plural, today } from '../../lib.js';
import Icon from '../../components/Icon.jsx';

export default function DoctorAppointments() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [tab, setTab] = useState('today');
  const [from, setFrom] = useState(addDays(-30));
  const [to, setTo] = useState(addDays(90));
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const firstLoad = useRef(true);

  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await api(`/appointments${query({
        from: `${from}T00:00:00+03:00`,
        to: `${to}T23:59:59+03:00`,
      })}`);
      setItems(result);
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
  }, [from, to]);

  const now = new Date();
  const todayStart = new Date(`${today()}T00:00:00`);
  const todayEnd = new Date(`${today()}T23:59:59`);
  const filtered = items
    .filter((item) => {
      const starts = new Date(item.startsAt);
      if (tab === 'today') return starts >= todayStart && starts <= todayEnd && ['planned', 'completed', 'no_show', 'held'].includes(item.status);
      if (tab === 'upcoming') return starts > now && item.status === 'planned';
      if (tab === 'past') return starts < todayStart || ['completed', 'no_show', 'cancelled'].includes(item.status);
      return true;
    })
    .sort((a, b) => {
      const diff = new Date(a.startsAt) - new Date(b.startsAt);
      return tab === 'past' ? -diff : diff;
    });

  const plannedToday = items.filter((item) => {
    const starts = new Date(item.startsAt);
    return item.status === 'planned' && starts >= todayStart && starts <= todayEnd;
  }).length;
  const completedToday = items.filter((item) => {
    const starts = new Date(item.startsAt);
    return item.status === 'completed' && starts >= todayStart && starts <= todayEnd;
  }).length;
  const next = items
    .filter((item) => item.status === 'planned' && new Date(item.startsAt) >= now)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Рабочий день врача"
        title="Приёмы и расписание"
        actions={(
          <>
            <button type="button" className="button ghost" onClick={() => load({ quiet: true })} disabled={refreshing}>
              <Icon name="refresh" size={16} />
              {refreshing ? 'Обновляем…' : 'Обновить'}
            </button>
            <button type="button" className="button primary" onClick={() => setTab('today')}>
              <Icon name="calendar" size={16} />
              На сегодня
            </button>
          </>
        )}
      />

      <div className="stats-row">
        <Stat label="Запланировано на сегодня" value={plannedToday} hint="Ожидают приёма" />
        <Stat label="Завершено сегодня" value={completedToday} hint="Медицинские записи созданы" tone="green" />
        <Stat label="Всего в периоде" value={items.length} hint={`${from} — ${to}`} />
        <Stat label="Следующий приём" value={next ? fmtDateTime(next.startsAt).slice(11) : '—'} hint={next ? `${fmtDayLong(next.startsAt)} · ${next.patientName}` : 'Нет запланированных'} />
      </div>

      <Card
        title="Записать пациента"
        subtitle="Доступны пациенты, с которыми у врача уже есть приём или назначение. Для направления или повторного приёма выберите назначение в эпизоде."
      >
        <BookingForm
          user={user}
          staffMode
          onBooked={() => load({ quiet: true })}
        />
      </Card>

      <Card
        title="Расписание приёмов"
        subtitle="Данные обновляются без перезагрузки страницы; список сохраняется во время обновления"
        actions={<span className="section-note">
          {filtered.length} {plural(filtered.length, 'запись', 'записи', 'записей')} в выборке
        </span>}
      >
        <div className="filter-bar">
          <Field label="С даты"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="По дату"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'today', label: 'Сегодня' },
              { value: 'upcoming', label: 'Будущие' },
              { value: 'past', label: 'Прошедшие' },
              { value: 'all', label: 'Все' },
            ]}
          />
        </div>
        <ErrorText>{error}</ErrorText>
        {loading ? <Spinner /> : (
          <>
            {refreshing && <p className="section-note">Обновляем данные…</p>}
            <AppointmentsTable user={user} items={filtered} onChanged={() => load({ quiet: true })} showPatient emptyText="Приёмов в этой категории нет" />
          </>
        )}
      </Card>
    </div>
  );
}

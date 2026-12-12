import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import BookingForm from '../../components/BookingForm.jsx';
import AppointmentsTable from '../../components/AppointmentsTable.jsx';
import { Card, ErrorText, Field, PageHeader, Spinner, Stat } from '../../components/ui.jsx';
import { addDays, today } from '../../lib.js';
import Icon from '../../components/Icon.jsx';

export default function RegistrarAppointments() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [waiting, setWaiting] = useState([]);
  const [from, setFrom] = useState(addDays(-7));
  const [to, setTo] = useState(addDays(60));
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const firstLoad = useRef(true);

  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const [appointments, waitlist] = await Promise.all([
        api(`/appointments${query({
          from: `${from}T00:00:00+03:00`,
          to: `${to}T23:59:59+03:00`,
          status,
        })}`),
        api('/waitlist?status=waiting'),
      ]);
      setItems(appointments);
      setWaiting(waitlist);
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
  }, [from, to, status]);

  const todayItems = items.filter((item) => item.startsAt?.slice(0, 10) === today());
  const plannedToday = todayItems.filter((item) => item.status === 'planned').length;
  const completedToday = todayItems.filter((item) => item.status === 'completed').length;
  const problemToday = todayItems.filter((item) => ['cancelled', 'no_show'].includes(item.status)).length;

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Регистратура"
        title="Записи пациентов"
        description="Регистратура ведёт запись, перенос и отмену приёмов, а также демографические данные пациентов. Медицинские записи и эпизоды недоступны."
        actions={(
          <button type="button" className="button ghost" onClick={() => load({ quiet: true })} disabled={refreshing}>
            <Icon name="refresh" size={16} />
            {refreshing ? 'Обновляем…' : 'Обновить'}
          </button>
        )}
      />

      <div className="stats-row">
        <Stat label="Записей на сегодня" value={todayItems.length} hint={new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'long' }).format(new Date())} />
        <Stat label="Ожидают приёма" value={plannedToday} hint="Запланированы" />
        <Stat label="Завершено" value={completedToday} hint="Приём состоялся" tone="green" />
        <Stat label="Лист ожидания" value={waiting.length} hint={problemToday ? `Проблемных записей: ${problemToday}` : 'Ожидают подбора слота'} tone={waiting.length ? 'amber' : ''} />
      </div>

      <Card
        title="Новая запись"
        subtitle="Найдите пациента, выберите специальность, врача и свободный слот"
      >
        <BookingForm
          user={user}
          staffMode
          onBooked={() => load({ quiet: true })}
        />
      </Card>

      <Card
        title="Журнал записей"
        subtitle="Отмена, перенос и отметка неявки доступны в строке записи"
        actions={<span className="section-note">Показано: {items.length}</span>}
      >
        <div className="filter-bar">
          <Field label="С даты"><input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="По дату"><input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <Field label="Статус">
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Все</option>
              <option value="planned">Запланированные</option>
              <option value="completed">Завершённые</option>
              <option value="cancelled">Отменённые</option>
              <option value="no_show">Неявки</option>
            </select>
          </Field>
        </div>
        <ErrorText>{error}</ErrorText>
        {loading ? <Spinner /> : (
          <>
            {refreshing && <p className="section-note">Обновляем данные…</p>}
            <AppointmentsTable user={user} items={items} onChanged={() => load({ quiet: true })} emptyText="Записей за период нет" />
          </>
        )}
      </Card>
    </div>
  );
}

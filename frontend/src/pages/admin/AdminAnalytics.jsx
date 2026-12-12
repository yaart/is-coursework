import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { addDays, fmtDate, humanWait, plural } from '../../lib.js';
import { Card, EmptyState, ErrorText, Field, PageHeader, Pagination, Spinner, Stat, Table, Tabs, pageSlice } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

const WEEKDAY = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' });

const QUOTA_TYPES = {
  self: { label: 'Самостоятельно', tone: 'primary' },
  referral: { label: 'Направление', tone: 'blue' },
  followup: { label: 'Повторный', tone: 'amber' },
};
const QUOTA_ORDER = Object.keys(QUOTA_TYPES);

function weekday(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '' : WEEKDAY.format(date);
}

function quotaTone(percent) {
  if (percent >= 100) return 'full';
  if (percent >= 80) return 'high';
  return '';
}

export default function AdminAnalytics() {
  const [from, setFrom] = useState(addDays(-30));
  const [to, setTo] = useState(addDays(30));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [quotaType, setQuotaType] = useState('');
  const [quotaPage, setQuotaPage] = useState(1);
  const firstLoad = useRef(true);
  const quotaPageSize = 12;

  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      setData(await api(`/analytics/overview${query({ from, to })}`));
      setQuotaPage(1);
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

  const maxLoad = data?.doctors?.reduce((max, doctor) => Math.max(max, Number(doctor.loadPercent) || 0), 1) || 1;
  const today = addDays(0);
  const quotaRows = (data?.quotas || []).filter((row) => !quotaType || row.bookingType === quotaType);
  const quotaTotals = quotaRows.reduce((acc, row) => {
    const limit = Number(row.slotLimit) || 0;
    const occupied = Number(row.occupied) || 0;
    acc.limit += limit;
    acc.occupied += occupied;
    acc.held += Number(row.held) || 0;
    acc.free += Math.max(0, limit - occupied);
    return acc;
  }, { limit: 0, occupied: 0, held: 0, free: 0 });

  const quotaGroups = [];
  const groupsBySchedule = new Map();
  for (const row of quotaRows) {
    let group = groupsBySchedule.get(row.scheduleId);
    if (!group) {
      group = {
        scheduleId: row.scheduleId,
        workDate: row.workDate,
        doctorName: row.doctorName,
        released: row.released,
        types: [],
        limit: 0,
        occupied: 0,
        held: 0,
        free: 0,
      };
      groupsBySchedule.set(row.scheduleId, group);
      quotaGroups.push(group);
    }
    const limit = Number(row.slotLimit) || 0;
    const occupied = Number(row.occupied) || 0;
    group.types.push(row);
    group.limit += limit;
    group.occupied += occupied;
    group.held += Number(row.held) || 0;
    group.free += Math.max(0, limit - occupied);
  }
  quotaGroups.sort((a, b) => a.workDate.localeCompare(b.workDate) || a.doctorName.localeCompare(b.doctorName, 'ru'));
  for (const group of quotaGroups) {
    group.types.sort((a, b) => QUOTA_ORDER.indexOf(a.bookingType) - QUOTA_ORDER.indexOf(b.bookingType));
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Администрирование"
        title="Аналитика поликлиники"
        description="Загрузка врачей, квоты, неявки и работа листа ожидания. Данные обновляются без перезагрузки страницы."
        actions={(
          <button type="button" className="button ghost" onClick={() => load({ quiet: true })} disabled={refreshing}>
            <Icon name="refresh" size={16} />
            {refreshing ? 'Обновляем…' : 'Обновить'}
          </button>
        )}
      />

      <Card title="Период" subtitle="Выберите интервал для расчёта показателей">
        <div className="filter-bar">
          <Field label="С даты"><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setQuotaPage(1); }} /></Field>
          <Field label="По дату"><input type="date" value={to} onChange={(event) => { setTo(event.target.value); setQuotaPage(1); }} /></Field>
          {refreshing && <span className="section-note">Обновляем данные…</span>}
        </div>
        <ErrorText>{error}</ErrorText>
        {loading && <Spinner />}
      </Card>

      {data && (
        <>
          <div className="stats-row">
            <Stat label="Всего записей" value={data.totals.total} hint={`${data.totals.patients || 0} ${plural(data.totals.patients || 0, 'уникальный пациент', 'уникальных пациента', 'уникальных пациентов')}`} />
            <Stat label="Завершено" value={data.totals.completed} hint={`Запланировано: ${data.totals.planned || 0}`} />
            <Stat label="Неявки" value={`${data.totals.noShowRate ?? 0}%`} hint={`${data.totals.noShow || 0} ${plural(data.totals.noShow || 0, 'случай', 'случая', 'случаев')}`} tone="red" />
            <Stat label="Отмены" value={`${data.totals.cancelRate ?? 0}%`} hint={`${data.totals.cancelled || 0} ${plural(data.totals.cancelled || 0, 'запись', 'записи', 'записей')}`} tone="amber" />
            <Stat label="Среднее ожидание" value={humanWait(data.totals.meanWaitMinutes)} hint="от создания записи до приёма" />
            <Stat label="Активные резервы" value={data.activeHolds} hint={`Незавершённых назначений: ${data.unfinishedActions}`} />
          </div>

          <div className="page-grid two-columns">
            <Card title="Лист ожидания за период">
              <div className="stats-row small">
                <Stat label="Ожидают" value={data.waitlist.waiting || 0} />
                <Stat label="Предложено" value={data.waitlist.offered || 0} />
                <Stat label="Принято" value={data.waitlist.accepted || 0} />
                <Stat label="Истекло" value={data.waitlist.expired || 0} />
                <Stat label="Отменено" value={data.waitlist.cancelled || 0} />
              </div>
              <p className="muted small">
                Конверсия предложений: {data.waitlist.offered
                  ? `${Math.round(100 * (data.waitlist.accepted || 0) / data.waitlist.offered)}%`
                  : '—'}
              </p>
            </Card>

            <Card title="Загрузка врачей" subtitle="Отношение занятых слотов к сгенерированным">
              {(!data.doctors || data.doctors.length === 0) && <EmptyState title="Данных нет" />}
              <div className="load-list">
                {(data.doctors || []).map((doctor) => (
                  <div className="load-row" key={doctor.doctorId}>
                    <div className="load-label">
                      <strong>{doctor.doctorName || `Врач №${doctor.doctorId}`}</strong>
                      <span>{doctor.occupied} / {doctor.slots} {plural(doctor.slots, 'слот', 'слота', 'слотов')} · неявки {doctor.noShow}</span>
                    </div>
                    <div className="load-bar">
                      <span style={{ width: `${Math.min(100, (Number(doctor.loadPercent) || 0) / maxLoad * 100)}%` }} />
                    </div>
                    <b>{doctor.loadPercent ?? 0}%</b>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card title="Записи по специальностям">
            {(!data.bySpecialty || data.bySpecialty.length === 0) && <EmptyState title="Данных за период нет" />}
            {data.bySpecialty?.length > 0 && (
              <Table head={['Специальность', 'Всего', 'Завершено', 'Неявки', 'Отменено']}>
                {data.bySpecialty.map((row) => (
                  <tr key={row.specialtyId}>
                    <td>{row.specialtyName}</td>
                    <td>{row.total}</td>
                    <td>{row.completed}</td>
                    <td>{row.noShow}</td>
                    <td>{row.cancelled}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <Card
            title="Квоты по расписаниям"
            subtitle="Занятость и остаток квот по каждому дню и типу записи"
            actions={(
              <Tabs
                value={quotaType}
                onChange={(value) => { setQuotaType(value); setQuotaPage(1); }}
                items={[
                  { value: '', label: 'Все' },
                  { value: 'self', label: 'Самостоятельно' },
                  { value: 'referral', label: 'Направление' },
                  { value: 'followup', label: 'Повторный' },
                ]}
              />
            )}
          >
            {(!data.quotas || data.quotas.length === 0) && <EmptyState title="Квот за период нет" />}
            {data.quotas?.length > 0 && (
              <>
                <div className="quota-summary">
                  <div><small>Лимит</small><strong>{quotaTotals.limit}</strong></div>
                  <div><small>Занято</small><strong>{quotaTotals.occupied}</strong></div>
                  <div><small>Свободно</small><strong>{quotaTotals.free}</strong></div>
                  <div><small>В брони</small><strong>{quotaTotals.held}</strong></div>
                  <div>
                    <small>Заполнено</small>
                    <strong>{quotaTotals.limit ? `${Math.round(100 * quotaTotals.occupied / quotaTotals.limit)}%` : '—'}</strong>
                  </div>
                </div>

                {quotaRows.length === 0 ? (
                  <EmptyState title="Квот этого типа нет">Выберите другой тип записи или период.</EmptyState>
                ) : (
                  <>
                    <Table head={['Дата', 'Врач', 'Квоты по типам', 'Свободно', 'Бронь']} compact>
                      {pageSlice(quotaGroups, quotaPage, quotaPageSize).map((group) => {
                        const percent = group.limit ? Math.round(100 * group.occupied / group.limit) : 0;
                        return (
                          <tr key={group.scheduleId}>
                            <td>
                              <strong>{fmtDate(group.workDate)}</strong>
                              <small className="cell-sub">{weekday(group.workDate)}</small>
                            </td>
                            <td>
                              {group.doctorName}
                              {group.released && group.workDate >= today && (
                                <small className="cell-sub" title="После release_at квота не ограничивает запись: доступны все свободные слоты">
                                  общий пул
                                </small>
                              )}
                            </td>
                            <td>
                              <div className="quota-lines">
                                {group.types.map((row) => {
                                  const limit = Number(row.slotLimit) || 0;
                                  const occupied = Number(row.occupied) || 0;
                                  const rowPercent = limit ? Math.round(100 * occupied / limit) : 0;
                                  const type = QUOTA_TYPES[row.bookingType] || { label: row.bookingType, tone: 'gray' };
                                  return (
                                    <div
                                      className="quota-line"
                                      key={row.bookingType}
                                      title={`${type.label}: занято ${occupied} из ${limit}`}
                                    >
                                      <span className="quota-line-label">
                                        <i className={`quota-dot ${type.tone}`} />
                                        {type.label}
                                      </span>
                                      <div className="quota-bar">
                                        <span className={quotaTone(rowPercent)} style={{ width: `${Math.min(100, rowPercent)}%` }} />
                                      </div>
                                      <b>{occupied} / {limit}</b>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                            <td>
                              <strong>{group.free}</strong>
                              <small className="cell-sub">{percent}% занято</small>
                            </td>
                            <td>{group.held}</td>
                          </tr>
                        );
                      })}
                    </Table>
                    <Pagination total={quotaGroups.length} page={quotaPage} pageSize={quotaPageSize} onChange={setQuotaPage} />
                  </>
                )}
              </>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

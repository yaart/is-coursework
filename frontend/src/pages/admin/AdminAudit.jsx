import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { fmtDateTime } from '../../lib.js';
import { Card, EmptyState, ErrorText, Field, PageHeader, Pagination, Spinner, Table, pageSlice } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

const TYPES = [
  'users',
  'patients',
  'appointments',
  'episodes',
  'care_actions',
  'medical_notes',
  'questionnaires',
  'questionnaire_submissions',
  'waitlist_entries',
  'slot_holds',
  'doctor_schedules',
  'specialties',
];

export default function AdminAudit() {
  const [items, setItems] = useState([]);
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const firstLoad = useRef(true);
  const pageSize = 20;

  useEffect(() => {
    setPage(1);
  }, [items.length]);

  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      setItems(await api(`/admin/audit${query({ entityType, entityId })}`));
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
  }, []);

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Администрирование"
        title="Журнал аудита"
        description="Кто и когда выполнял операции с данными. Журнал доступен только администратору и не изменяется."
        actions={(
          <button type="button" className="button ghost" onClick={() => load({ quiet: true })} disabled={refreshing}>
            <Icon name="refresh" size={16} />
            {refreshing ? 'Обновляем…' : 'Обновить'}
          </button>
        )}
      />
      <Card title="События" subtitle="Фильтр по типу сущности и идентификатору">
      <div className="filter-bar">
        <Field label="Тип сущности">
          <select value={entityType} onChange={(event) => setEntityType(event.target.value)}>
            <option value="">Все</option>
            {TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
        <Field label="ID сущности">
          <input value={entityId} onChange={(event) => setEntityId(event.target.value.replace(/\D/g, ''))} placeholder="например, 12" />
        </Field>
        <button type="button" className="button small secondary" onClick={() => load()}>Применить</button>
      </div>
      <ErrorText>{error}</ErrorText>
      {loading ? <Spinner /> : items.length === 0 ? <EmptyState title="Записей аудита нет" icon="shield" /> : (
        <>
        <Table head={['Время', 'Действие', 'Сущность', 'ID', 'Пользователь', 'Детали']} compact>
          {pageSlice(items, page, pageSize).map((item) => (
            <tr key={item.id}>
              <td>{fmtDateTime(item.createdAt)}</td>
              <td><strong>{item.action}</strong></td>
              <td>{item.entityType}</td>
              <td>{item.entityId ?? '—'}</td>
              <td>{item.actorName || item.actorLogin || item.dbActor}</td>
              <td>{item.details || '—'}</td>
            </tr>
          ))}
        </Table>
        <Pagination total={items.length} page={page} pageSize={pageSize} onChange={setPage} />
      </>)}
      {refreshing && !loading && <p className="section-note">Обновляем данные…</p>}
      </Card>
    </div>
  );
}

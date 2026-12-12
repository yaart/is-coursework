import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import AppointmentsTable from '../../components/AppointmentsTable.jsx';
import { Card, ErrorText, Spinner, Tabs } from '../../components/ui.jsx';

export default function PatientAppointments() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [tab, setTab] = useState('upcoming');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try {
      setItems(await api('/appointments'));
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

  const filtered = items
    .filter((item) => {
      if (tab === 'upcoming') return item.status === 'planned' && new Date(item.startsAt) > new Date();
      if (tab === 'past') return new Date(item.startsAt) <= new Date() || item.status !== 'planned';
      return true;
    })
    .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt));

  return (
    <Card
      title="Мои записи на приём"
      subtitle="Отмена, перенос и предварительный опросник доступны без звонка в регистратуру"
      actions={<button type="button" className="button small ghost" onClick={load}>Обновить</button>}
    >
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'upcoming', label: 'Предстоящие' },
          { value: 'past', label: 'Прошедшие и завершённые' },
          { value: 'all', label: 'Все' },
        ]}
      />
      <ErrorText>{error}</ErrorText>
      {loading ? <Spinner /> : (
        <AppointmentsTable user={user} items={filtered} onChanged={load} showPatient={false} emptyText="Записей в этой категории нет" />
      )}
    </Card>
  );
}

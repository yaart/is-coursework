import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { fmtDateTime, plural } from '../../lib.js';
import { Badge, Card, EmptyState, ErrorText, Pagination, Spinner, pageSlice } from '../../components/ui.jsx';
import EpisodeDetails from '../../components/EpisodeDetails.jsx';

export default function PatientEpisodes() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    setPage(1);
  }, [items.length]);

  async function load() {
    setLoading(true);
    try {
      setItems(await api(`/episodes/patient/${user.patientId}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [user.patientId]);

  return (
    <>
      <Card title="Эпизоды заболевания" subtitle="История лечения, назначения и результаты исследований">
        <ErrorText>{error}</ErrorText>
        {loading && <Spinner />}
        {!loading && items.length === 0 && <EmptyState title="Эпизодов нет">Эпизод создаёт врач на приёме или при завершении приёма.</EmptyState>}
        <div className="episode-list">
          {pageSlice(items, page, pageSize).map((episode) => (
            <button type="button" className="episode-card" key={episode.id} onClick={() => setSelected(episode.id)}>
              <div>
                <strong>{episode.title}</strong>
                <span>Открыт {fmtDateTime(episode.openedAt)} · последняя активность {fmtDateTime(episode.lastActivityAt)}</span>
              </div>
              <div className="episode-meta">
                <Badge value={episode.status} />
                <small>
                  {episode.appointmentCount} {plural(episode.appointmentCount, 'приём', 'приёма', 'приёмов')}
                  {' · '}
                  {episode.openActionCount} {plural(episode.openActionCount, 'открытое назначение', 'открытых назначения', 'открытых назначений')}
                </small>
              </div>
            </button>
          ))}
        </div>
        <Pagination total={items.length} page={page} pageSize={pageSize} onChange={setPage} />
      </Card>
      {selected && <EpisodeDetails episodeId={selected} user={user} onClose={() => setSelected(null)} />}
    </>
  );
}

import { useEffect, useState } from 'react';
import { api, query } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { fmtDate, fmtDateTime } from '../../lib.js';
import { Badge, Card, EmptyState, ErrorText, Field, Modal, Notice, PageHeader, Pagination, Spinner, pageSlice } from '../../components/ui.jsx';
import EpisodeDetails from '../../components/EpisodeDetails.jsx';

export default function DoctorPatients() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [patients, setPatients] = useState([]);
  const [selected, setSelected] = useState(null);
  const [card, setCard] = useState(null);
  const [episodes, setEpisodes] = useState([]);
  const [episodeId, setEpisodeId] = useState(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [patients.length, search]);

  async function searchPatients(value = search) {
    setLoading(true);
    try {
      setPatients(await api(`/patients${query({ search: value })}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    searchPatients('');
  }, []);

  async function openPatient(patientId) {
    setSelected(patientId);
    setNotice('');
    setError('');
    try {
      const [patientCard, eps] = await Promise.all([
        api(`/patients/${patientId}`),
        api(`/episodes/patient/${patientId}`),
      ]);
      setCard(patientCard);
      setEpisodes(eps);
    } catch (err) {
      setCard(null);
      setEpisodes([]);
      setError(err.message);
    }
  }

  async function createEpisode(event) {
    event.preventDefault();
    if (!selected || !title.trim()) return;
    setBusy(true);
    try {
      await api('/episodes', { method: 'POST', body: { patientId: selected, title } });
      setTitle('');
      setNotice('Эпизод создан');
      await openPatient(selected);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Кабинет врача"
        title="Пациенты"
        description="Доступны только пациенты, с которыми у вас есть приёмы или назначения. Карточка открывает медицинскую историю."
      />
      <div className="page-grid two-columns wide-right">
      <Card title="Список пациентов" subtitle="Доступны пациенты, с которыми у вас есть приёмы или назначения">
        <div className="search-row">
          <input
            value={search}
            placeholder="ФИО, логин или полис"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && searchPatients()}
          />
          <button type="button" className="button secondary" onClick={() => searchPatients()}>Найти</button>
        </div>
        <ErrorText>{error}</ErrorText>
        {loading && <Spinner />}
        <div className="patient-list">
          {pageSlice(patients, page, pageSize).map((patient) => (
            <button
              type="button"
              key={patient.patientId}
              className={selected === patient.patientId ? 'patient-row active' : 'patient-row'}
              onClick={() => openPatient(patient.patientId)}
            >
              <div>
                <strong>{patient.fullName}</strong>
                <span>{fmtDate(patient.birthDate)} · полис {patient.omsNumber}</span>
              </div>
              {patient.blocked && <Badge value="cancelled">Заблокирован</Badge>}
            </button>
          ))}
          {!loading && patients.length === 0 && <EmptyState title="Пациенты не найдены" />}
        </div>
        <Pagination total={patients.length} page={page} pageSize={pageSize} onChange={setPage} />
      </Card>

      <div className="page-grid">
        {!card && (
          <Card>
            <EmptyState title="Выберите пациента">
              Появятся карточка и медицинская история.
            </EmptyState>
            <div className="form-actions">
              <button type="button" className="button ghost" onClick={() => setHelpOpen(true)}>
                Как это работает
              </button>
            </div>
          </Card>
        )}
        {card && (
          <>
            <Card title={card.fullName} subtitle={`Дата рождения: ${fmtDate(card.birthDate)} · полис ${card.omsNumber}`}>
              <Notice tone="success">{notice}</Notice>
              <form className="inline-form" onSubmit={createEpisode}>
                <Field label="Новый эпизод заболевания" className="grow">
                  <input
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Например, ОРВИ, декабрь 2026"
                    required
                  />
                </Field>
                <button type="submit" className="button secondary" disabled={busy || !title.trim()}>Создать эпизод</button>
              </form>
            </Card>

            <Card title="Эпизоды и медицинская история">
              {episodes.length === 0 && <EmptyState title="Эпизодов нет" />}
              <div className="episode-list">
                {episodes.map((episode) => (
                  <button type="button" className="episode-card" key={episode.id} onClick={() => setEpisodeId(episode.id)}>
                    <div>
                      <strong>{episode.title}</strong>
                      <span>Открыт {fmtDateTime(episode.openedAt)} · активность {fmtDateTime(episode.lastActivityAt)}</span>
                    </div>
                    <div className="episode-meta">
                      <Badge value={episode.status} />
                      <small>приёмов: {episode.appointmentCount} · назначений: {episode.openActionCount}</small>
                    </div>
                  </button>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>

      </div>

      {helpOpen && (
        <Modal title="Как выбрать пациента" onClose={() => setHelpOpen(false)}>
          <p className="section-note">
            Выберите пациента в списке слева — появятся его карточка и медицинская история:
            эпизоды, приёмы и назначения. Список доступен только по вашим пациентам —
            тем, с которыми у вас уже есть приёмы или назначения.
          </p>
          <Notice>
            Нужного пациента нет в списке? Это означает, что у вас с ним ещё не было
            взаимодействий — первый приём оформляется через запись на приём.
          </Notice>
        </Modal>
      )}

      {episodeId && (
        <EpisodeDetails
          episodeId={episodeId}
          user={user}
          onClose={() => {
            setEpisodeId(null);
            if (selected) openPatient(selected);
          }}
        />
      )}
    </div>
  );
}

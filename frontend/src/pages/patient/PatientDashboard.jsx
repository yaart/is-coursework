import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { fmtDateTime, fmtDayLong, fmtTime, humanWait, plural } from '../../lib.js';
import { Badge, Card, EmptyState, ErrorText, PageHeader, Spinner, Stat } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import EpisodeDetails from '../../components/EpisodeDetails.jsx';

export default function PatientDashboard({ navigate }) {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [offers, setOffers] = useState([]);
  const [episodes, setEpisodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  const [selectedEpisode, setSelectedEpisode] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const [appts, ofs, eps] = await Promise.all([
        api('/appointments'),
        api('/waitlist/offers'),
        api(`/episodes/patient/${user.patientId}`),
      ]);
      setAppointments(appts);
      setOffers(ofs);
      setEpisodes(eps);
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

  const upcoming = appointments
    .filter((item) => item.status === 'planned' && new Date(item.startsAt) > new Date())
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const activeEpisodes = episodes.filter((item) => item.status === 'active');
  const next = upcoming[0];

  async function act(holdId, action) {
    setBusy(holdId);
    try {
      await api(`/waitlist/holds/${holdId}/${action}`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorText>{error}</ErrorText>;

  const attention = [];
  if (offers.length > 0) {
    attention.push({
      key: 'offers',
      icon: 'clock',
      title: offers.length === 1
        ? 'Предложен 1 слот'
        : `Предложено ${offers.length} ${plural(offers.length, 'слот', 'слота', 'слотов')}`,
      text: 'Подтвердите, пока не истёк срок резерва',
      action: () => navigate('waitlist'),
    });
  }
  if (next && !next.questionnaireSubmissionId) {
    attention.push({
      key: 'questionnaire',
      icon: 'clipboard',
      title: 'Опросник перед приёмом',
      text: `К приёму ${fmtDayLong(next.startsAt)} можно заполнить заранее`,
      action: () => navigate('appointments'),
    });
  }
  if (activeEpisodes.length > 0) {
    attention.push({
      key: 'episodes',
      icon: 'folder',
      title: activeEpisodes.length === 1
        ? 'Активный эпизод: 1'
        : `Активные эпизоды: ${activeEpisodes.length}`,
      text: 'Откройте историю, чтобы проверить назначения',
      action: () => navigate('episodes'),
    });
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Личный кабинет"
        title={`Здравствуйте, ${user.fullName}`}
        description="Записи, лист ожидания и медицинские эпизоды в одном месте. Данные доступны только вам и вашему врачу."
        actions={(
          <>
            <button type="button" className="button primary" onClick={() => navigate('booking')}>
              <Icon name="calendar-plus" size={16} />
              Записаться на приём
            </button>
            <button type="button" className="button ghost" onClick={() => navigate('waitlist')}>
              <Icon name="clock" size={16} />
              Лист ожидания
            </button>
          </>
        )}
      />

      <div className="dashboard-grid">
        <div className="dashboard-main">
          <Card
            title="Ближайший приём"
            actions={<button type="button" className="link-button" onClick={() => navigate('appointments')}>Все записи</button>}
          >
            {!next && (
              <EmptyState title="Будущих приёмов нет" icon="calendar">
                Запишитесь самостоятельно или встаньте в лист ожидания — система предложит освободившийся слот.
              </EmptyState>
            )}
            {next && (
              <div className="next-appointment">
                <div className="next-date">
                  <strong>{new Date(next.startsAt).getDate()}</strong>
                  <span>{new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(new Date(next.startsAt))}</span>
                </div>
                <div className="next-info">
                  <h3>{next.doctorName}</h3>
                  <p>{next.specialtyName} · {fmtDayLong(next.startsAt)}, {fmtTime(next.startsAt)}–{fmtTime(next.endsAt)}</p>
                  <div className="next-meta">
                    <Badge value={next.status} />
                    <span className="chip">{next.bookingType === 'self' ? 'самостоятельная запись' : next.bookingType === 'referral' ? 'по направлению' : 'повторный приём'}</span>
                    {next.questionnaireSubmissionId
                      ? <span className="chip">опросник заполнен</span>
                      : <span className="chip">опросник не заполнен</span>}
                  </div>
                </div>
              </div>
            )}
          </Card>

          <Card
            title="Ближайшие записи"
            subtitle="Запланированные приёмы в порядке времени"
            actions={<button type="button" className="link-button" onClick={() => navigate('appointments')}>Открыть список</button>}
          >
            {upcoming.length === 0 && <EmptyState title="Записей пока нет" icon="calendar" />}
            {upcoming.slice(0, 4).map((appointment) => (
              <div className="appointment-line" key={appointment.appointmentId}>
                <div className="date-tile">
                  <strong>{new Date(appointment.startsAt).getDate()}</strong>
                  <span>{new Intl.DateTimeFormat('ru-RU', { month: 'short' }).format(new Date(appointment.startsAt))}</span>
                </div>
                <div className="appointment-line-info">
                  <strong>{fmtTime(appointment.startsAt)} · {appointment.doctorName}</strong>
                  <span>{appointment.specialtyName} · кабинет уточняйте в регистратуре</span>
                </div>
                <Badge value={appointment.status} />
              </div>
            ))}
          </Card>

          <Card
            title="Активные эпизоды"
            subtitle="История лечения, назначения и результаты"
            actions={<button type="button" className="link-button" onClick={() => navigate('episodes')}>Все эпизоды</button>}
          >
            {activeEpisodes.length === 0 && <EmptyState title="Активных эпизодов нет" icon="folder" />}
            {activeEpisodes.slice(0, 3).map((episode) => (
              <button
                type="button"
                className="appointment-line"
                key={episode.id}
                onClick={() => setSelectedEpisode(episode.id)}
              >
                <div className="appointment-line-info">
                  <strong>{episode.title}</strong>
                  <span>Открыт {fmtDateTime(episode.openedAt)} · приёмов: {episode.appointmentCount} · назначений: {episode.openActionCount}</span>
                </div>
                <Badge value={episode.status} />
                <Icon name="chevron-right" size={15} />
              </button>
            ))}
          </Card>
        </div>

        <div className="dashboard-side">
          <div className="stats-row">
            <Stat label="Ближайший приём" value={next ? fmtTime(next.startsAt) : '—'} hint={next ? fmtDayLong(next.startsAt) : 'Записей нет'} />
            <Stat label="Предложения" value={offers.length} hint={offers.length ? 'Требуют решения' : 'Нет активных'} tone={offers.length ? 'amber' : ''} />
            <Stat label="Эпизоды" value={activeEpisodes.length} hint={activeEpisodes.length ? 'Активные' : 'Нет открытых'} />
          </div>

          <Card title="Следующие шаги" subtitle="Что полезно сделать до приёма">
            {attention.length === 0 && (
              <EmptyState title="Всё под контролем" icon="check">Новых задач нет. Следующий приём отображается в карточке.</EmptyState>
            )}
            <div className="attention-list">
              {attention.map((item) => (
                <button type="button" className="attention-item" key={item.key} onClick={item.action}>
                  <span className="attention-icon"><Icon name={item.icon} size={16} /></span>
                  <span className="attention-text">
                    <strong>{item.title}</strong>
                    <span>{item.text}</span>
                  </span>
                  <Icon name="chevron-right" size={15} />
                </button>
              ))}
            </div>
          </Card>

          {offers.length > 0 && (
            <Card title="Предложенные слоты" subtitle={`Резерв действует ${humanWait(30)} с момента предложения`}>
              <div className="offer-list">
                {offers.map((offer) => (
                  <div className="offer-card" key={offer.holdId}>
                    <div>
                      <strong>{fmtDayLong(offer.startsAt)}, {fmtTime(offer.startsAt)}</strong>
                      <span>{offer.doctorName} · {offer.specialtyName}</span>
                      <small>Подтвердить до {fmtDateTime(offer.expiresAt)}</small>
                    </div>
                    <div className="row-actions">
                      <button type="button" className="button small primary" disabled={busy === offer.holdId} onClick={() => act(offer.holdId, 'confirm')}>
                        Подтвердить
                      </button>
                      <button type="button" className="button small ghost" disabled={busy === offer.holdId} onClick={() => act(offer.holdId, 'decline')}>
                        Отказаться
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

        </div>
      </div>
      {selectedEpisode && (
        <EpisodeDetails episodeId={selectedEpisode} user={user} onClose={() => setSelectedEpisode(null)} />
      )}
    </div>
  );
}

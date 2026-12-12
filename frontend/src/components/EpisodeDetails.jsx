import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { fmtDateTime, kindLabel } from '../lib.js';
import { Badge, Definition, EmptyState, ErrorText, Field, Modal, Spinner } from './ui.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

export default function EpisodeDetails({ episodeId, user, onClose }) {
  const [episode, setEpisode] = useState(null);
  const [actions, setActions] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [results, setResults] = useState([]);
  const [summary, setSummary] = useState(null);
  const [specialties, setSpecialties] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionForm, setActionForm] = useState({ kind: 'referral', targetSpecialtyId: '', title: '' });
  const [busy, setBusy] = useState(false);
  const [resultAction, setResultAction] = useState(null);
  const [resultText, setResultText] = useState('');
  const confirm = useConfirm();

  const isDoctor = user.role === 'doctor';

  async function load() {
    setLoading(true);
    try {
      const [ep, acts, appts, res] = await Promise.all([
        api(`/episodes/${episodeId}`),
        api(`/episodes/${episodeId}/actions`),
        api(`/episodes/${episodeId}/appointments`),
        api(`/episodes/${episodeId}/study-results`),
      ]);
      setEpisode(ep);
      setActions(acts);
      setAppointments(appts);
      setResults(res);
      setError('');
      if (isDoctor) {
        api(`/episodes/${episodeId}/summary`).then(setSummary).catch(() => setSummary(null));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [episodeId]);

  useEffect(() => {
    if (isDoctor) api('/catalog/specialties').then(setSpecialties).catch(() => {});
  }, [isDoctor]);

  async function changeStatus(status) {
    setBusy(true);
    setError('');
    try {
      if (status === 'closed') {
        const confirmed = await confirm({
          title: 'Закрытие эпизода',
          message: 'Закрыть эпизод?',
          detail: 'Если в нём остались назначения или будущие приёмы, они будут принудительно закрыты.',
          confirmLabel: 'Закрыть эпизод',
        });
        if (!confirmed) {
          setBusy(false);
          return;
        }
        await api(`/episodes/${episodeId}/close?confirm=true`, { method: 'POST' });
      } else {
        await api(`/episodes/${episodeId}/reopen`, { method: 'POST' });
      }
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function createAction(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/episodes/${episodeId}/actions`, {
        method: 'POST',
        body: {
          kind: actionForm.kind,
          targetSpecialtyId: actionForm.kind === 'study' ? null : Number(actionForm.targetSpecialtyId),
          title: actionForm.title,
        },
      });
      setActionForm({ kind: 'referral', targetSpecialtyId: '', title: '' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelAction(actionId) {
    const confirmed = await confirm({
      title: 'Отмена назначения',
      message: 'Отменить назначение?',
      detail: 'Направление или повторный приём будет закрыт, запись по нему也会被 отменена.',
      confirmLabel: 'Отменить назначение',
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await api(`/episodes/actions/${actionId}/cancel`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveResult() {
    if (!resultAction || !resultText.trim()) return;
    setBusy(true);
    try {
      await api('/appointments/study-results', {
        method: 'POST',
        body: { careActionId: resultAction, resultText },
      });
      setResultAction(null);
      setResultText('');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={episode ? `Эпизод: ${episode.title}` : 'Эпизод заболевания'} onClose={onClose} wide footer={
      <button type="button" className="button ghost" onClick={onClose}>Закрыть</button>
    }>
      {loading && <Spinner />}
      <ErrorText>{error}</ErrorText>
      {episode && (
        <>
          <Definition items={[
            { label: 'Пациент', value: episode.patientName },
            { label: 'Статус', value: <Badge value={episode.status} /> },
            { label: 'Открыт', value: fmtDateTime(episode.openedAt) },
            { label: 'Последняя активность', value: fmtDateTime(episode.lastActivityAt) },
            { label: 'Приёмов', value: episode.appointmentCount },
            { label: 'Открытых назначений', value: episode.openActionCount },
          ]} />

          {isDoctor && (
            <div className="form-actions left">
              {episode.status === 'active' ? (
                <button type="button" className="button danger" onClick={() => changeStatus('closed')} disabled={busy}>
                  Закрыть эпизод
                </button>
              ) : (
                <button type="button" className="button secondary" onClick={() => changeStatus('active')} disabled={busy}>
                  Открыть заново
                </button>
              )}
            </div>
          )}

          <h4 className="section-title">Назначения</h4>
          {actions.length === 0 && <EmptyState title="Назначений нет" />}
          {actions.length > 0 && (
            <div className="mini-table">
              {actions.map((action) => (
                <div className="mini-row" key={action.id}>
                  <div>
                    <strong>{action.title}</strong>
                    <span>{kindLabel(action.kind)}{action.targetSpecialtyName ? ` · ${action.targetSpecialtyName}` : ''} · {action.createdByDoctorName}</span>
                  </div>
                  <div className="mini-actions">
                    <Badge value={action.status} />
                    {isDoctor && action.status === 'assigned' && (
                      <button type="button" className="link-button danger" onClick={() => cancelAction(action.id)}>
                        Отменить
                      </button>
                    )}
                    {isDoctor && action.kind === 'study' && ['assigned', 'booked'].includes(action.status) && (
                      <button type="button" className="link-button" onClick={() => {
                        setResultAction(action.id);
                        setResultText('');
                      }}>
                        Внести результат
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {resultAction && (
            <div className="inline-form card inset">
              <Field label={`Результат исследования`} required>
                <textarea rows={3} value={resultText} onChange={(event) => setResultText(event.target.value)} />
              </Field>
              <div className="form-actions">
                <button type="button" className="button primary" disabled={busy || !resultText.trim()} onClick={saveResult}>
                  Сохранить результат
                </button>
                <button type="button" className="button ghost" onClick={() => setResultAction(null)}>Отмена</button>
              </div>
            </div>
          )}

          {results.length > 0 && (
            <>
              <h4 className="section-title">Результаты исследований</h4>
              {results.map((result) => (
                <div className="addendum" key={result.id}>
                  <span>{result.resultText}</span>
                  <small>{result.enteredBy} · {fmtDateTime(result.performedAt)}</small>
                </div>
              ))}
            </>
          )}

          <h4 className="section-title">Приёмы по эпизоду</h4>
          {appointments.length === 0 && <EmptyState title="Приёмов пока нет" />}
          {appointments.length > 0 && (
            <div className="mini-table">
              {appointments.map((appointment) => (
                <div className="mini-row" key={appointment.appointmentId}>
                  <div>
                    <strong>{fmtDateTime(appointment.startsAt)}</strong>
                    <span>{appointment.doctorName} · {appointment.specialtyName}</span>
                  </div>
                  <Badge value={appointment.status} />
                </div>
              ))}
            </div>
          )}

          {isDoctor && episode.status === 'active' && (
            <form className="card inset" onSubmit={createAction}>
              <h4>Добавить назначение</h4>
              <div className="form-row three">
                <Field label="Вид" required>
                  <select
                    value={actionForm.kind}
                    onChange={(event) => setActionForm((current) => ({ ...current, kind: event.target.value }))}
                  >
                    <option value="referral">Направление</option>
                    <option value="followup">Повторный приём</option>
                    <option value="study">Исследование</option>
                  </select>
                </Field>
                <Field label="Специальность" required={actionForm.kind !== 'study'}>
                  <select
                    value={actionForm.targetSpecialtyId}
                    onChange={(event) => setActionForm((current) => ({ ...current, targetSpecialtyId: event.target.value }))}
                    disabled={actionForm.kind === 'study'}
                    required={actionForm.kind !== 'study'}
                  >
                    <option value="">Выберите…</option>
                    {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </Field>
                <Field label="Название" required>
                  <input
                    value={actionForm.title}
                    onChange={(event) => setActionForm((current) => ({ ...current, title: event.target.value }))}
                    placeholder="Например, консультация кардиолога"
                    required
                  />
                </Field>
              </div>
              <div className="form-actions">
                <button type="submit" className="button secondary" disabled={busy}>Добавить назначение</button>
              </div>
            </form>
          )}

          {summary && (
            <details className="summary">
              <summary>Полная сводка эпизода (JSON)</summary>
              <pre>{JSON.stringify(summary, null, 2)}</pre>
            </details>
          )}
        </>
      )}
    </Modal>
  );
}

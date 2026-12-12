import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { bookingLabel, fmtDateTime, fmtTime } from '../lib.js';
import { Badge, EmptyState, ErrorText, Pagination, Table, pageSlice } from './ui.jsx';
import { CompleteAppointmentModal, MoveAppointmentModal, NotesModal } from './AppointmentModals.jsx';
import QuestionnaireModal from './QuestionnaireModal.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

export default function AppointmentsTable({ user, items, onChanged, showPatient = true, emptyText = 'Записей нет' }) {
  const [modal, setModal] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);
  const confirm = useConfirm();
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [items.length]);

  const isPatient = user.role === 'patient';
  const isDoctor = user.role === 'doctor';
  const isStaff = user.role === 'registrar' || user.role === 'admin';

  async function cancel(appointment) {
    const confirmed = await confirm({
      title: 'Отмена записи',
      message: 'Отменить запись на приём?',
      detail: fmtDateTime(appointment.startsAt),
      confirmLabel: 'Отменить запись',
    });
    if (!confirmed) return;
    setBusyId(appointment.appointmentId);
    setError('');
    try {
      await api(`/appointments/${appointment.appointmentId}/cancel`, { method: 'POST' });
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function noShow(appointment) {
    const confirmed = await confirm({
      title: 'Отметка о неявке',
      message: 'Отметить неявку пациента?',
      detail: 'Приём будет закрыт как несостоявшийся, а слот станет свободным.',
      confirmLabel: 'Отметить неявку',
    });
    if (!confirmed) return;
    setBusyId(appointment.appointmentId);
    setError('');
    try {
      await api(`/appointments/${appointment.appointmentId}/no-show`, { method: 'POST' });
      onChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  function changed() {
    setModal(null);
    onChanged?.();
  }

  if (items.length === 0) return <EmptyState title={emptyText} />;

  return (
    <>
      <ErrorText>{error}</ErrorText>
      <Table head={[
        'Дата и время',
        ...(showPatient ? ['Пациент'] : []),
        'Врач',
        'Специальность',
        'Тип',
        'Статус',
        'Действия',
      ]}>
        {pageSlice(items, page, pageSize).map((appointment) => {
          const planned = appointment.status === 'planned';
          const completed = appointment.status === 'completed';
          return (
            <tr key={appointment.appointmentId}>
              <td>
                <strong>{fmtDateTime(appointment.startsAt)}</strong>
                <small className="cell-sub">{fmtTime(appointment.startsAt)}–{fmtTime(appointment.endsAt)}</small>
              </td>
              {showPatient && (
                <td>
                  {appointment.patientName}
                  <small className="cell-sub">{appointment.birthDate || ''}</small>
                </td>
              )}
              <td>{appointment.doctorName}</td>
              <td>{appointment.specialtyName}</td>
              <td>{bookingLabel(appointment.bookingType)}</td>
              <td><Badge value={appointment.status} /></td>
              <td>
                <div className="row-actions">
                  {isPatient && planned && (
                    <>
                      <button type="button" className="link-button" onClick={() => setModal({ type: 'questionnaire', appointment })}>
                        Опросник
                      </button>
                      <button type="button" className="link-button" onClick={() => setModal({ type: 'move', appointment })}>
                        Перенести
                      </button>
                      <button type="button" className="link-button danger" onClick={() => cancel(appointment)} disabled={busyId === appointment.appointmentId}>
                        Отменить
                      </button>
                    </>
                  )}
                  {isPatient && completed && (
                    <button type="button" className="link-button" onClick={() => setModal({ type: 'notes', appointment })}>
                      Заключение
                    </button>
                  )}
                  {isDoctor && planned && (
                    <>
                      <button type="button" className="button small primary" onClick={() => setModal({ type: 'complete', appointment })}>
                        Завершить
                      </button>
                      <button type="button" className="link-button" onClick={() => setModal({ type: 'questionnaire', appointment })}>
                        Опросник
                      </button>
                      <button type="button" className="link-button danger" onClick={() => noShow(appointment)} disabled={busyId === appointment.appointmentId}>
                        Неявка
                      </button>
                    </>
                  )}
                  {isDoctor && completed && (
                    <button type="button" className="link-button" onClick={() => setModal({ type: 'notes', appointment })}>
                      Медзапись
                    </button>
                  )}
                  {isStaff && planned && (
                    <>
                      <button type="button" className="link-button" onClick={() => setModal({ type: 'move', appointment })}>
                        Перенести
                      </button>
                      <button type="button" className="link-button danger" onClick={() => cancel(appointment)} disabled={busyId === appointment.appointmentId}>
                        Отменить
                      </button>
                      <button type="button" className="link-button" onClick={() => noShow(appointment)} disabled={busyId === appointment.appointmentId}>
                        Неявка
                      </button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </Table>
      <Pagination total={items.length} page={page} pageSize={pageSize} onChange={setPage} />

      {modal?.type === 'notes' && (
        <NotesModal appointmentId={modal.appointment.appointmentId} user={user} onClose={() => setModal(null)} />
      )}
      {modal?.type === 'move' && (
        <MoveAppointmentModal
          appointment={modal.appointment}
          user={user}
          onClose={() => setModal(null)}
          onMoved={changed}
        />
      )}
      {modal?.type === 'complete' && (
        <CompleteAppointmentModal
          appointment={modal.appointment}
          onClose={() => setModal(null)}
          onCompleted={changed}
        />
      )}
      {modal?.type === 'questionnaire' && (
        <QuestionnaireModal
          appointmentId={modal.appointment.appointmentId}
          readOnly={!isPatient}
          onClose={() => setModal(null)}
        />
      )}
    </>
  );
}

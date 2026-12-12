import { useState } from 'react';
import { useAuth } from '../../auth.jsx';
import BookingForm from '../../components/BookingForm.jsx';
import { Card, Modal, Notice, PageHeader } from '../../components/ui.jsx';

export default function PatientBooking({ navigate }) {
  const { user } = useAuth();
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Личный кабинет"
        title="Запись на приём"
        description="Выберите специальность, врача и удобное время"
        actions={(
          <button type="button" className="button ghost" onClick={() => setHelpOpen(true)}>
            Как это работает
          </button>
        )}
      />
      <Card>
        <BookingForm user={user} onBooked={() => navigate('appointments')} />
      </Card>

      {helpOpen && (
        <Modal title="Как это работает" onClose={() => setHelpOpen(false)}>
          <ol className="steps">
            <li><strong>Выберите специальность.</strong> Для терапевта доступна самостоятельная запись, к узким специалистам — по направлению врача.</li>
            <li><strong>Найдите слот.</strong> Показаны только свободные интервалы с учётом квот и ваших других записей.</li>
            <li><strong>Подтвердите.</strong> Запись сразу появится в разделе «Мои записи». Перед приёмом заполните опросник врача.</li>
          </ol>
          <Notice>
            Если подходящего времени нет, встаньте в <button type="button" className="link-button" onClick={() => { setHelpOpen(false); navigate('waitlist'); }}>лист ожидания</button>.
            При освобождении слота система предложит его вам на 30 минут.
          </Notice>
        </Modal>
      )}
    </div>
  );
}

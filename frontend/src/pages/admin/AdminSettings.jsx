import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import {
  Card, ErrorText, Field, Notice, PageHeader, Spinner, Stat,
} from '../../components/ui.jsx';

export default function AdminSettings() {
  const [form, setForm] = useState({ holdMinutes: 30, inactivityDays: 60 });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    try {
      const result = await api('/admin/settings');
      setForm({
        holdMinutes: result.holdMinutes,
        inactivityDays: result.inactivityDays,
      });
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

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api('/admin/settings', { method: 'PUT', body: form });
      setForm(result);
      setNotice('Параметры сохранены. Новые значения применяются к следующим операциям.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Администрирование"
        title="Настройки системы"
        description="Сроки резервирования слотов и автоматического закрытия эпизодов. Изменения применяются без перезапуска."
      />

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <div className="stats-row small">
        <Stat label="Резерв предложенного слота" value={`${form.holdMinutes} мин`} hint="По умолчанию 30 минут" />
        <Stat label="Закрытие неактивного эпизода" value={`${form.inactivityDays} дн.`} hint="По умолчанию 60 дней" />
      </div>

      <Card
        title="Параметры системы"
        subtitle="Сроки, которые применяются планировщиком и правилами листа ожидания"
      >
        {loading ? <Spinner /> : (
          <form className="form-grid narrow-form" onSubmit={submit}>
            <Field
              label="Резерв слота, минут"
              hint="Сколько времени пациент может подтвердить предложенный лист ожидания слот"
              required
            >
              <input
                type="number"
                min="1"
                max="1440"
                value={form.holdMinutes}
                onChange={(event) => update('holdMinutes', Number(event.target.value))}
                required
              />
            </Field>
            <Field
              label="Неактивность эпизода, дней"
              hint="Через сколько дней без операций эпизод может быть закрыт автоматически"
              required
            >
              <input
                type="number"
                min="1"
                max="3650"
                value={form.inactivityDays}
                onChange={(event) => update('inactivityDays', Number(event.target.value))}
                required
              />
            </Field>
            <div className="form-actions">
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'Сохраняем…' : 'Сохранить параметры'}
              </button>
            </div>
          </form>
        )}
      </Card>

      <Card title="Как это работает" subtitle="Изменения не требуют перезапуска приложения">
        <ul className="plain-list">
          <li>Резерв создаётся функцией предложения слота и занимает слот и квоту до подтверждения.</li>
          <li>Планировщик проверяет истёкшие резервы каждые 30 секунд и передаёт слот следующему подходящему пациенту.</li>
          <li>Эпизоды закрываются по расписанию раз в сутки, только если нет будущих приёмов и незавершённых мероприятий.</li>
          <li>Квоты и длительность приёма задаются в разделе «Расписания» для каждого рабочего дня.</li>
        </ul>
      </Card>
    </div>
  );
}

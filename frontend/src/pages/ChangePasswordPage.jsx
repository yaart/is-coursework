import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { ErrorText, Field } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';

export default function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', repeatPassword: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    if (form.newPassword !== form.repeatPassword) {
      setError('Новый пароль и подтверждение не совпадают');
      return;
    }
    setBusy(true);
    try {
      await changePassword(form.currentPassword, form.newPassword);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="password-page">
      <div className="login-card">
        <div className="brand">
          <span className="brand-mark"><Icon name="plus" size={20} strokeWidth={2.4} /></span>
          <span className="brand-copy">
            <strong>Поликлиника</strong>
            <small>медицинская информационная система</small>
          </span>
        </div>

        <span className="eyebrow">Безопасность учётной записи</span>
        <h1>Смените временный пароль</h1>
        <p className="muted">
          Учётная запись <strong>{user.login}</strong> создана сотрудником. Пока пароль
          не изменён, доступ к медицинским данным и разделам системы закрыт.
        </p>

        <form className="form-grid" onSubmit={submit}>
          <Field label="Текущий пароль" required>
            <input
              type="password"
              value={form.currentPassword}
              onChange={(event) => update('currentPassword', event.target.value)}
              autoComplete="current-password"
              required
            />
          </Field>
          <Field label="Новый пароль" hint="не менее 8 символов" required>
            <input
              type="password"
              value={form.newPassword}
              onChange={(event) => update('newPassword', event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          <Field label="Повторите новый пароль" required>
            <input
              type="password"
              value={form.repeatPassword}
              onChange={(event) => update('repeatPassword', event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>

          <ErrorText>{error}</ErrorText>

          <button type="submit" className="button primary block" disabled={busy}>
            {busy ? 'Сохраняем…' : 'Сменить пароль и продолжить'}
          </button>
        </form>

        <button type="button" className="link-button password-logout" onClick={logout}>
          Выйти из системы
        </button>
      </div>
    </div>
  );
}

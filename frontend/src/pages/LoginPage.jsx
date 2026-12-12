import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { ErrorText, Field, Spinner } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { today } from '../lib.js';

const DEMO = [
  { login: 'patient1', role: 'Пациент' },
  { login: 'doctor1', role: 'Врач' },
  { login: 'registrar', role: 'Регистратура' },
  { login: 'admin', role: 'Администратор' },
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const [tab, setTab] = useState('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    login: '',
    password: '',
    fullName: '',
    birthDate: '',
    omsNumber: '',
  });

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (tab === 'login') {
        await login(form.login.trim(), form.password);
      } else {
        await register({
          login: form.login.trim(),
          password: form.password,
          fullName: form.fullName.trim(),
          birthDate: form.birthDate,
          omsNumber: form.omsNumber,
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function fillDemo(loginValue) {
    setTab('login');
    setForm((current) => ({ ...current, login: loginValue, password: 'demo123' }));
    setError('');
  }

  return (
    <div className="login-page">
      <div className="login-hero">
        <div className="brand large">
          <div className="brand-mark"><Icon name="plus" size={22} strokeWidth={2.4} /></div>
          <div className="brand-copy">
            <strong>Поликлиника</strong>
            <small>медицинская информационная система</small>
          </div>
        </div>
        <h1>Запись на приём, электронная очередь и медицинские записи в одном месте</h1>
        <p>
          Динамический лист ожидания сам предложит освободившийся слот, а врач получит
          ответы пациента на опросник ещё до начала приёма.
        </p>
        <ul className="login-features">
          <li>Запись на приём и перенос без звонка в регистратуру</li>
          <li>Лист ожидания с автоматическим предложением слота на 30 минут</li>
          <li>Электронная медицинская запись, эпизоды и назначения</li>
          <li>Опросники с ветвлением и версионированием</li>
          <li>Аналитика загрузки врачей, квот и неявок</li>
        </ul>
        <div className="demo-box">
          <strong>Демонстрационные входы</strong>
          <span>пароль для всех: <b>demo123</b></span>
          <div className="demo-buttons">
            {DEMO.map((item) => (
              <button key={item.login} type="button" onClick={() => fillDemo(item.login)}>
                {item.role}<small>{item.login}</small>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="login-panel">
        <div className="login-card">
          <div className="login-tabs">
            <button type="button" className={tab === 'login' ? 'active' : ''} onClick={() => setTab('login')}>
              Вход
            </button>
            <button type="button" className={tab === 'register' ? 'active' : ''} onClick={() => setTab('register')}>
              Регистрация пациента
            </button>
          </div>

          <form onSubmit={submit} className="form-grid">
            <Field label="Логин" required>
              <input
                value={form.login}
                onChange={(e) => update('login', e.target.value)}
                autoComplete="username"
                minLength={3}
                required
              />
            </Field>

            <Field label="Пароль" required>
              <input
                type="password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                minLength={8}
                required
              />
            </Field>

            {tab === 'register' && (
              <>
                <Field label="ФИО" required>
                  <input value={form.fullName} onChange={(e) => update('fullName', e.target.value)} required />
                </Field>
                <Field label="Дата рождения" required>
                  <input
                    type="date"
                    value={form.birthDate}
                    max={today()}
                    onChange={(e) => update('birthDate', e.target.value)}
                    required
                  />
                </Field>
                <Field label="Полис ОМС" hint="16 цифр" required>
                  <input
                    value={form.omsNumber}
                    onChange={(e) => update('omsNumber', e.target.value.replace(/\D/g, '').slice(0, 16))}
                    inputMode="numeric"
                    pattern="\d{16}"
                    required
                  />
                </Field>
              </>
            )}

            <ErrorText>{error}</ErrorText>

            <button type="submit" className="button primary block" disabled={busy}>
              {busy ? 'Подождите…' : tab === 'login' ? 'Войти в систему' : 'Зарегистрироваться'}
            </button>
          </form>

          {tab === 'register' && (
            <p className="muted small">
              После регистрации вы сможете записаться к терапевту самостоятельно или встать в лист ожидания.
            </p>
          )}

          {busy && <Spinner center={false} />}
        </div>
      </div>
    </div>
  );
}

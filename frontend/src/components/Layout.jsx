import { useEffect, useRef, useState } from 'react';
import { api, query } from '../api.js';
import { plural, relativeTime, roleLabel } from '../lib.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import { ErrorText, Field, Modal } from './ui.jsx';

const KIND_ICONS = {
  appointment: 'calendar',
  appointment_new: 'user',
  appointment_cancelled: 'calendar',
  waitlist_offer: 'clock',
  care_action: 'file-text',
  questionnaire: 'clipboard',
  system: 'bell',
};

function NotificationBell({ navigate }) {
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState('active');
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const panelRef = useRef(null);

  async function loadCount() {
    try {
      const result = await api('/notifications/unread-count');
      setUnread(result.count);
    } catch {
      /* the counter must never break the page */
    }
  }

  async function loadList(target = scope) {
    setLoading(true);
    try {
      const result = await api(`/notifications${query({ archived: target === 'archive' ? true : undefined })}`);
      setItems(result);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCount();
    const timer = setInterval(loadCount, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    loadList(scope);
    const handler = (event) => {
      if (panelRef.current && !panelRef.current.contains(event.target)) setOpen(false);
    };
    const escape = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', escape);
    };
  }, [open, scope]);

  async function markRead(id) {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, read: true } : item)));
    setUnread((count) => Math.max(0, count - 1));
    try {
      await api(`/notifications/${id}/read`, { method: 'POST' });
    } catch {
      await loadCount();
    }
  }

  async function openItem(item) {
    if (scope === 'archive') return;
    if (!item.read) await markRead(item.id);
    setOpen(false);
    if (item.link) navigate(item.link);
  }

  async function markAll() {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems((current) => current.map((item) => ({ ...item, read: true })));
      setUnread(0);
    } catch (err) {
      setError(err.message);
    }
  }

  async function act(item, action) {
    setBusyId(item.id);
    setError('');
    try {
      if (action === 'delete') {
        const approved = await confirm({
          title: 'Удаление уведомления',
          message: 'Удалить уведомление без возможности восстановления?',
          detail: item.message,
          confirmLabel: 'Удалить',
        });
        if (!approved) return;
        await api(`/notifications/${item.id}`, { method: 'DELETE' });
      } else {
        await api(`/notifications/${item.id}/${action}`, { method: 'POST' });
      }
      await loadList();
      await loadCount();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function clearArchive() {
    const approved = await confirm({
      title: 'Очистка архива',
      message: 'Удалить все уведомления из архива?',
      detail: 'Активные уведомления и журнал аудита не пострадают.',
      confirmLabel: 'Очистить архив',
    });
    if (!approved) return;
    try {
      const result = await api('/notifications/archived', { method: 'DELETE' });
      setNotice(`Удалено ${result.deleted} ${plural(result.deleted, 'уведомление', 'уведомления', 'уведомлений')}`);
      await loadList();
      await loadCount();
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <div className="bell" ref={panelRef}>
      <button
        type="button"
        className={`bell-button ${unread ? 'has-unread' : ''}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={`Уведомления${unread ? `, новых: ${unread}` : ''}`}
      >
        <Icon name="bell" size={18} />
        <span className="bell-label">Уведомления</span>
        {unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="bell-panel">
          <div className="bell-head">
            <div>
              <strong>{scope === 'archive' ? 'Архив уведомлений' : 'Уведомления'}</strong>
              <span>{scope === 'archive' ? `Записей: ${items.length}` : unread ? `Новых: ${unread}` : 'Все прочитаны'}</span>
            </div>
            {scope === 'active' && unread > 0 && (
              <button type="button" className="link-button" onClick={markAll}>Прочитать все</button>
            )}
            {scope === 'archive' && items.length > 0 && (
              <button type="button" className="link-button" onClick={clearArchive}>Очистить архив</button>
            )}
          </div>
          <div className="bell-tabs">
            <button type="button" className={scope === 'active' ? 'active' : ''} onClick={() => setScope('active')}>Активные</button>
            <button type="button" className={scope === 'archive' ? 'active' : ''} onClick={() => setScope('archive')}>Архив</button>
          </div>
          {error && <div className="alert alert-error">{error}</div>}
          {notice && <div className="alert alert-success">{notice}</div>}
          {loading && items.length === 0 && <div className="bell-loading">Загрузка…</div>}
          {!loading && items.length === 0 && (
            <div className="bell-empty">
              <Icon name="bell" size={22} />
              <strong>{scope === 'archive' ? 'Архив пуст' : 'Пока нет уведомлений'}</strong>
              <span>{scope === 'archive'
                ? 'Перемещённые уведомления можно вернуть или удалить.'
                : 'Здесь появятся изменения записей, предложения слотов и назначения.'}</span>
            </div>
          )}
          <div className="bell-list">
            {items.map((item) => (
              <div key={item.id} className={`bell-item ${item.read ? '' : 'unread'}`}>
                <button type="button" className="bell-item-main" onClick={() => openItem(item)}>
                  <span className="bell-item-icon">
                    <Icon name={KIND_ICONS[item.kind] || 'bell'} size={17} />
                  </span>
                  <span className="bell-item-body">
                    <strong>{item.title || 'Уведомление'}</strong>
                    <span>{item.message}</span>
                    <small>{relativeTime(item.createdAt)}</small>
                  </span>
                  {!item.read && scope === 'active' && <span className="bell-unread-dot" aria-label="Непрочитано" />}
                </button>
                <div className="bell-item-actions">
                  {scope === 'active' ? (
                    <>
                      {!item.read && (
                        <button type="button" onClick={() => markRead(item.id)}>Прочитано</button>
                      )}
                      <button type="button" disabled={busyId === item.id} onClick={() => act(item, 'archive')}>В архив</button>
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={busyId === item.id} onClick={() => act(item, 'restore')}>Вернуть</button>
                      <button type="button" disabled={busyId === item.id} onClick={() => act(item, 'delete')}>Удалить</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Layout({ user, nav, current, navigate, logout, children }) {
  const { changePassword } = useAuth();
  const title = nav.find((item) => item.key === current)?.label || 'Личный кабинет';
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('mis:sidebar-collapsed') === '1');
  const [now, setNow] = useState(() => new Date());
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', repeatPassword: '' });
  const [flash, setFlash] = useState(() => {
    const message = sessionStorage.getItem('mis:flash');
    if (message) sessionStorage.removeItem('mis:flash');
    return message || '';
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return undefined;
    const handler = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) setUserMenuOpen(false);
    };
    const escape = (event) => event.key === 'Escape' && setUserMenuOpen(false);
    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', escape);
    };
  }, [userMenuOpen]);

  async function submitPassword(event) {
    event.preventDefault();
    setPasswordError('');
    if (passwordForm.newPassword !== passwordForm.repeatPassword) {
      setPasswordError('Новый пароль и подтверждение не совпадают');
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordOpen(false);
      setPasswordForm({ currentPassword: '', newPassword: '', repeatPassword: '' });
      setFlash('Пароль изменён. Остальные сессии завершены.');
    } catch (err) {
      setPasswordError(err.message);
    } finally {
      setPasswordBusy(false);
    }
  }

  function toggleSidebar() {
    if (window.matchMedia('(max-width: 920px)').matches) {
      setMenuOpen((value) => !value);
      return;
    }
    setCollapsed((value) => {
      const next = !value;
      localStorage.setItem('mis:sidebar-collapsed', next ? '1' : '0');
      return next;
    });
  }

  const initials = (user.fullName || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <div className="app-shell">
      {menuOpen && <button type="button" className="sidebar-scrim" aria-label="Закрыть меню" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}>
        <button type="button" className="brand" onClick={() => navigate(nav[0].key)}>
          <span className="brand-mark"><Icon name="plus" size={20} strokeWidth={2.4} /></span>
          <span className="brand-copy">
            <strong>Поликлиника</strong>
            <small>медицинская информационная система</small>
          </span>
        </button>

        <div className="nav-caption">{roleLabel(user.role)}</div>
        <nav className="nav" aria-label="Основная навигация">
          {nav.map((item) => (
            <button
              key={item.key}
              type="button"
              className={current === item.key ? 'nav-item active' : 'nav-item'}
              title={item.label}
              onClick={() => {
                navigate(item.key);
                setMenuOpen(false);
              }}
            >
              <Icon name={item.icon || 'home'} size={18} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-note">
          <Icon name="shield" size={16} />
          <span>Доступ к медицинским данным ограничен ролью и фиксируется в журнале аудита.</span>
        </div>

        <div className="sidebar-user" ref={userMenuRef}>
          <button
            type="button"
            className="sidebar-user-button"
            onClick={() => setUserMenuOpen((value) => !value)}
            aria-expanded={userMenuOpen}
            aria-label="Меню пользователя"
            title={user.fullName}
          >
            <span className="avatar">{initials}</span>
            <span className="sidebar-user-text">
              <strong>{user.fullName}</strong>
              <span>{roleLabel(user.role)} · {user.login}</span>
            </span>
            <Icon name="chevron-right" size={14} className="sidebar-user-caret" />
          </button>
          {userMenuOpen && (
            <div className="user-menu" role="menu">
              <div className="user-menu-head">
                <span className="avatar">{initials}</span>
                <span className="user-menu-copy">
                  <strong>{user.fullName}</strong>
                  <small>{roleLabel(user.role)} · {user.login}</small>
                </span>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setUserMenuOpen(false);
                  setPasswordError('');
                  setPasswordOpen(true);
                }}
              >
                <Icon name="shield" size={16} />
                Сменить пароль
              </button>
              <button type="button" role="menuitem" className="danger" onClick={logout}>
                <Icon name="logout" size={16} />
                Выйти
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            type="button"
            className="menu-button"
            onClick={toggleSidebar}
            aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
            title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          >
            <Icon name={collapsed ? 'chevron-right' : 'menu'} size={19} />
          </button>
          <div className="topbar-title">
            <div className="breadcrumbs">МИС · {roleLabel(user.role)}</div>
            <h1>{title}</h1>
          </div>
          <div className="topbar-actions">
            <span className="topbar-date">
              {`${new Intl.DateTimeFormat('ru-RU', {
                weekday: 'short', day: '2-digit', month: 'long',
              }).format(now)}, ${new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(now)}`}
            </span>
            <NotificationBell navigate={navigate} />
          </div>
        </header>
        <main className="page">
          {flash && (
            <div className="alert alert-warn flash-alert">
              <Icon name="alert" size={17} />
              <span>{flash}</span>
              <button type="button" className="icon-button" onClick={() => setFlash('')} aria-label="Скрыть">
                <Icon name="close" size={15} />
              </button>
            </div>
          )}
          {children}
        </main>
      </div>

      {passwordOpen && (
        <Modal
          title="Смена пароля"
          onClose={() => setPasswordOpen(false)}
          footer={(
            <div className="form-actions">
              <button type="submit" form="password-form" className="button primary" disabled={passwordBusy}>
                {passwordBusy ? 'Сохраняем…' : 'Сменить пароль'}
              </button>
              <button type="button" className="button ghost" onClick={() => setPasswordOpen(false)}>
                Отмена
              </button>
            </div>
          )}
        >
          <form id="password-form" className="form-grid" onSubmit={submitPassword}>
            <p className="section-note">
              После смены пароля все остальные сессии этой учётной записи завершатся.
            </p>
            <Field label="Текущий пароль" required>
              <input
                type="password"
                value={passwordForm.currentPassword}
                onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                autoComplete="current-password"
                required
              />
            </Field>
            <Field label="Новый пароль" hint="не менее 8 символов" required>
              <input
                type="password"
                value={passwordForm.newPassword}
                onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <Field label="Повторите новый пароль" required>
              <input
                type="password"
                value={passwordForm.repeatPassword}
                onChange={(event) => setPasswordForm((current) => ({ ...current, repeatPassword: event.target.value }))}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </Field>
            <ErrorText>{passwordError}</ErrorText>
          </form>
        </Modal>
      )}
    </div>
  );
}

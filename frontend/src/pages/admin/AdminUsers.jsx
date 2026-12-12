import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api.js';
import { fmtDate, roleLabel } from '../../lib.js';
import {
  Badge, Card, EmptyState, ErrorText, Field, Modal, Notice, PageHeader, Pagination, Spinner, Table, Tabs, pageSlice,
} from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';
import { useConfirm } from '../../components/ConfirmDialog.jsx';

const EMPTY_USER = {
  login: '',
  password: '',
  role: 'registrar',
  fullName: '',
  birthDate: '',
  omsNumber: '',
  specialtyIds: [],
};

const ROLE_TABS = [
  { value: '', label: 'Все' },
  { value: 'patient', label: 'Пациенты' },
  { value: 'doctor', label: 'Врачи' },
  { value: 'registrar', label: 'Регистратура' },
  { value: 'admin', label: 'Администраторы' },
];

export default function AdminUsers() {
  const confirm = useConfirm();
  const [users, setUsers] = useState([]);
  const [specialties, setSpecialties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [createForm, setCreateForm] = useState(EMPTY_USER);
  const [createdAccount, setCreatedAccount] = useState(null);
  const [editForm, setEditForm] = useState({ login: '', password: '', fullName: '', blocked: false });
  const [modalError, setModalError] = useState('');
  const [specialtyForm, setSpecialtyForm] = useState({ name: '', selfBookingAllowed: false });
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [roleFilter, search, users.length]);
  const [specialtyEdit, setSpecialtyEdit] = useState(null);
  const [specialtyOpen, setSpecialtyOpen] = useState(false);
  const firstLoad = useRef(true);

  async function load({ quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const [userList, specialtyList] = await Promise.all([
        api('/admin/users'),
        api('/catalog/specialties'),
      ]);
      setUsers(userList);
      setSpecialties(specialtyList);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load({ quiet: !firstLoad.current });
    firstLoad.current = false;
  }, []);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter((user) => {
      if (roleFilter && user.role !== roleFilter) return false;
      if (!term) return true;
      return [user.login, user.fullName, user.specialtyNames]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [users, roleFilter, search]);

  const roleCounts = useMemo(() => users.reduce((acc, user) => {
    acc[user.role] = (acc[user.role] || 0) + 1;
    return acc;
  }, {}), [users]);

  function updateCreate(key, value) {
    setCreateForm((current) => ({ ...current, [key]: value }));
  }

  async function createUser(event) {
    event.preventDefault();
    setBusy(true);
    setModalError('');
    try {
      const body = {
        login: createForm.login,
        password: createForm.role === 'patient' ? null : createForm.password,
        role: createForm.role,
        fullName: createForm.fullName,
        birthDate: createForm.role === 'patient' ? createForm.birthDate : null,
        omsNumber: createForm.role === 'patient' ? createForm.omsNumber : null,
        specialtyIds: createForm.role === 'doctor' ? createForm.specialtyIds : null,
      };
      const result = await api('/admin/users', { method: 'POST', body });
      setCreateOpen(false);
      setCreateForm(EMPTY_USER);
      if (result.temporaryPassword) {
        setCreatedAccount({
          fullName: result.fullName,
          login: result.login,
          password: result.temporaryPassword,
        });
      }
      setNotice(`Пользователь ${result.login} создан`);
      await load({ quiet: true });
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(user) {
    setEditUser(user);
    setEditForm({
      login: user.login,
      password: '',
      fullName: user.fullName,
      blocked: Boolean(user.blocked),
    });
    setModalError('');
  }

  async function saveUser(event) {
    event.preventDefault();
    setBusy(true);
    setModalError('');
    try {
      const body = {
        login: editForm.login,
        fullName: editForm.fullName,
        blocked: editForm.blocked,
      };
      if (editForm.password) body.password = editForm.password;
      await api(`/admin/users/${editUser.userId}`, { method: 'PATCH', body });
      setEditUser(null);
      setNotice('Учётная запись обновлена');
      await load({ quiet: true });
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleBlock(user) {
    const blocked = !user.blocked;
    const confirmed = await confirm({
      title: blocked ? 'Блокировка пользователя' : 'Разблокировка пользователя',
      message: `${blocked ? 'Заблокировать' : 'Разблокировать'} пользователя ${user.login}?`,
      detail: blocked
        ? 'Пользователь потеряет доступ к системе до разблокировки.'
        : 'Пользователь снова сможет входить в систему.',
      confirmLabel: blocked ? 'Заблокировать' : 'Разблокировать',
      tone: blocked ? 'danger' : 'primary',
    });
    if (!confirmed) return;
    try {
      await api(`/admin/users/${user.userId}`, { method: 'PATCH', body: { blocked } });
      await load({ quiet: true });
    } catch (err) {
      setError(err.message);
    }
  }

  function openSpecialty(item = null) {
    setSpecialtyEdit(item);
    setSpecialtyForm(item
      ? { name: item.name, selfBookingAllowed: Boolean(item.selfBookingAllowed) }
      : { name: '', selfBookingAllowed: false });
    setModalError('');
    setSpecialtyOpen(true);
  }

  async function saveSpecialty(event) {
    event.preventDefault();
    setBusy(true);
    setModalError('');
    try {
      if (specialtyEdit) {
        await api(`/admin/specialties/${specialtyEdit.id}`, {
          method: 'PATCH',
          body: { name: specialtyForm.name, selfBookingAllowed: specialtyForm.selfBookingAllowed },
        });
      } else {
        await api('/admin/specialties', {
          method: 'POST',
          body: { name: specialtyForm.name, selfBookingAllowed: specialtyForm.selfBookingAllowed },
        });
      }
      setSpecialtyOpen(false);
      setSpecialtyEdit(null);
      setNotice('Специальность сохранена');
      await load({ quiet: true });
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Администрирование"
        title="Пользователи и специальности"
        description="Учётные записи, роли, блокировка и справочник специальностей. Изменения фиксируются в журнале аудита."
        actions={(
          <>
            <button type="button" className="button ghost" onClick={() => load({ quiet: true })} disabled={refreshing}>
              <Icon name="refresh" size={16} />
              {refreshing ? 'Обновляем…' : 'Обновить'}
            </button>
            <button type="button" className="button primary" onClick={() => { setCreateOpen(true); setModalError(''); }}>
              <Icon name="plus" size={16} />
              Создать пользователя
            </button>
          </>
        )}
      />

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <Card
        title="Учётные записи"
        subtitle="Фильтр по роли и поиск по логину, ФИО или специальности"
        actions={<span className="section-note">Всего: {users.length}</span>}
      >
        <div className="filter-bar">
          <div className="search-field">
            <Icon name="search" size={16} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск пользователя" />
          </div>
          <Tabs
            value={roleFilter}
            onChange={setRoleFilter}
            items={ROLE_TABS.map((tab) => ({
              ...tab,
              label: tab.value ? `${tab.label} · ${roleCounts[tab.value] || 0}` : tab.label,
            }))}
          />
        </div>
        {loading ? <Spinner /> : filteredUsers.length === 0 ? (
          <EmptyState title="Пользователи не найдены" icon="users">Измените фильтр или поисковый запрос.</EmptyState>
        ) : (
          <>
          <Table head={['Логин', 'ФИО', 'Роль', 'Специальности', 'Статус', 'Создан', '']}>
            {pageSlice(filteredUsers, page, pageSize).map((user) => (
              <tr key={user.userId}>
                <td><strong>{user.login}</strong><small className="cell-sub">ID {user.userId}</small></td>
                <td>{user.fullName}</td>
                <td>{roleLabel(user.role)}</td>
                <td>{user.specialtyNames || '—'}</td>
                <td><Badge value={user.blocked ? 'cancelled' : 'planned'}>{user.blocked ? 'Заблокирован' : 'Активен'}</Badge></td>
                <td>{user.createdAt ? fmtDate(user.createdAt) : '—'}</td>
                <td>
                  <div className="row-actions">
                    <button type="button" className="link-button" onClick={() => openEdit(user)}>Изменить</button>
                    <button type="button" className={user.blocked ? 'link-button' : 'link-button danger'} onClick={() => toggleBlock(user)}>
                      {user.blocked ? 'Разблокировать' : 'Блокировать'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
          <Pagination total={filteredUsers.length} page={page} pageSize={pageSize} onChange={setPage} />
          </>
        )}
      </Card>

      <Card
        title="Справочник специальностей"
        subtitle="Для каждой специальности настраивается возможность самостоятельной записи без направления"
        actions={<button type="button" className="button small secondary" onClick={() => openSpecialty()}>
          <Icon name="plus" size={15} />
          Добавить
        </button>}
      >
        <Table head={['Название', 'Самостоятельная запись', '']} compact>
          {specialties.map((item) => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td>{item.selfBookingAllowed
                ? <Badge value="accepted">Разрешена</Badge>
                : <Badge value="cancelled">Только по направлению</Badge>}
              </td>
              <td>
                <button type="button" className="link-button" onClick={() => openSpecialty(item)}>Изменить</button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>

      {createOpen && (
        <Modal title="Создание пользователя" onClose={() => setCreateOpen(false)} wide footer={
          <div className="form-actions">
            <button type="submit" form="create-user" className="button primary" disabled={busy}>
              {busy ? 'Создаём…' : 'Создать'}
            </button>
            <button type="button" className="button ghost" onClick={() => setCreateOpen(false)}>Отмена</button>
          </div>
        }>
          <form id="create-user" className="form-grid" onSubmit={createUser}>
            <div className="form-row two">
              <Field label="Логин" required>
                <input value={createForm.login} onChange={(event) => updateCreate('login', event.target.value)} minLength={3} required />
              </Field>
              {createForm.role === 'patient' ? (
                <Field label="Пароль" hint="система выдаст временный пароль">
                  <input value="Будет сгенерирован автоматически" disabled />
                </Field>
              ) : (
                <Field label="Пароль" required>
                  <input type="password" value={createForm.password} onChange={(event) => updateCreate('password', event.target.value)} minLength={8} required />
                </Field>
              )}
            </div>
            <div className="form-row two">
              <Field label="Роль" required>
                <select value={createForm.role} onChange={(event) => updateCreate('role', event.target.value)}>
                  <option value="patient">Пациент</option>
                  <option value="doctor">Врач</option>
                  <option value="registrar">Регистратура</option>
                  <option value="admin">Администратор</option>
                </select>
              </Field>
              <Field label="ФИО" required>
                <input value={createForm.fullName} onChange={(event) => updateCreate('fullName', event.target.value)} required />
              </Field>
            </div>

            {createForm.role === 'patient' && (
              <div className="form-row two">
                <Field label="Дата рождения" required>
                  <input
                    type="date"
                    value={createForm.birthDate}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(event) => updateCreate('birthDate', event.target.value)}
                    required
                  />
                </Field>
                <Field label="Полис ОМС" required>
                  <input
                    value={createForm.omsNumber}
                    onChange={(event) => updateCreate('omsNumber', event.target.value.replace(/\D/g, '').slice(0, 16))}
                    pattern="\d{16}"
                    required
                  />
                </Field>
              </div>
            )}

            {createForm.role === 'doctor' && (
              <Field label="Специальности" hint="удерживайте Ctrl для выбора нескольких" required>
                <select
                  multiple
                  value={createForm.specialtyIds.map(String)}
                  onChange={(event) => updateCreate('specialtyIds', Array.from(event.target.selectedOptions, (option) => Number(option.value)))}
                  required
                >
                  {specialties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </Field>
            )}

            <ErrorText>{modalError}</ErrorText>
          </form>
        </Modal>
      )}

      {createdAccount && (
        <Modal
          title="Доступ пациента"
          onClose={() => setCreatedAccount(null)}
          footer={(
            <div className="form-actions">
              <button type="button" className="button primary" onClick={() => setCreatedAccount(null)}>
                Понятно
              </button>
            </div>
          )}
        >
          <p>
            Пациент <strong>{createdAccount.fullName}</strong> создан. Передайте ему
            логин и временный пароль лично или через защищённый канал.
          </p>
          <div className="temporary-password">
            <div><span>Логин</span><strong>{createdAccount.login}</strong></div>
            <div><span>Временный пароль</span><strong>{createdAccount.password}</strong></div>
          </div>
          <Notice tone="warn">
            При первом входе система потребует сменить пароль. До смены пароля
            доступ к медицинским данным закрыт.
          </Notice>
        </Modal>
      )}

      {editUser && (
        <Modal title={`Учётная запись · ${editUser.login}`} onClose={() => setEditUser(null)} footer={
          <div className="form-actions">
            <button type="submit" form="edit-user" className="button primary" disabled={busy}>Сохранить</button>
            <button type="button" className="button ghost" onClick={() => setEditUser(null)}>Отмена</button>
          </div>
        }>
          <form id="edit-user" className="form-grid" onSubmit={saveUser}>
            <Field label="Логин" required>
              <input value={editForm.login} onChange={(event) => setEditForm((current) => ({ ...current, login: event.target.value }))} minLength={3} required />
            </Field>
            <Field label="ФИО" required>
              <input value={editForm.fullName} onChange={(event) => setEditForm((current) => ({ ...current, fullName: event.target.value }))} required />
            </Field>
            <Field label="Новый пароль" hint="оставьте пустым, чтобы не менять">
              <input
                type="password"
                value={editForm.password}
                onChange={(event) => setEditForm((current) => ({ ...current, password: event.target.value }))}
                minLength={8}
              />
            </Field>
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={editForm.blocked}
                onChange={(event) => setEditForm((current) => ({ ...current, blocked: event.target.checked }))}
              />
              Заблокировать учётную запись
            </label>
            <ErrorText>{modalError}</ErrorText>
          </form>
        </Modal>
      )}

      {specialtyOpen && (
        <Modal
          title={specialtyEdit ? `Специальность · ${specialtyEdit.name}` : 'Новая специальность'}
          onClose={() => setSpecialtyOpen(false)}
          footer={(
            <div className="form-actions">
              <button type="submit" form="specialty-form" className="button primary" disabled={busy}>Сохранить</button>
              <button type="button" className="button ghost" onClick={() => setSpecialtyOpen(false)}>Отмена</button>
            </div>
          )}
        >
          <form id="specialty-form" className="form-grid" onSubmit={saveSpecialty}>
            <Field label="Название" required>
              <input
                value={specialtyForm.name}
                onChange={(event) => setSpecialtyForm((current) => ({ ...current, name: event.target.value }))}
                required
              />
            </Field>
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={specialtyForm.selfBookingAllowed}
                onChange={(event) => setSpecialtyForm((current) => ({ ...current, selfBookingAllowed: event.target.checked }))}
              />
              Разрешить самостоятельную запись без направления
            </label>
            <ErrorText>{modalError}</ErrorText>
          </form>
        </Modal>
      )}
    </div>
  );
}

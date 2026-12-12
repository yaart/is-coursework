import { useEffect, useRef, useState } from 'react';
import { api, query } from '../../api.js';
import { fmtDate, maskOms } from '../../lib.js';
import {
  Badge, Card, EmptyState, ErrorText, Field, Modal, Notice, PageHeader, Pagination, Spinner, Table, pageSlice,
} from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

const EMPTY_CREATE = {
  login: '',
  fullName: '',
  birthDate: '',
  omsNumber: '',
};

export default function RegistrarPatients({ navigate }) {
  const [search, setSearch] = useState('');
  const [patients, setPatients] = useState([]);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [patients.length]);
  const [selected, setSelected] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE);
  const [createdAccount, setCreatedAccount] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', birthDate: '', omsNumber: '' });
  const [duplicates, setDuplicates] = useState([]);
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modalError, setModalError] = useState('');
  const firstLoad = useRef(true);

  async function load(value = search, { quiet = false } = {}) {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      setPatients(await api(`/patients${query({ search: value })}`));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load('', { quiet: !firstLoad.current });
    firstLoad.current = false;
  }, []);

  async function checkDuplicates() {
    if (!createForm.fullName || !createForm.birthDate) {
      setDuplicates([]);
      return;
    }
    try {
      const result = await api(`/patients/duplicates${query({
        fullName: createForm.fullName,
        birthDate: createForm.birthDate,
        omsNumber: createForm.omsNumber || undefined,
      })}`);
      setDuplicates(result);
      setDuplicateConfirmed(false);
    } catch {
      setDuplicates([]);
    }
  }

  async function createPatient(event) {
    event.preventDefault();
    if (duplicates.length > 0 && !duplicateConfirmed) {
      setModalError('Подтвердите, что найденные пациенты — другие люди, или проверьте данные.');
      return;
    }
    setBusy(true);
    setModalError('');
    try {
      const result = await api('/patients', {
        method: 'POST',
        body: {
          ...createForm,
          omsNumber: createForm.omsNumber.trim(),
        },
      });
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE);
      setDuplicates([]);
      setDuplicateConfirmed(false);
      setCreatedAccount({
        fullName: result.user.fullName,
        login: result.user.login,
        password: result.temporaryPassword,
        warning: result.warning,
      });
      setNotice(`Пациент ${result.user.fullName} создан. Передайте ему данные доступа.`);
      await load(search, { quiet: true });
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(patient) {
    setSelected(patient);
    setEditForm({
      fullName: patient.fullName,
      birthDate: patient.birthDate,
      omsNumber: patient.omsNumber,
    });
    setEditOpen(true);
    setModalError('');
  }

  async function savePatient(event) {
    event.preventDefault();
    setBusy(true);
    setModalError('');
    try {
      await api(`/patients/${selected.patientId}`, { method: 'PATCH', body: editForm });
      setEditOpen(false);
      setNotice('Демографические данные обновлены');
      await load(search, { quiet: true });
    } catch (err) {
      setModalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function updateCreate(key, value) {
    setCreateForm((current) => ({ ...current, [key]: value }));
    if (['fullName', 'birthDate', 'omsNumber'].includes(key)) {
      setDuplicates([]);
      setDuplicateConfirmed(false);
    }
  }

  return (
    <div className="page-grid">
      <PageHeader
        eyebrow="Регистратура"
        title="Пациенты"
        description="Регистратура ведёт регистрацию и демографические данные: ФИО, дату рождения и полис ОМС. Медицинские эпизоды и записи врача недоступны."
        actions={(
          <>
            <button type="button" className="button ghost" onClick={() => load(search, { quiet: true })}>
              <Icon name="refresh" size={16} />
              Обновить
            </button>
            <button type="button" className="button primary" onClick={() => {
              setCreateOpen(true);
              setModalError('');
              setDuplicates([]);
              setDuplicateConfirmed(false);
            }}>
              <Icon name="plus" size={16} />
              Новый пациент
            </button>
          </>
        )}
      />

      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <Card title="Картотека пациентов" subtitle="Поиск по ФИО, логину или полису ОМС">
        <div className="search-row">
          <div className="search-field">
            <Icon name="search" size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && load()}
              placeholder="ФИО, логин или полис ОМС"
            />
          </div>
          <button type="button" className="button secondary" onClick={() => load()}>Найти</button>
        </div>
        {loading ? <Spinner /> : (
          <>
            {refreshing && <p className="section-note">Обновляем данные…</p>}
            {patients.length === 0 && <EmptyState title="Пациенты не найдены" icon="users">Измените запрос или зарегистрируйте нового пациента.</EmptyState>}
            {patients.length > 0 && (
              <>
              <Table head={['ФИО', 'Дата рождения', 'Полис ОМС', 'Логин', 'Статус', '']}>
                {pageSlice(patients, page, pageSize).map((patient) => (
                  <tr key={patient.patientId}>
                    <td><strong>{patient.fullName}</strong><small className="cell-sub">ID {patient.patientId}</small></td>
                    <td>{fmtDate(patient.birthDate)}</td>
                    <td>{patient.omsNumber}</td>
                    <td>{patient.login}</td>
                    <td><Badge value={patient.blocked ? 'cancelled' : 'planned'}>{patient.blocked ? 'Заблокирован' : 'Активен'}</Badge></td>
                    <td>
                      <div className="row-actions">
                        <button type="button" className="link-button" onClick={() => openEdit(patient)}>Уточнить данные</button>
                        <button type="button" className="link-button" onClick={() => navigate('dashboard')}>Записать</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </Table>
              <Pagination total={patients.length} page={page} pageSize={pageSize} onChange={setPage} />
              </>
            )}
          </>
        )}
      </Card>

      {createOpen && (
        <Modal title="Регистрация пациента" onClose={() => setCreateOpen(false)} wide footer={
          <div className="form-actions">
            <button
              type="submit"
              form="create-patient"
              className="button primary"
              disabled={busy || (duplicates.length > 0 && !duplicateConfirmed)}
            >
              {busy ? 'Создаём…' : 'Создать пациента'}
            </button>
            <button type="button" className="button ghost" onClick={() => setCreateOpen(false)}>Отмена</button>
          </div>
        }>
          <form id="create-patient" className="form-grid" onSubmit={createPatient}>
            <div className="form-row two">
              <Field label="ФИО" required hint="Фамилия, имя и отчество полностью">
                <input
                  value={createForm.fullName}
                  onChange={(event) => updateCreate('fullName', event.target.value)}
                  onBlur={checkDuplicates}
                  required
                />
              </Field>
              <Field label="Дата рождения" required>
                <input
                  type="date"
                  value={createForm.birthDate}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(event) => updateCreate('birthDate', event.target.value)}
                  onBlur={checkDuplicates}
                  required
                />
              </Field>
            </div>
            <Field label="Полис ОМС" hint="16 цифр; полис уникален в системе" required>
              <input
                value={createForm.omsNumber}
                onChange={(event) => updateCreate('omsNumber', event.target.value.replace(/\D/g, '').slice(0, 16))}
                onBlur={checkDuplicates}
                pattern="\d{16}"
                required
              />
            </Field>
            <Field label="Логин" hint="от 3 символов; пароль сгенерирует система" required>
              <input value={createForm.login} onChange={(event) => updateCreate('login', event.target.value)} minLength={3} required />
            </Field>
            <div className="form-actions left">
              <button type="button" className="button ghost" onClick={checkDuplicates}>
                <Icon name="search" size={15} />
                Проверить совпадения
              </button>
            </div>
            {duplicates.length > 0 && (
              <div className="alert alert-warn">
                <Icon name="alert" size={16} />
                <div>
                  <strong>Найдены возможные дубликаты</strong>
                  <div className="duplicate-list">
                    {duplicates.map((item) => (
                      <div key={item.patientId}>
                        {item.fullName} · {fmtDate(item.birthDate)} · полис {maskOms(item.omsNumber)} · логин {item.login}
                        <span className="chip">{item.matchReason}</span>
                      </div>
                    ))}
                  </div>
                  <label className="checkbox-line" style={{ marginTop: 8 }}>
                    <input
                      type="checkbox"
                      checked={duplicateConfirmed}
                      onChange={(event) => setDuplicateConfirmed(event.target.checked)}
                    />
                    Это разные пациенты, можно продолжить регистрацию
                  </label>
                </div>
              </div>
            )}
            <p className="section-note">
              Регистратура изменяет только демографические данные. Диагнозы, назначения и медицинские записи доступны врачу и пациенту.
            </p>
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
            доступ к медицинским данным закрыт. Пароль не сохраняется в журнале
            аудита и больше не будет показан.
          </Notice>
          {createdAccount.warning && <Notice tone="warn">{createdAccount.warning}</Notice>}
        </Modal>
      )}

      {editOpen && selected && (
        <Modal title="Демографические данные" onClose={() => setEditOpen(false)} footer={
          <div className="form-actions">
            <button type="submit" form="edit-patient" className="button primary" disabled={busy}>Сохранить</button>
            <button type="button" className="button ghost" onClick={() => setEditOpen(false)}>Отмена</button>
          </div>
        }>
          <form id="edit-patient" className="form-grid" onSubmit={savePatient}>
            <p className="section-note">
              {selected.fullName} · логин {selected.login}. Изменения фиксируются в журнале аудита.
            </p>
            <Field label="ФИО" required>
              <input value={editForm.fullName} onChange={(event) => setEditForm((current) => ({ ...current, fullName: event.target.value }))} required />
            </Field>
            <Field label="Дата рождения" required>
              <input
                type="date"
                value={editForm.birthDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => setEditForm((current) => ({ ...current, birthDate: event.target.value }))}
                required
              />
            </Field>
            <Field label="Полис ОМС" hint="изменение полиса фиксируется в аудите" required>
              <input
                value={editForm.omsNumber}
                onChange={(event) => setEditForm((current) => ({ ...current, omsNumber: event.target.value.replace(/\D/g, '').slice(0, 16) }))}
                pattern="\d{16}"
                required
              />
            </Field>
            <ErrorText>{modalError}</ErrorText>
          </form>
        </Modal>
      )}
    </div>
  );
}

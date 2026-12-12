import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { fmtDateTime } from '../../lib.js';
import {
  Card, EmptyState, ErrorText, Field, Notice, Pagination, Spinner, Table, pageSlice,
} from '../../components/ui.jsx';
import QuestionnaireModal from '../../components/QuestionnaireModal.jsx';

const TYPES = [
  ['text', 'Текст'],
  ['number', 'Число'],
  ['boolean', 'Да / нет'],
  ['single_choice', 'Один вариант'],
  ['multiple_choice', 'Несколько вариантов'],
];

const TYPE_LABEL = Object.fromEntries(TYPES);

function blankQuestion(key) {
  return {
    key,
    text: '',
    type: 'text',
    options: '',
    required: false,
    helpText: '',
    dependsOnKey: '',
    dependsOnValue: '',
  };
}

export default function DoctorQuestionnaires() {
  const { user } = useAuth();
  const [active, setActive] = useState({ questionnaire: null, questions: [] });
  const [submissions, setSubmissions] = useState([]);
  const [form, setForm] = useState({ title: '', description: '', questions: [blankQuestion('q1')] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [viewAppointment, setViewAppointment] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  useEffect(() => {
    setPage(1);
  }, [submissions.length]);

  async function load() {
    setLoading(true);
    try {
      const [current, subs] = await Promise.all([
        api(`/questionnaires/doctor/${user.doctorId}`),
        api(`/questionnaires/doctor/${user.doctorId}/submissions`),
      ]);
      setActive(current);
      setSubmissions(subs);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [user.doctorId]);

  const keys = useMemo(() => form.questions.map((question) => question.key).filter(Boolean), [form.questions]);

  function updateQuestion(index, patch) {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((question, i) => (i === index ? { ...question, ...patch } : question)),
    }));
  }

  function addQuestion() {
    setForm((current) => {
      let n = current.questions.length + 1;
      while (current.questions.some((question) => question.key === `q${n}`)) n += 1;
      return { ...current, questions: [...current.questions, blankQuestion(`q${n}`)] };
    });
  }

  function removeQuestion(index) {
    setForm((current) => {
      const removed = current.questions[index]?.key;
      const questions = current.questions
        .filter((_, i) => i !== index)
        .map((question) => (question.dependsOnKey === removed
          ? { ...question, dependsOnKey: '', dependsOnValue: '' }
          : question));
      return { ...current, questions };
    });
  }

  function moveQuestion(index, delta) {
    setForm((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.questions.length) return current;
      const questions = [...current.questions];
      [questions[index], questions[target]] = [questions[target], questions[index]];
      return { ...current, questions };
    });
  }

  function copyActive() {
    if (!active.questionnaire) return;
    const idToKey = new Map(active.questions.map((question, index) => [question.id, `q${index + 1}`]));
    setForm({
      title: active.questionnaire.title,
      description: active.questionnaire.description || '',
      questions: active.questions.map((question, index) => ({
        key: `q${index + 1}`,
        text: question.text,
        type: question.type || 'text',
        options: (question.options || []).join(', '),
        required: Boolean(question.required),
        helpText: question.helpText || '',
        dependsOnKey: question.dependsOnQuestionId ? (idToKey.get(question.dependsOnQuestionId) || '') : '',
        dependsOnValue: question.dependsOnValue || '',
      })),
    });
    setNotice('Текущая версия перенесена в конструктор. Изменения опубликуются как новая версия.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const questions = form.questions
        .filter((question) => question.text.trim())
        .map((question) => {
          const isChoice = ['single_choice', 'multiple_choice'].includes(question.type);
          return {
            key: question.key,
            text: question.text.trim(),
            type: question.type,
            options: isChoice
              ? question.options.split(',').map((option) => option.trim()).filter(Boolean)
              : null,
            required: Boolean(question.required),
            helpText: question.helpText?.trim() || null,
            dependsOnKey: question.dependsOnKey || null,
            dependsOnValue: question.dependsOnKey ? question.dependsOnValue : null,
          };
        });
      if (questions.length === 0) {
        setError('Добавьте хотя бы один вопрос');
        return;
      }
      const result = await api(`/questionnaires/doctor/${user.doctorId}`, {
        method: 'POST',
        body: {
          title: form.title.trim(),
          description: form.description.trim() || null,
          questions,
        },
      });
      setActive(result);
      setForm({ title: '', description: '', questions: [blankQuestion('q1')] });
      setNotice(`Опубликована версия ${result.questionnaire.version} опросника. Предыдущая версия сохранена в истории.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const activeQuestions = active.questions || [];
  const activeById = new Map(activeQuestions.map((question) => [question.id, question]));

  if (loading) return <Spinner />;

  return (
    <div className="page-grid">
      <ErrorText>{error}</ErrorText>
      <Notice tone="success">{notice}</Notice>

      <div className="page-grid two-columns">
        <Card
          title="Активный опросник"
          subtitle={active.questionnaire
            ? `${active.questionnaire.title} · версия ${active.questionnaire.version}`
            : 'Опросник ещё не создан'}
          actions={active.questionnaire && (
            <button type="button" className="button small ghost" onClick={copyActive}>Создать новую версию</button>
          )}
        >
          {!active.questionnaire && (
            <EmptyState title="Нет активного опросника">
              Пациенты не видят предварительных вопросов. Создайте первый опросник справа.
            </EmptyState>
          )}
          {active.questionnaire && (
            <div className="questionnaire-preview">
              <p className="muted">{active.questionnaire.description || 'Без описания'}</p>
              <small>Опубликован {fmtDateTime(active.questionnaire.publishedAt)}</small>
              <ol className="preview-questions">
                {activeQuestions.map((question) => {
                  const parent = question.dependsOnQuestionId ? activeById.get(question.dependsOnQuestionId) : null;
                  return (
                    <li key={question.id}>
                      <div>
                        <strong>{question.text}</strong>
                        {question.required && <span className="required"> *</span>}
                        <div className="question-meta">
                          <span className="chip">{TYPE_LABEL[question.type] || question.type}</span>
                          {(question.options || []).length > 0 && (
                            <span className="muted small">{question.options.join(' · ')}</span>
                          )}
                        </div>
                        {parent && (
                          <small className="dependency">
                            показывать, если «{parent.text}» = «{question.dependsOnValue}»
                          </small>
                        )}
                        {question.helpText && <small className="muted">{question.helpText}</small>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </Card>

        <Card title="Конструктор новой версии" subtitle="Сохранение публикует новую версию и отключает предыдущую">
          <form className="form-grid" onSubmit={submit}>
            <Field label="Название" required>
              <input
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                placeholder="Например, Опросник перед приёмом терапевта"
                required
              />
            </Field>
            <Field label="Описание">
              <textarea
                rows={2}
                value={form.description}
                onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                placeholder="Кратко объясните пациенту, зачем нужны вопросы"
              />
            </Field>

            <div className="question-builder">
              {form.questions.map((question, index) => {
                const parent = form.questions.find((item) => item.key === question.dependsOnKey);
                const parentOptions = parent?.type === 'boolean'
                  ? [['true', 'Да'], ['false', 'Нет']]
                  : parent && ['single_choice', 'multiple_choice'].includes(parent.type)
                    ? parent.options.split(',').map((option) => option.trim()).filter(Boolean).map((option) => [option, option])
                    : [];
                return (
                  <div className="builder-question" key={question.key || index}>
                    <div className="builder-head">
                      <strong>Вопрос {index + 1}</strong>
                      <div className="row-actions">
                        <button type="button" className="link-button" onClick={() => moveQuestion(index, -1)} disabled={index === 0}>↑</button>
                        <button type="button" className="link-button" onClick={() => moveQuestion(index, 1)} disabled={index === form.questions.length - 1}>↓</button>
                        <button type="button" className="link-button danger" onClick={() => removeQuestion(index)} disabled={form.questions.length === 1}>
                          Удалить
                        </button>
                      </div>
                    </div>
                    <div className="form-row two">
                      <Field label="Текст вопроса" required>
                        <input value={question.text} onChange={(event) => updateQuestion(index, { text: event.target.value })} required />
                      </Field>
                      <Field label="Тип ответа" required>
                        <select value={question.type} onChange={(event) => updateQuestion(index, { type: event.target.value })}>
                          {TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </Field>
                    </div>
                    {['single_choice', 'multiple_choice'].includes(question.type) && (
                      <Field label="Варианты ответа" hint="через запятую, минимум два" required>
                        <input
                          value={question.options}
                          onChange={(event) => updateQuestion(index, { options: event.target.value })}
                          placeholder="Да, Нет, Затрудняюсь ответить"
                        />
                      </Field>
                    )}
                    <Field label="Пояснение пациенту">
                      <input value={question.helpText} onChange={(event) => updateQuestion(index, { helpText: event.target.value })} />
                    </Field>
                    <div className="form-row three">
                      <Field label="Код вопроса" hint="для ветвления">
                        <input value={question.key} onChange={(event) => updateQuestion(index, { key: event.target.value.trim() })} />
                      </Field>
                      <Field label="Показывать если">
                        <select
                          value={question.dependsOnKey}
                          onChange={(event) => updateQuestion(index, { dependsOnKey: event.target.value, dependsOnValue: '' })}
                        >
                          <option value="">Всегда</option>
                          {keys.slice(0, index).map((key) => {
                            const parentQuestion = form.questions.find((item) => item.key === key);
                            return <option key={key} value={key}>{key} · {parentQuestion?.text || 'вопрос'}</option>;
                          })}
                        </select>
                      </Field>
                      <Field label="Ответ родителя">
                        {parentOptions.length > 0 ? (
                          <select
                            value={question.dependsOnValue}
                            onChange={(event) => updateQuestion(index, { dependsOnValue: event.target.value })}
                            disabled={!question.dependsOnKey}
                          >
                            <option value="">Выберите…</option>
                            {parentOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        ) : (
                          <input
                            value={question.dependsOnValue}
                            onChange={(event) => updateQuestion(index, { dependsOnValue: event.target.value })}
                            disabled={!question.dependsOnKey}
                            placeholder="Значение ответа"
                          />
                        )}
                      </Field>
                    </div>
                    <label className="checkbox-line">
                      <input
                        type="checkbox"
                        checked={question.required}
                        onChange={(event) => updateQuestion(index, { required: event.target.checked })}
                      />
                      Обязательный вопрос
                    </label>
                  </div>
                );
              })}
            </div>

            <div className="form-actions">
              <button type="button" className="button secondary" onClick={addQuestion}>+ Добавить вопрос</button>
              <button type="submit" className="button primary" disabled={busy || !form.title.trim()}>
                {busy ? 'Публикуем…' : 'Опубликовать версию'}
              </button>
            </div>
          </form>
        </Card>
      </div>

      <Card title="Ответы пациентов" subtitle="Предварительные ответы к будущим и прошедшим приёмам">
        {submissions.length === 0 && <EmptyState title="Ответов пока нет" />}
        {submissions.length > 0 && (
          <>
          <Table head={['Пациент', 'Приём', 'Опросник', 'Версия', 'Заполнен', '']}>
            {pageSlice(submissions, page, pageSize).map((submission) => (
              <tr key={submission.submissionId}>
                <td>{submission.patientName}</td>
                <td>{fmtDateTime(submission.startsAt)}</td>
                <td>{submission.questionnaireTitle}</td>
                <td>{submission.version}</td>
                <td>{fmtDateTime(submission.submittedAt)}</td>
                <td>
                  <button type="button" className="link-button" onClick={() => setViewAppointment(submission.appointmentId)}>
                    Посмотреть ответы
                  </button>
                </td>
              </tr>
            ))}
          </Table>
          <Pagination total={submissions.length} page={page} pageSize={pageSize} onChange={setPage} />
          </>
        )}
      </Card>

      {viewAppointment && (
        <QuestionnaireModal
          appointmentId={viewAppointment}
          readOnly
          onClose={() => setViewAppointment(null)}
        />
      )}
    </div>
  );
}

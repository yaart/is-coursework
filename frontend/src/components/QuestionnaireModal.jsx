import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { fmtDateTime } from '../lib.js';
import { EmptyState, ErrorText, Modal, Spinner } from './ui.jsx';

function readAnswer(question, raw) {
  if (raw === undefined || raw === null) return question.type === 'multiple_choice' ? [] : '';
  if (question.type === 'multiple_choice') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return raw;
}

export default function QuestionnaireModal({ appointmentId, onClose, readOnly = false }) {
  const [data, setData] = useState(null);
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await api(`/questionnaires/appointment/${appointmentId}`);
      setData(result);
      const initial = {};
      (result.answers || []).forEach((answer) => {
        initial[answer.questionId] = answer.answerText;
      });
      setAnswers(initial);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [appointmentId]);

  const questions = data?.questions || [];
  const submitted = Boolean(data?.submission);
  const canSubmit = !readOnly && data?.canSubmit && !submitted;

  const visibility = useMemo(() => {
    const result = {};
    const byId = new Map(questions.map((q) => [q.id, q]));
    questions.forEach((question) => {
      if (!question.dependsOnQuestionId) {
        result[question.id] = true;
        return;
      }
      const parent = byId.get(question.dependsOnQuestionId);
      if (!parent || !result[parent.id]) {
        result[question.id] = false;
        return;
      }
      const parentValue = answers[parent.id];
      let match = false;
      if (parent.type === 'multiple_choice') {
        const list = Array.isArray(parentValue) ? parentValue : [];
        match = list.includes(question.dependsOnValue);
      } else {
        match = String(parentValue ?? '') === String(question.dependsOnValue ?? '');
      }
      result[question.id] = match;
    });
    return result;
  }, [questions, answers]);

  function setValue(questionId, value) {
    setAnswers((current) => ({ ...current, [questionId]: value }));
  }

  async function submit() {
    setError('');
    const payload = [];
    for (const question of questions) {
      if (!visibility[question.id]) continue;
      const value = answers[question.id];
      const empty = question.type === 'multiple_choice' ? !value || value.length === 0 : value === undefined || value === '';
      if (empty) {
        if (question.required) {
          setError(`Ответьте на обязательный вопрос: ${question.text}`);
          return;
        }
        continue;
      }
      payload.push({
        questionId: question.id,
        answerText: question.type === 'multiple_choice' ? JSON.stringify(value) : String(value),
      });
    }
    if (payload.length === 0) {
      setError('Заполните хотя бы один ответ');
      return;
    }
    setBusy(true);
    try {
      await api(`/questionnaires/appointment/${appointmentId}/submit`, {
        method: 'POST',
        body: { answers: payload },
      });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const savedAnswers = data?.answers || [];
  const answersByQuestion = new Map(savedAnswers.map((a) => [a.questionId, a.answerText]));

  return (
    <Modal title={`Опросник к приёму №${appointmentId}`} onClose={onClose} wide footer={
      canSubmit ? (
        <div className="form-actions">
          <button type="button" className="button primary" onClick={submit} disabled={busy}>
            {busy ? 'Отправляем…' : 'Отправить ответы'}
          </button>
          <button type="button" className="button ghost" onClick={onClose}>Позже</button>
        </div>
      ) : (
        <button type="button" className="button ghost" onClick={onClose}>Закрыть</button>
      )
    }>
      {loading && <Spinner />}
      {error && <ErrorText>{error}</ErrorText>}
      {!loading && !data?.questionnaire && (
        <EmptyState title="Опросник ещё не опубликован">
          Врач не создал активную версию опросника. Приходите на приём — вопросы задаст врач.
        </EmptyState>
      )}
      {data?.questionnaire && (
        <>
          <div className="questionnaire-head">
            <div>
              <h4>{data.questionnaire.title}</h4>
              <p className="muted">{data.questionnaire.description || 'Предварительный опрос перед приёмом'}</p>
              <small>Версия {data.questionnaire.version} · опубликован {fmtDateTime(data.questionnaire.publishedAt)}</small>
            </div>
            <div className="appointment-mini">
              <strong>{data.appointment?.doctorName}</strong>
              <span>{fmtDateTime(data.appointment?.startsAt)}</span>
            </div>
          </div>

          {submitted && (
            <div className="alert alert-success">
              Опросник заполнен {fmtDateTime(data.submission.submittedAt)}. Изменить ответы нельзя — при необходимости сообщите врачу на приёме.
            </div>
          )}

          <div className="question-list">
            {questions.map((question) => {
              if (!visibility[question.id]) return null;
              const current = canSubmit ? answers[question.id] : readAnswer(question, answersByQuestion.get(question.id));
              return (
                <div className="question" key={question.id}>
                  <div className="question-title">
                    <span>{question.text}</span>
                    {question.required && <b className="required">*</b>}
                  </div>
                  {question.helpText && <p className="muted small">{question.helpText}</p>}

                  {(!canSubmit && submitted) ? (
                    <div className="answer-readonly">
                      {question.type === 'multiple_choice'
                        ? (() => {
                            try {
                              return JSON.parse(current || '[]').join(', ') || '—';
                            } catch {
                              return current || '—';
                            }
                          })()
                        : question.type === 'boolean'
                          ? (current === 'true' ? 'Да' : current === 'false' ? 'Нет' : '—')
                          : (current || '—')}
                    </div>
                  ) : question.type === 'text' ? (
                    <textarea
                      rows={2}
                      value={current || ''}
                      onChange={(event) => setValue(question.id, event.target.value)}
                      disabled={!canSubmit}
                    />
                  ) : question.type === 'number' ? (
                    <input
                      type="number"
                      step="any"
                      value={current || ''}
                      onChange={(event) => setValue(question.id, event.target.value)}
                      disabled={!canSubmit}
                    />
                  ) : question.type === 'boolean' ? (
                    <div className="choice-row">
                      {[['true', 'Да'], ['false', 'Нет']].map(([value, label]) => (
                        <label key={value} className="choice">
                          <input
                            type="radio"
                            name={`q-${question.id}`}
                            checked={String(current) === value}
                            onChange={() => setValue(question.id, value)}
                            disabled={!canSubmit}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  ) : question.type === 'multiple_choice' ? (
                    <div className="choice-row">
                      {(question.options || []).map((option) => {
                        const list = Array.isArray(current) ? current : [];
                        return (
                          <label key={option} className="choice">
                            <input
                              type="checkbox"
                              checked={list.includes(option)}
                              onChange={(event) => {
                                const next = event.target.checked
                                  ? [...list, option]
                                  : list.filter((item) => item !== option);
                                setValue(question.id, next);
                              }}
                              disabled={!canSubmit}
                            />
                            {option}
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="choice-row">
                      {(question.options || []).map((option) => (
                        <label key={option} className="choice">
                          <input
                            type="radio"
                            name={`q-${question.id}`}
                            checked={String(current) === String(option)}
                            onChange={() => setValue(question.id, option)}
                            disabled={!canSubmit}
                          />
                          {option}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </Modal>
  );
}

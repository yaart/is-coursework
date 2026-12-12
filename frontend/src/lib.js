export const ROLE_LABELS = {
  patient: 'Пациент',
  doctor: 'Врач',
  registrar: 'Регистратура',
  admin: 'Администратор',
};

export const STATUS_LABELS = {
  planned: 'Запланирован',
  held: 'Резерв',
  completed: 'Завершён',
  cancelled: 'Отменён',
  no_show: 'Неявка',
  waiting: 'Ожидает',
  offered: 'Предложено',
  accepted: 'Принято',
  expired: 'Истекло',
  active: 'Активен',
  closed: 'Закрыт',
  assigned: 'Назначено',
  booked: 'Записано',
};

export const BOOKING_LABELS = {
  self: 'Самостоятельная запись',
  referral: 'По направлению',
  followup: 'Повторный приём',
};

export const KIND_LABELS = {
  referral: 'Направление',
  followup: 'Повторный приём',
  study: 'Исследование',
};

export const STATUS_TONES = {
  planned: 'blue',
  held: 'amber',
  completed: 'green',
  cancelled: 'gray',
  no_show: 'red',
  waiting: 'blue',
  offered: 'amber',
  accepted: 'green',
  expired: 'gray',
  active: 'green',
  closed: 'gray',
  assigned: 'blue',
  booked: 'amber',
};

export function fmtDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function fmtDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function fmtTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' }).format(date);
}

export function fmtDayLong(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: '2-digit', month: 'long' }).format(date);
}

export function isoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function today() {
  return isoDate(new Date());
}

export function addDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

export function toDateTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function toIsoOffset(localValue) {
  if (!localValue) return null;
  const date = new Date(localValue);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function daysUntil(value) {
  const date = new Date(value);
  return Math.ceil((date.getTime() - Date.now()) / 86400000);
}

export function humanWait(value) {
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${Math.round(minutes)} мин`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours < 24) return `${hours} ч ${rest} мин`;
  return `${Math.floor(hours / 24)} д ${hours % 24} ч`;
}

export function relativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} дн. назад`;
  return fmtDate(value);
}

export function maskOms(value) {
  if (!value) return '—';
  const text = String(value);
  if (text.length <= 6) return text;
  return `${text.slice(0, 4)} ${'•'.repeat(Math.max(0, text.length - 8))} ${text.slice(-4)}`;
}

export function plural(count, one, few, many) {
  const value = Math.abs(Number(count)) % 100;
  const last = value % 10;
  if (value > 10 && value < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || role;
}

export function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

export function bookingLabel(type) {
  return BOOKING_LABELS[type] || type;
}

export function kindLabel(kind) {
  return KIND_LABELS[kind] || kind;
}

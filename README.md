# Информационная система поликлиники

Учебная МИС поликлиники: запись на приём, лист ожидания, эпизоды заболеваний,
электронные медицинские записи, опросники, аналитика и администрирование.
Backend — Spring Boot, frontend — React, данные — PostgreSQL.

## Возможности

- **Пациент** — регистрация, запись на приём, отмена и перенос, лист ожидания,
  подтверждение предложенного слота, опросники, эпизоды и уведомления.
- **Врач** — расписание, проведение приёма, медицинские записи, назначения,
  результаты исследований, конструктор опросников.
- **Регистратура** — поиск и редактирование пациентов, запись, отмена, перенос,
  работа с листом ожидания.
- **Администратор** — пользователи, специальности, расписания и квоты,
  системные параметры, аналитика и журнал аудита.

Лист ожидания работает как FIFO-очередь: при освобождении слота система
предлагает его подходящему пациенту, держит резерв 30 минут и передаёт слот
следующему, если предложение отклонено или истекло.

## Технологии

| Слой | Технологии |
|------|------------|
| Backend | Java 17, Spring Boot 3.2.5, Spring Web, Spring Security, Spring JDBC, Bean Validation, Maven |
| Аутентификация | JWT (jjwt 0.12.6), BCrypt, отзыв токенов через `users.token_version` |
| База данных | PostgreSQL 16, PL/pgSQL, триггеры, представления, индексы, exclusion-constraints, advisory locks |
| Frontend | React 19, Vite 8, hash-роутинг, обычный CSS |
| API | springdoc-openapi / Swagger UI |

JPA/Hibernate не используется: запросы идут через `JdbcTemplate`, а часть
бизнес-правил (квоты, резервы, очередь, проверки состояния) реализована в
PL/pgSQL.

## Структура

```text
backend/                  Spring Boot-приложение
  src/main/java/...       config, security, service, web, dto, exception
  src/main/resources/     application.yml
frontend/                 React-приложение
  src/pages/              страницы по ролям
  src/components/         общие компоненты
db/
  install.sql             установка схемы, seed и расширений
  stage2/                 схема, ограничения, процедуры, индексы, тесты
  stage3/                 расширения: уведомления, пароли, архив
scripts/
  build.sh                сборка frontend + backend в один jar
  check_db.sh             SQL-тесты на одноразовой базе
  smoke.py                read-only проверка API
  security_checks.py      проверки аутентификации и доступа
```

## Развёртывание на сервере

Требования: Java 17, PostgreSQL 16, `psql`. Node.js 20 и Maven нужны только
для сборки; готовый jar можно собрать локально и загрузить на сервер.

### 1. База данных

На факультетском сервере обычно уже есть база `studs` и отдельный пользователь
PostgreSQL. Схема приложения создаётся внутри неё в схеме `clinic`.

```bash
export POSTGRES_URL='jdbc:postgresql://pg:5432/studs'
export POSTGRES_USERNAME='ваш_пользователь'
export POSTGRES_PASSWORD='ваш_пароль'

PGPASSWORD="$POSTGRES_PASSWORD" psql -h pg -U "$POSTGRES_USERNAME" -d studs \
  -v ON_ERROR_STOP=1 -f db/install.sql
```

Скрипт создаёт схему `clinic`, таблицы, триггеры, процедуры, индексы,
демонстрационные данные и расширения. Он рассчитан на пустую базу.

Если схема уже есть и нужно начать заново:

```sql
DROP SCHEMA IF EXISTS clinic CASCADE;
```

Для расширения `btree_gist` нужны права на `CREATE EXTENSION`. В PostgreSQL 16
оно считается доверенным, но если прав нет — попросите администратора БД
выполнить `CREATE EXTENSION btree_gist;` один раз.

### 2. Сборка

Из корня проекта:

```bash
./scripts/build.sh
```

Скрипт собирает frontend, копирует `dist` в статические ресурсы backend и
пакетирует всё в `backend/target/polyclinic-backend-0.0.1-SNAPSHOT.jar`.
Frontend и API после этого отдаются с одного порта.

Если сборка выполняется на другой машине, достаточно перенести этот jar.

### 3. Запуск

```bash
export POSTGRES_URL='jdbc:postgresql://pg:5432/studs'
export POSTGRES_USERNAME='ваш_пользователь'
export POSTGRES_PASSWORD='ваш_пароль'
export JWT_SECRET="$(openssl rand -base64 48)"
export SERVER_PORT=18131

java -jar backend/target/polyclinic-backend-0.0.1-SNAPSHOT.jar
```

Приложение откроется по адресу `http://сервер:18131`. Swagger UI:
`http://сервер:18131/swagger-ui.html`.

`JWT_SECRET` должен быть не короче 32 байт. Значение по умолчанию в
`application.yml` предназначено только для локального запуска — на сервере
обязательно задайте своё.

## Локальный запуск

Если PostgreSQL запущен локально на порту `55432`:

```bash
export POSTGRES_URL='jdbc:postgresql://localhost:55432/clinic_coursework'
export POSTGRES_USERNAME='postgres'
export POSTGRES_PASSWORD='postgres'
export SERVER_PORT=18131
```

Создание базы:

```bash
createdb -h localhost -p 55432 -U postgres clinic_coursework
psql -h localhost -p 55432 -U postgres -d clinic_coursework -f db/install.sql
```

Запуск backend:

```bash
cd backend
mvn spring-boot:run
```

Запуск frontend в режиме разработки (Vite проксирует `/api` на `18131`):

```bash
cd frontend
npm install
npm run dev
```

Интерфейс: `http://localhost:5173`.

## Демонстрационные учётные записи

Пароль всех учётных записей: **`demo123`**.

| Логин | Роль |
|-------|------|
| `admin` | администратор |
| `doctor1`, `doctor2` | врачи |
| `registrar` | регистратура |
| `patient1` … `patient12` | пациенты |

Данные вымышленные. Пароли хранятся как BCrypt-хеши. Seed создаёт расписание
на `current_date + 7`; если база создана давно, добавьте новое расписание
через администратора.

## Настройки

| Переменная | По умолчанию | Назначение |
|------------|--------------|------------|
| `SERVER_PORT` | `18131` | Порт приложения |
| `POSTGRES_URL` | `jdbc:postgresql://pg:5432/studs` | JDBC URL |
| `POSTGRES_USERNAME` | — | Пользователь БД |
| `POSTGRES_PASSWORD` | — | Пароль БД |
| `DB_POOL_SIZE` | `3` | Размер пула HikariCP |
| `JWT_SECRET` | демонстрационный | Секрет подписи JWT, ≥ 32 байт |
| `JWT_EXPIRATION_MINUTES` | `120` | Срок жизни токена |
| `CORS_ALLOWED_ORIGINS` | `localhost:18131`, `localhost:5173` | Разрешённые origin |
| `DEMO_PASSWORD` | `demo123` | Пароль демо-учётных записей |
| `SCHEDULER_HOLDS_DELAY_MS` | `30000` | Период обработки резервов |
| `SYSTEM_ACTOR_LOGIN` | `admin` | Учётная запись системного аудита |

## Проверки

SQL-тесты этапа 2 на одноразовой базе (нужны права на `CREATE DATABASE`):

```bash
./scripts/check_db.sh
```

Проверка запущенного приложения:

```bash
BASE_URL=http://localhost:18131 python3 scripts/smoke.py
BASE_URL=http://localhost:18131 python3 scripts/security_checks.py
```

`smoke.py` не меняет бизнес-данные. `security_checks.py` проверяет вход,
logout, отклонение неверных паролей и разграничение доступа.

## Ограничения

- Запись в БД сериализуется advisory-блокировкой ради корректности квот и
  слотов. Это исключает двойное бронирование, но ограничивает пропускную
  способность при массовой параллельной записи.
- Проверки состояния выполняются отложенными constraint-триггерами и
  пересчитывают связанные таблицы; на больших объёмах это дорого.
- JWT хранится в `localStorage`; для production предпочтительнее httpOnly-cookie
  и CSRF-защита.
- Rate limit логина хранится в памяти процесса; для нескольких экземпляров
  нужен общий store.
- HTTPS приложение само не терминирует — нужен reverse proxy.
- Часть внешних ключей не имеет отдельного индекса; для текущего объёма это
  приемлемо, для больших таблиц индексы нужно добавить.
- Уведомления внутренние; SMS и email не подключены.

## Git

Каталог подготовлен без `.git`. Инициализируйте репозиторий и подключите свой
remote:

```bash
git init
git add .
git commit -m "Initial project structure"
git branch -M main
git remote add origin git@github.com:USERNAME/REPO.git
git push -u origin main
```

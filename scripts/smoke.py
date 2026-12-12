#!/usr/bin/env python3
"""Read-only smoke test for the polyclinic MIS.

Requires a running backend and the demo database.  The script only performs
GET requests (plus login/registration-less POST /api/auth/login), so it can be
executed repeatedly without changing business data.

Usage:
    python3 scripts/smoke.py
    BASE_URL=http://localhost:18131 DEMO_PASSWORD=demo123 python3 scripts/smoke.py
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE_URL = os.environ.get("BASE_URL", "http://localhost:18131").rstrip("/")
PASSWORD = os.environ.get("DEMO_PASSWORD", "demo123")

passed = 0
failed: list[str] = []


def request(method: str, path: str, token: str | None = None, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            raw = response.read().decode()
            return response.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raw = error.read().decode()
        try:
            return error.code, json.loads(raw)
        except json.JSONDecodeError:
            return error.code, raw


def check(name: str, condition: bool, extra: object = "") -> None:
    global passed
    if condition:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed.append(name)
        print(f"FAIL  {name}  {extra}")


def login(user: str) -> tuple[str, dict]:
    status, data = request("POST", "/api/auth/login", body={"login": user, "password": PASSWORD})
    if status != 200:
        raise SystemExit(f"Не удалось войти как {user}: HTTP {status} {data}")
    return data["token"], data["user"]


def main() -> int:
    try:
        request("GET", "/api/catalog/specialties")
    except urllib.error.URLError as error:
        raise SystemExit(f"Backend недоступен по адресу {BASE_URL}: {error}")

    tokens: dict[str, str] = {}
    users: dict[str, dict] = {}
    for login_name in ("admin", "doctor1", "doctor2", "registrar", "patient1", "patient3", "patient4"):
        token, user = login(login_name)
        tokens[login_name] = token
        users[login_name] = user
        check(f"вход {login_name} ({user.get('role')})", bool(token))

    check("роль admin", users["admin"]["role"] == "admin")
    check("роль doctor1", users["doctor1"]["role"] == "doctor")
    check("роль registrar", users["registrar"]["role"] == "registrar")
    check("роль patient1", users["patient1"]["role"] == "patient")

    status, me = request("GET", "/api/auth/me", tokens["patient4"])
    check("GET /api/auth/me", status == 200 and me.get("login") == "patient4")

    status, specialties = request("GET", "/api/catalog/specialties", tokens["patient1"])
    check("каталог специальностей", status == 200 and len(specialties) >= 2, specialties)
    specialty_id = specialties[0]["id"] if status == 200 and specialties else 1

    status, doctors = request("GET", "/api/catalog/doctors", tokens["patient1"])
    check("каталог врачей", status == 200 and len(doctors) >= 2, doctors)

    status, doctor = request("GET", "/api/catalog/doctors/1", tokens["patient1"])
    check("карточка врача", status == 200 and "specialtyNames" in doctor, doctor)

    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    query = urllib.parse.urlencode({
        "specialtyId": specialty_id,
        "bookingType": "self",
        "from": now.isoformat(),
        "until": (now + dt.timedelta(days=30)).isoformat(),
    })
    status, slots = request("GET", f"/api/catalog/slots?{query}", tokens["patient1"])
    check("свободные слоты", status == 200 and isinstance(slots, list))

    status, appointments = request("GET", "/api/appointments", tokens["patient1"])
    check("приёмы пациента", status == 200 and len(appointments) >= 1, appointments)

    status, episodes = request("GET", "/api/episodes/patient/1", tokens["patient1"])
    check("эпизоды пациента", status == 200 and len(episodes) >= 1, episodes)
    episode_id = episodes[0]["id"] if episodes else 1

    status, summary = request("GET", f"/api/episodes/{episode_id}/summary", tokens["doctor1"])
    check("сводка эпизода", status == 200 and "episode" in summary, summary)

    status, actions = request("GET", f"/api/episodes/{episode_id}/actions", tokens["doctor1"])
    check("мероприятия эпизода", status == 200 and isinstance(actions, list))

    status, questionnaire = request("GET", "/api/questionnaires/doctor/1", tokens["doctor1"])
    check("активный опросник врача",
          status == 200 and questionnaire.get("questionnaire") is not None
          and len(questionnaire.get("questions", [])) >= 1, questionnaire)

    status, submissions = request("GET", "/api/questionnaires/doctor/1/submissions", tokens["doctor1"])
    check("ответы на опросники", status == 200 and isinstance(submissions, list))

    status, waitlist = request("GET", "/api/waitlist", tokens["patient1"])
    check("лист ожидания пациента", status == 200 and isinstance(waitlist, list))

    status, offers = request("GET", "/api/waitlist/offers", tokens["patient3"])
    check("предложения листа ожидания", status == 200 and isinstance(offers, list))

    status, notifications = request("GET", "/api/notifications", tokens["patient1"])
    check("уведомления", status == 200 and isinstance(notifications, list))
    check("уведомления содержат тип, заголовок и ссылку",
          status == 200 and all(
              item.get("kind") and item.get("title") and item.get("link")
              for item in notifications
          ), notifications[:2])

    status, unread = request("GET", "/api/notifications/unread-count", tokens["patient1"])
    check("непрочитанные уведомления", status == 200 and "count" in unread, unread)

    status, archive = request("GET", "/api/notifications?archived=true", tokens["patient1"])
    check("архив уведомлений", status == 200 and isinstance(archive, list), archive[:2])

    status, patients = request("GET", "/api/patients", tokens["registrar"])
    check("пациенты для регистратуры", status == 200 and len(patients) >= 5, patients)

    if status == 200 and patients:
        sample = patients[0]
        messy_name = "  " + "  ".join(
            sample["fullName"].lower().replace("ё", "е").split()) + "  "
        duplicate_query = urllib.parse.urlencode({
            "fullName": messy_name,
            "birthDate": sample["birthDate"],
            "omsNumber": sample.get("omsNumber", ""),
        })
        status, duplicates = request(
            "GET", f"/api/patients/duplicates?{duplicate_query}", tokens["registrar"])
        check("поиск дубликатов нормализует ФИО",
              status == 200 and any(
                  item.get("patientId") == sample.get("patientId")
                  for item in duplicates
              ), duplicates)
    else:
        check("поиск дубликатов нормализует ФИО", False, "нет пациентов для проверки")

    status, patients = request("GET", "/api/patients", tokens["doctor1"])
    check("пациенты врача", status == 200 and len(patients) >= 1, patients)

    status, appointments = request("GET", "/api/appointments", tokens["doctor1"])
    check("приёмы врача", status == 200 and len(appointments) >= 1, appointments)

    status, admin_users = request("GET", "/api/admin/users", tokens["admin"])
    check("пользователи", status == 200 and len(admin_users) >= 16, admin_users)

    status, settings = request("GET", "/api/admin/settings", tokens["admin"])
    check("настройки", status == 200 and settings.get("holdMinutes", 0) > 0, settings)

    status, audit = request("GET", "/api/admin/audit", tokens["admin"])
    check("журнал аудита", status == 200 and len(audit) >= 1)

    status, overview = request("GET", "/api/analytics/overview", tokens["admin"])
    check("аналитика", status == 200 and "totals" in overview, overview)

    status, _ = request("GET", "/api/admin/users", tokens["patient1"])
    check("пациенту запрещён админ-раздел", status == 403, status)

    status, _ = request("GET", "/api/episodes/patient/1", tokens["registrar"])
    check("регистратуре запрещены медданные", status == 403, status)

    status, _ = request("GET", "/api/appointments")
    check("анонимный запрос отклонён", status == 401, status)

    status, _ = request("GET", "/api/unknown", tokens["admin"])
    check("неизвестный маршрут — 404", status == 404, status)

    total = passed + len(failed)
    print()
    print(f"Итого: {passed}/{total} проверок пройдено")
    if failed:
        print("Провалены: " + ", ".join(failed))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

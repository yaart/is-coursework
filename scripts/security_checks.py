#!/usr/bin/env python3
"""Security regression checks for the running polyclinic backend.

These checks mutate only ephemeral authentication state: logout of one fresh
session, one rejected registration and failed logins for a unique throwaway
login.  They do not change business data.

Usage:
    BASE_URL=http://localhost:8081 python3 scripts/security_checks.py
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("BASE_URL", "http://localhost:18131").rstrip("/")
PASSWORD = os.environ.get("DEMO_PASSWORD", "demo123")

passed = 0
failed: list[str] = []


def raw_request(method: str, path: str, token: str | None = None, body=None, headers=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            payload = response.read().decode()
            return response.status, (json.loads(payload) if payload else None), dict(response.headers)
    except urllib.error.HTTPError as error:
        payload = error.read().decode()
        try:
            parsed = json.loads(payload)
        except json.JSONDecodeError:
            parsed = payload
        return error.code, parsed, dict(error.headers)


def request(method: str, path: str, token: str | None = None, body=None, headers=None):
    status, data, _ = raw_request(method, path, token, body, headers)
    return status, data


def check(name: str, condition: bool, extra: object = "") -> None:
    global passed
    if condition:
        passed += 1
        print(f"PASS  {name}")
    else:
        failed.append(name)
        print(f"FAIL  {name}  {extra}")


def login(user: str) -> str:
    status, data = request("POST", "/api/auth/login", body={"login": user, "password": PASSWORD})
    if status != 200:
        raise SystemExit(f"login {user} failed: HTTP {status} {data}")
    return data["token"]


def main() -> int:
    try:
        request("GET", "/api/auth/me")
    except urllib.error.URLError as error:
        raise SystemExit(f"backend is unavailable at {BASE_URL}: {error}")

    token = login("admin")

    status, _, headers = raw_request("GET", "/api/catalog/specialties", token)
    lower = {key.lower(): value for key, value in headers.items()}
    check("security headers: nosniff", lower.get("x-content-type-options") == "nosniff", headers)
    check("security headers: frame deny", lower.get("x-frame-options") == "DENY", headers)
    check("security headers: no-referrer", lower.get("referrer-policy") == "no-referrer", headers)
    check("security headers: CSP", "content-security-policy" in lower, headers)

    status, _, headers = raw_request(
        "GET", "/api/catalog/specialties", token,
        headers={"Origin": "http://localhost:5173"},
    )
    lower = {key.lower(): value for key, value in headers.items()}
    check("CORS allows configured origin",
          status == 200 and lower.get("access-control-allow-origin") == "http://localhost:5173",
          headers)

    status, _, headers = raw_request(
        "GET", "/api/catalog/specialties", token,
        headers={"Origin": "https://evil.example"},
    )
    lower = {key.lower(): value for key, value in headers.items()}
    check("CORS rejects unknown origin", status == 403, (status, headers))
    check("CORS does not echo unknown origin",
          lower.get("access-control-allow-origin") is None, headers)

    revoked = login("patient1")
    status, _ = request("POST", "/api/auth/logout", revoked)
    check("logout succeeds", status == 200, status)
    status, _ = request("GET", "/api/auth/me", revoked)
    check("old token is rejected after logout", status == 401, status)

    probe = f"probe_{int(time.time())}"
    status, data = request("POST", "/api/auth/register", body={
        "login": probe,
        "password": "short",
        "fullName": "Проверка Пароля",
        "birthDate": (dt.date.today() - dt.timedelta(days=365 * 30)).isoformat(),
        "omsNumber": "9999999999999999",
    })
    check("short password is rejected", status == 400, (status, data))

    probe_login = f"ratelimit_{int(time.time())}"
    codes = []
    retry_after = None
    for _ in range(6):
        status, _, headers = raw_request(
            "POST", "/api/auth/login",
            body={"login": probe_login, "password": "wrong-password"},
        )
        codes.append(status)
        retry_after = headers.get("Retry-After") or retry_after
    check("five failed logins return 401", codes[:5] == [401] * 5, codes)
    check("sixth failed login returns 429", codes[5] == 429, codes)
    check("429 contains Retry-After", retry_after is not None, headers)

    print(f"\n{passed} passed, {len(failed)} failed")
    return 0 if not failed else 1


if __name__ == "__main__":
    raise SystemExit(main())

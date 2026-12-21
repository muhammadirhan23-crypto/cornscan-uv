"""
CornScan UV — Backend API Server (Zero-dependency Python + SQLite)
Menjalankan API lokal di http://localhost:8000 dengan CORS aktif.
Siap dikembangkan untuk integrasi model AI (bakteri/aflatoksin) & ESP32.
"""

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "cornscan.db")
HOST = "0.0.0.0"
PORT = int(os.environ.get("PORT", "8000"))


def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000).hex()
    return digest, salt


def init_db():
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                name TEXT NOT NULL,
                role TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scans (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sample_id TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                operator TEXT,
                source TEXT,
                area_pct REAL,
                spots INTEGER,
                intensity_mv REAL,
                cv_pct REAL,
                elisa REAL,
                status TEXT,
                hsv TEXT
            )
            """
        )
        existing = conn.execute("SELECT id FROM users WHERE username = ?", ("irhan",)).fetchone()
        if not existing:
            pw_hash, salt = hash_password("123456")
            conn.execute(
                "INSERT INTO users (username, password_hash, salt, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                ("irhan", pw_hash, salt, "Irhan", "Operator / Mahasiswa", datetime.now(timezone.utc).isoformat()),
            )
        conn.commit()


def row_to_dict(row):
    return {
        "dbId": row["id"],
        "id": row["sample_id"],
        "timestamp": row["timestamp"],
        "operator": row["operator"],
        "source": row["source"],
        "areaPct": row["area_pct"],
        "spots": row["spots"],
        "intensityMv": row["intensity_mv"],
        "cvPct": row["cv_pct"],
        "elisa": row["elisa"],
        "status": row["status"],
        "hsv": row["hsv"],
    }


def classify_mv(mv: float) -> str:
    if mv >= 450:
        return "TINGGI"
    if mv >= 180:
        return "SEDANG"
    return "RENDAH"


class CornScanHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict | list):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path

        if path == "/api/health":
            return self._send_json(200, {"ok": True, "service": "CornScan UV Backend", "db": os.path.basename(DB_PATH)})

        if path == "/api/register":
            username = str(data.get("username") or "").strip().lower()
            password = str(data.get("password") or "")
            name = str(data.get("name") or username).strip()
            role = str(data.get("role") or "Operator / Mahasiswa").strip()

            if len(username) < 3:
                return self._send_json(400, {"error": "Username minimal 3 karakter."})
            if len(password) < 4:
                return self._send_json(400, {"error": "Kata sandi minimal 4 karakter."})

            pw_hash, salt = hash_password(password)
            try:
                with get_conn() as conn:
                    conn.execute(
                        "INSERT INTO users (username, password_hash, salt, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (username, pw_hash, salt, name, role, datetime.now(timezone.utc).isoformat()),
                    )
                    conn.commit()
            except sqlite3.IntegrityError:
                return self._send_json(409, {"error": "Username sudah terdaftar."})

            return self._send_json(
                201,
                {"ok": True, "user": {"username": username, "name": name, "role": role}},
            )

        if path == "/api/login":
            username = str(data.get("username") or "").strip().lower()
            password = str(data.get("password") or "")

            with get_conn() as conn:
                row = conn.execute(
                    "SELECT username, password_hash, salt, name, role FROM users WHERE username = ?",
                    (username,),
                ).fetchone()

            if not row:
                return self._send_json(401, {"error": "Username tidak ditemukan."})

            check_hash, _ = hash_password(password, row["salt"])
            if not hmac.compare_digest(check_hash, row["password_hash"]):
                return self._send_json(401, {"error": "Kata sandi salah."})

            return self._send_json(
                200,
                {"ok": True, "user": {"username": row["username"], "name": row["name"], "role": row["role"]}},
            )

        if path == "/api/history":
            with get_conn() as conn:
                rows = conn.execute("SELECT * FROM scans ORDER BY id DESC LIMIT 200").fetchall()
            return self._send_json(200, [row_to_dict(r) for r in rows])

        return self._send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_POST(self):
        path = urlparse(self.path).path

        try:
            data = self._read_json()
        except Exception:
            return self._send_json(400, {"error": "Body JSON tidak valid"})

        if path == "/api/register":
            username = str(data.get("username") or "").strip().lower()
            password = str(data.get("password") or "")
            name = str(data.get("name") or username).strip()
            role = str(data.get("role") or "Operator / Mahasiswa").strip()

            if len(username) < 3:
                return self._send_json(400, {"error": "Username minimal 3 karakter."})
            if len(password) < 4:
                return self._send_json(400, {"error": "Kata sandi minimal 4 karakter."})

            pw_hash, salt = hash_password(password)
            try:
                with get_conn() as conn:
                    conn.execute(
                        "INSERT INTO users (username, password_hash, salt, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (username, pw_hash, salt, name, role, datetime.now(timezone.utc).isoformat()),
                    )
                    conn.commit()
            except sqlite3.IntegrityError:
                return self._send_json(409, {"error": "Username sudah terdaftar."})

            return self._send_json(
                201,
                {"ok": True, "user": {"username": username, "name": name, "role": role}},
            )

        if path == "/api/login":
            username = str(data.get("username") or "").strip().lower()
            password = str(data.get("password") or "")

            with get_conn() as conn:
                row = conn.execute(
                    "SELECT username, password_hash, salt, name, role FROM users WHERE username = ?",
                    (username,),
                ).fetchone()

            if not row:
                return self._send_json(401, {"error": "Username tidak ditemukan."})

            check_hash, _ = hash_password(password, row["salt"])
            if not hmac.compare_digest(check_hash, row["password_hash"]):
                return self._send_json(401, {"error": "Kata sandi salah."})

            return self._send_json(
                200,
                {"ok": True, "user": {"username": row["username"], "name": row["name"], "role": row["role"]}},
            )

        if path == "/api/history":
            sample_id = str(data.get("id") or f"JGG-{int(datetime.now().timestamp()) % 10000:04d}")
            ts = data.get("timestamp") or datetime.now(timezone.utc).isoformat()
            with get_conn() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO scans (sample_id, timestamp, operator, source, area_pct, spots, intensity_mv, cv_pct, elisa, status, hsv)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        sample_id,
                        ts,
                        data.get("operator", "Tamu"),
                        data.get("source", "Web App"),
                        data.get("areaPct"),
                        data.get("spots"),
                        data.get("intensityMv"),
                        data.get("cvPct"),
                        data.get("elisa"),
                        data.get("status", "RENDAH"),
                        data.get("hsv"),
                    ),
                )
                conn.commit()
                new_id = cur.lastrowid
            return self._send_json(201, {"ok": True, "dbId": new_id, "id": sample_id})

        if path == "/api/esp32":
            readings = data.get("ulangan")
            if isinstance(readings, list) and readings:
                mean_mv = sum(float(x) for x in readings) / len(readings)
                variance = sum((float(x) - mean_mv) ** 2 for x in readings) / len(readings)
                sd = variance ** 0.5
                cv_pct = (sd / mean_mv * 100) if mean_mv > 0 else 0.0
            else:
                mean_mv = float(data.get("delta_v", 0))
                cv_pct = None

            status = classify_mv(mean_mv)
            sample_id = str(data.get("sample_id") or f"ESP-{int(datetime.now().timestamp()) % 10000:04d}")
            ts = datetime.now(timezone.utc).isoformat()
            with get_conn() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO scans (sample_id, timestamp, operator, source, area_pct, spots, intensity_mv, cv_pct, elisa, status, hsv)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (sample_id, ts, data.get("operator", "ESP32"), "ESP32 API", None, None, round(mean_mv, 1), round(cv_pct, 1) if cv_pct is not None else None, None, status, "—"),
                )
                conn.commit()
                new_id = cur.lastrowid
            return self._send_json(
                201,
                {"ok": True, "dbId": new_id, "id": sample_id, "intensityMv": round(mean_mv, 1), "status": status},
            )

        if path == "/api/predict":
            # Placeholder siap diisi model AI (mis. TensorFlow / PyTorch / YOLO) setelah dataset siap
            return self._send_json(
                200,
                {
                    "ok": True,
                    "ready": False,
                    "message": "Endpoint AI siap. Masukkan file model terlatih (bakteri/jamur/sehat) untuk mengaktifkan prediksi.",
                },
            )

        return self._send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_PUT(self):
        parts = urlparse(self.path).path.strip("/").split("/")
        # PUT /api/history/<dbId>/elisa
        if len(parts) == 4 and parts[0] == "api" and parts[1] == "history" and parts[3] == "elisa":
            try:
                db_id = int(parts[2])
                data = self._read_json()
                elisa_val = data.get("elisa")
                elisa_num = None if elisa_val in (None, "") else float(elisa_val)
            except Exception:
                return self._send_json(400, {"error": "ID atau nilai ELISA tidak valid"})

            with get_conn() as conn:
                conn.execute("UPDATE scans SET elisa = ? WHERE id = ?", (elisa_num, db_id))
                conn.commit()
            return self._send_json(200, {"ok": True, "dbId": db_id, "elisa": elisa_num})

        return self._send_json(404, {"error": "Endpoint tidak ditemukan"})

    def do_DELETE(self):
        parts = urlparse(self.path).path.strip("/").split("/")
        # DELETE /api/history/<dbId>
        if len(parts) == 3 and parts[0] == "api" and parts[1] == "history":
            try:
                db_id = int(parts[2])
            except ValueError:
                return self._send_json(400, {"error": "ID tidak valid"})

            with get_conn() as conn:
                conn.execute("DELETE FROM scans WHERE id = ?", (db_id,))
                conn.commit()
            return self._send_json(200, {"ok": True, "deleted": db_id})

        return self._send_json(404, {"error": "Endpoint tidak ditemukan"})


def main():
    init_db()
    server = HTTPServer((HOST, PORT), CornScanHandler)
    print(f"CornScan UV Backend berjalan di http://localhost:{PORT}")
    print(f"Database SQLite: {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
        server.server_close()


if __name__ == "__main__":
    main()

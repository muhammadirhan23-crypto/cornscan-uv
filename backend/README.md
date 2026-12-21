# CornScan UV — Backend API

Backend ringan berbasis **Python + SQLite** tanpa perlu `pip install` tambahan.

## Menjalankan Backend
```bash
python backend/server.py
```
Server akan berjalan di `http://localhost:8000` dan otomatis membuat database `backend/cornscan.db`.

## Daftar Endpoint
- `GET /api/health` — Cek status server
- `GET /api/history` — Ambil semua riwayat scan
- `POST /api/history` — Simpan hasil scan baru
- `PUT /api/history/<dbId>/elisa` — Update nilai uji lab ELISA (`{"elisa": 12.5}`)
- `DELETE /api/history/<dbId>` — Hapus satu data riwayat
- `POST /api/esp32` — Terima data JSON langsung dari ESP32 (`{"sample_id": "JGG-01", "delta_v": 210.5}` atau `{"ulangan": [205, 210, 215]}`)
- `POST /api/predict` — Placeholder endpoint AI (siap diisi model deteksi bakteri/jamur jagung setelah dataset selesai dilatih)

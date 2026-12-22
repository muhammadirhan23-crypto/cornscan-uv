# Model AI CornScan UV (Teachable Machine / TensorFlow.js)

Taruh 3 file hasil export dari **Google Teachable Machine** (`TensorFlow.js`) di folder ini:
- `model.json`
- `metadata.json`
- `weights.bin`

## Cara Membuat Model (~10 Menit)
1. Buka https://teachablemachine.withgoogle.com
2. Klik **Get Started** → **Image Project** → **Standard image model**
3. Buat kategori (Class), misalnya:
   - `Sehat`
   - `Aflatoksin_Jamur`
   - `Bakteri`
4. Upload minimal 20–50 foto jagung per kategori (dengan cahaya/jarak yang mirip saat dipakai di aplikasi).
5. Klik **Train Model** lalu tes dengan foto baru.
6. Klik **Export Model** → tab **TensorFlow.js** → **Download my model**.
7. Ekstrak hasil downloadnya ke folder ini (`c:\corn-aflatoxin-scanner\model\`).

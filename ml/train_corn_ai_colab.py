# CornScan UV — Skrip Training AI (YOLOv8) di Google Colab
# Dataset: Harvard Dataverse doi:10.7910/DVN/IWAUTS (5.143 foto RGB jagung, ~15 GB)
#
# Cara pakai:
# 1. Buka https://colab.research.google.com -> New Notebook
# 2. Menu Runtime -> Change runtime type -> pilih GPU (T4)
# 3. Jalankan setiap blok (CELL) di bawah ini secara berurutan.

# ==================== CELL 1: Install Tools ====================
# !apt-get -qq install -y p7zip-full
# !pip -q install ultralytics tensorflowjs requests

# ==================== CELL 2: Download Dataset (~15 GB) ====================
import os
import requests

DATASET_DOI = "doi:10.7910/DVN/IWAUTS"
OUT_DIR = "/content/corn_dataset"
os.makedirs(OUT_DIR, exist_ok=True)

meta_url = f"https://dataverse.harvard.edu/api/datasets/:persistentId/?persistentId={DATASET_DOI}"
meta = requests.get(meta_url).json()
files = meta["data"]["latestVersion"]["files"]

for f in files:
    df = f["dataFile"]
    fname = f.get("label") or df["filename"]
    fid = df["id"]
    out_path = os.path.join(OUT_DIR, fname)
    if os.path.exists(out_path):
        print(f"[SKIP] {fname} sudah ada")
        continue
    dl_url = f"https://dataverse.harvard.edu/api/access/datafile/{fid}"
    print(f"[DOWNLOAD] {fname} ({df['filesize']/1e6:.1f} MB)...")
    with requests.get(dl_url, stream=True) as r:
        r.raise_for_status()
        with open(out_path, "wb") as fp:
            for chunk in r.iter_content(chunk_size=1024 * 1024):
                if chunk:
                    fp.write(chunk)

print("Selesai download semua file dataset!")

# ==================== CELL 3: Ekstrak Archive ====================
# !7z x /content/corn_dataset/images.7z.001 -o/content/corn_dataset/extracted_images
# !unzip -q /content/corn_dataset/labels.zip -d /content/corn_dataset/extracted_labels
# !cat /content/corn_dataset/README.txt

# ==================== CELL 4: Siapkan data.yaml & Train YOLOv8 ====================
# Sesuaikan path train/val & nama class berdasarkan README.txt / isi folder extracted_labels
#
# from ultralytics import YOLO
# model = YOLO("yolov8n.pt")  # model ringan cocok untuk HP/web
# model.train(
#     data="/content/corn_dataset/data.yaml",
#     epochs=50,
#     imgsz=640,
#     batch=16,
#     device=0,
# )

# ==================== CELL 5: Export untuk Web (ONNX / TF.js) ====================
# model = YOLO("/content/runs/detect/train/weights/best.pt")
# model.export(format="onnx")   # atau format="tfjs" untuk browser langsung
#
# Download file hasil export (best.onnx atau folder best_web_model/)
# lalu taruh di c:\corn-aflatoxin-scanner\model\ untuk disambungkan ke app.js.

# ==================== TAMBAHAN WAJIB UNTUK AKURASI MAKSIMAL ====================
# 1. Tambahkan folder kelas "bukan_jagung" (50-150 foto):
#    - Foto gelap / ruangan redup / kamera tertutup
#    - Foto meja, lantai, tangan, kertas, atau benda selain jagung
# 2. Tambahkan folder foto "uv_365nm" asli dari alat kotak UV CornScan:
#    - Jagung sehat di bawah UV 365 nm
#    - Jagung berjamur / BGYF positif di bawah UV 365 nm
# 3. Saat melatih ulang (Teachable Machine atau Colab), sertakan minimal 4 kelas:
#    - Jagung dalam kondisi sehat
#    - Jagung dengan indikasi pertumbuhan jamur
#    - Jagung dengan indikasi kerusakan akibat bakteri
#    - Bukan jagung / Foto gelap / Tidak jelas

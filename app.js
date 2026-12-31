// Storage Keys (localStorage — tanpa database)
const KEY_USER = "cornscan_user_v2";
const KEY_HISTORY = "cornscan_uv_history_v1";
const KEY_TESTS = "cornscan_tests_t1_t8";
const KEY_ESP_IP = "cornscan_esp_ip";
const KEY_SETTINGS = "cornscan_settings_v1";
const SUPABASE_URL = "https://jnzbtbjkkrgrcvrzviwp.supabase.co";
const SUPABASE_KEY = "sb_publishable_GJ7ixUGXQokHzOcYz_SqPg_7FUHCIgG";

function sbHeaders(extra = {}) {
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function syncHistoryFromBackend() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/scans?select=*&order=id.desc&limit=100`, {
      headers: sbHeaders(),
    });
    if (!res.ok) return;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return;
    const local = getHistory();
    const byKey = new Map(local.map((x) => [`${x.id}|${x.timestamp}`, x]));
    const merged = rows.map((r) => {
      const prev = byKey.get(`${r.sample_id}|${r.timestamp}`);
      return {
        dbId: r.id,
        id: r.sample_id,
        timestamp: r.timestamp,
        operator: r.operator,
        source: r.source,
        areaPct: r.area_pct,
        spots: r.spots,
        intensityMv: r.intensity_mv,
        cvPct: r.cv_pct,
        elisa: r.elisa,
        status: r.status,
        hsv: r.hsv,
        thumb: prev?.thumb ?? null,
      };
    });
    localStorage.setItem(KEY_HISTORY, JSON.stringify(merged.slice(0, 100)));
    renderDashboard();
    renderHistory();
  } catch {
    // Offline — tetap gunakan localStorage
  }
}

const TEST_ITEMS = [
  { id: "T1", title: "T1: Fungsi komponen", desc: "LED, driver, penguat, LCD, tombol & limit switch" },
  { id: "T2", title: "T2: Kebocoran cahaya", desc: "Selisih gelap vs terang ≤ 2% skala penuh (K-01)" },
  { id: "T3", title: "T3: Respons & linearitas", desc: "Larutan kuinin naik monoton, R² ≥ 0,9" },
  { id: "T4", title: "T4: Keterulangan", desc: "10× ukur sampel sama, CV ≤ 5% (K-06)" },
  { id: "T5", title: "T5: Pembedaan sampel", desc: "Bandingkan beberapa sampel jagung independen" },
  { id: "T6", title: "T6: Validasi ELISA", desc: "Korelasi nilai alat vs ELISA (target r ≥ 0,7)" },
  { id: "T7", title: "T7: Pengaman UV", desc: "Tutup dibuka → S1/S2 matikan UV < 100 ms" },
  { id: "T8", title: "T8: Waktu pemeriksaan", desc: "Sampel masuk hingga hasil tampil ≤ 5 menit (K-05)" },
];

// DOM Refs
const loginScreen = document.getElementById("loginScreen");
const appShell = document.getElementById("appShell");
const loginForm = document.getElementById("loginForm");
const btnGuestLogin = document.getElementById("btnGuestLogin");
const btnLogout = document.getElementById("btnLogout");
const headerOperator = document.getElementById("headerOperator");
const welcomeName = document.getElementById("welcomeName");
const welcomeRole = document.getElementById("welcomeRole");
const connBadge = document.getElementById("connBadge");
const espStatusText = document.getElementById("espStatusText");

const videoEl = document.getElementById("videoEl");
const previewImg = document.getElementById("previewImg");
const overlayCanvas = document.getElementById("overlayCanvas");
const workCanvas = document.getElementById("workCanvas");
const scanFrame = document.getElementById("scanFrame");
const emptyState = document.getElementById("emptyState");
const sampleIdInput = document.getElementById("sampleIdInput");
const btnStartCam = document.getElementById("btnStartCam");
const fileInput = document.getElementById("fileInput");
const btnCapture = document.getElementById("btnCapture");
const btnFetchEsp = document.getElementById("btnFetchEsp");
const btnSimScan = document.getElementById("btnSimScan");
const btnQuickSim = document.getElementById("btnQuickSim");
const toggleOverlay = document.getElementById("toggleOverlay");
const sensitivitySlider = document.getElementById("sensitivitySlider");
const threshValue = document.getElementById("threshValue");

const repeatCard = document.getElementById("repeatCard");
const repeatList = document.getElementById("repeatList");
const cvBadge = document.getElementById("cvBadge");
const repMean = document.getElementById("repMean");
const repSd = document.getElementById("repSd");

const resultCard = document.getElementById("resultCard");
const resultStatus = document.getElementById("resultStatus");
const resArea = document.getElementById("resArea");
const resSpots = document.getElementById("resSpots");
const resIntensity = document.getElementById("resIntensity");
const resHsv = document.getElementById("resHsv");
const resultNote = document.getElementById("resultNote");
const btnSaveResult = document.getElementById("btnSaveResult");
const btnResetScan = document.getElementById("btnResetScan");

const historyList = document.getElementById("historyList");
const searchInput = document.getElementById("searchInput");
const filterStatus = document.getElementById("filterStatus");
const elisaStats = document.getElementById("elisaStats");
const btnExportCsv = document.getElementById("btnExportCsv");
const btnPrintReport = document.getElementById("btnPrintReport");
const btnClearHistory = document.getElementById("btnClearHistory");

const espIpInput = document.getElementById("espIpInput");
const btnSaveEspIp = document.getElementById("btnSaveEspIp");
const testChecklist = document.getElementById("testChecklist");
const testProgress = document.getElementById("testProgress");
const espSampleId = document.getElementById("espSampleId");
const espDeltaV = document.getElementById("espDeltaV");
const btnSaveEsp = document.getElementById("btnSaveEsp");

let mediaStream = null;
let currentSource = null;
let lastResult = null;
let currentUser = null;
let aiModel = null;
let aiMeta = null;
let aiModelLoading = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`Gagal memuat script: ${src}`));
    document.head.appendChild(s);
  });
}

async function ensureTfReady() {
  if (typeof tf !== "undefined") return;
  const cdns = [
    "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@1.7.4/dist/tf.min.js",
    "https://unpkg.com/@tensorflow/tfjs@1.7.4/dist/tf.min.js",
  ];
  for (const url of cdns) {
    try {
      await loadScript(url);
      if (typeof tf !== "undefined") return;
    } catch {}
  }
  throw new Error("Library TensorFlow.js gagal dimuat. Periksa koneksi internet lalu refresh.");
}

async function ensureAiModel() {
  if (aiModel && aiMeta) return { model: aiModel, meta: aiMeta };
  if (!aiModelLoading) {
    aiModelLoading = (async () => {
      await ensureTfReady();
      const [metaRes, model] = await Promise.all([
        fetch("./model/metadata.json").then((r) => {
          if (!r.ok) throw new Error("Gagal membaca model/metadata.json");
          return r.json();
        }),
        tf.loadLayersModel("./model/model.json"),
      ]);
      aiMeta = metaRes;
      aiModel = model;
      return { model: aiModel, meta: aiMeta };
    })().catch((err) => {
      aiModelLoading = null;
      throw err;
    });
  }
  return aiModelLoading;
}

async function predictWithAi(canvas) {
  const { model, meta } = await ensureAiModel();
  const size = meta.imageSize || 224;
  const labels = Array.isArray(meta.labels) ? meta.labels : [];

  // Center-crop ke persegi seperti Teachable Machine
  const crop = document.createElement("canvas");
  crop.width = size;
  crop.height = size;
  const cctx = crop.getContext("2d");
  const minSide = Math.min(canvas.width, canvas.height);
  const sx = (canvas.width - minSide) / 2;
  const sy = (canvas.height - minSide) / 2;
  cctx.drawImage(canvas, sx, sy, minSide, minSide, 0, 0, size, size);

  const probs = tf.tidy(() => {
    const img = tf.browser.fromPixels(crop).toFloat();
    const normalized = img.div(127.5).sub(1.0).expandDims(0);
    const out = model.predict(normalized);
    return out.dataSync();
  });

  return labels.map((className, i) => ({
    className,
    probability: Number(probs[i] ?? 0),
  }));
}

function renderAiStatus(msg, isError = false) {
  const box = document.getElementById("aiResultBox");
  const topLabel = document.getElementById("aiTopLabel");
  const bars = document.getElementById("aiBars");
  if (!box || !topLabel || !bars) return;
  box.classList.remove("hidden");
  topLabel.textContent = isError ? "Gagal memuat AI" : "Memproses...";
  bars.innerHTML = `<p style="font-size:12px;color:${isError ? "var(--danger)" : "var(--text-muted)"};">${msg}</p>`;
}

function renderAiResult(preds) {
  const box = document.getElementById("aiResultBox");
  const topLabel = document.getElementById("aiTopLabel");
  const bars = document.getElementById("aiBars");
  if (!box || !topLabel || !bars) return;
  if (!preds || !preds.length) {
    box.classList.add("hidden");
    return;
  }
  const sorted = [...preds].sort((a, b) => b.probability - a.probability);
  const top = sorted[0];
  topLabel.textContent = `${top.className} (${(top.probability * 100).toFixed(1)}%)`;
  bars.innerHTML = sorted
    .map((p) => {
      const pct = (p.probability * 100).toFixed(1);
      const lower = p.className.toLowerCase();
      const cls = lower.includes("jamur") || lower.includes("bakteri") ? (p.probability >= 0.5 ? "danger" : "warn") : "";
      return `
        <div class="ai-bar-row">
          <div class="ai-bar-meta">
            <span>${p.className}</span>
            <strong>${pct}%</strong>
          </div>
          <div class="ai-bar-track">
            <div class="ai-bar-fill ${cls}" style="width: ${pct}%"></div>
          </div>
        </div>
      `;
    })
    .join("");
  box.classList.remove("hidden");
}

// --- AUTH / LOGIN (NO DB) ---
function showApp(user) {
  currentUser = user;
  localStorage.setItem(KEY_USER, JSON.stringify(user));
  loginScreen.classList.add("hidden");
  appShell.classList.remove("hidden");
  headerOperator.textContent = `${user.name} • ${user.role}`;
  welcomeName.textContent = user.name;
  welcomeRole.textContent = user.role;
  renderDashboard();
  renderHistory();
  renderChecklist();
  espIpInput.value = localStorage.getItem(KEY_ESP_IP) || "http://192.168.4.1/data";
}

const registerForm = document.getElementById("registerForm");
const authHeadingTitle = document.getElementById("authHeadingTitle");
const authHeadingDesc = document.getElementById("authHeadingDesc");
const authMessage = document.getElementById("authMessage");
const btnBackToLogin = document.getElementById("btnBackToLogin");
const KEY_LOCAL_USERS = "cornscan_local_users_v1";

function showAuthMsg(text, isOk = false) {
  if (!authMessage) return;
  authMessage.textContent = text;
  authMessage.classList.remove("hidden");
  authMessage.style.background = isOk ? "#e7f4ec" : "#fdebec";
  authMessage.style.color = isOk ? "#164b2c" : "#b42330";
  authMessage.style.borderColor = isOk ? "#b9dfc6" : "#f5c2c7";
}

function hideAuthMsg() {
  authMessage?.classList.add("hidden");
}

function setAuthMode(mode) {
  hideAuthMsg();
  const isReg = mode === "register";
  loginForm.classList.toggle("hidden", isReg);
  registerForm?.classList.toggle("hidden", !isReg);
  if (authHeadingTitle) authHeadingTitle.textContent = isReg ? "Daftar Akun" : "Masuk";
  if (authHeadingDesc) authHeadingDesc.textContent = isReg ? "Buat akun penguji baru" : "Silakan masuk ke akun Anda";
}

function getLocalUsers() {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY_LOCAL_USERS) || "[]");
    if (!arr.find((u) => u.username === "irhan")) {
      arr.push({ username: "irhan", password: "123456", name: "Irhan", role: "Operator / Mahasiswa" });
    }
    return arr;
  } catch {
    return [{ username: "irhan", password: "123456", name: "Irhan", role: "Operator / Mahasiswa" }];
  }
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAuthMsg();
  const username = document.getElementById("loginUsername").value.trim().toLowerCase();
  const password = document.getElementById("loginPin").value;

  if (!username || !password) return showAuthMsg("Isi username dan kata sandi.");

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/users?username=eq.${encodeURIComponent(username)}&select=username,password,name,role&limit=1`,
      { headers: sbHeaders() }
    );
    if (!res.ok) throw new Error("supabase_unavailable");
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return showAuthMsg("Username tidak ditemukan.");
    if (rows[0].password !== password) return showAuthMsg("Kata sandi salah.");
    showApp({ username: rows[0].username, name: rows[0].name, role: rows[0].role });
  } catch {
    // Fallback lokal jika offline / tabel users belum dibuat
    const found = getLocalUsers().find((u) => u.username === username && u.password === password);
    if (!found) return showAuthMsg("Username atau kata sandi salah.");
    showApp({ username: found.username, name: found.name, role: found.role });
  }
});

registerForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideAuthMsg();
  const name = document.getElementById("regName").value.trim();
  const username = document.getElementById("regUsername").value.trim().toLowerCase();
  const password = document.getElementById("regPassword").value;
  const role = document.getElementById("regRole").value.trim() || "Operator / Mahasiswa";

  if (username.length < 3) return showAuthMsg("Username minimal 3 karakter.");
  if (password.length < 4) return showAuthMsg("Kata sandi minimal 4 karakter.");

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/users`, {
      method: "POST",
      headers: sbHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify({ username, password, name: name || username, role }),
    });
    if (res.status === 409) return showAuthMsg("Username sudah terdaftar.");
    if (!res.ok) throw new Error("supabase_unavailable");
    showAuthMsg("Akun berhasil dibuat! Silakan masuk.", true);
    document.getElementById("loginUsername").value = username;
    document.getElementById("loginPin").value = "";
    registerForm.reset();
    setTimeout(() => setAuthMode("login"), 900);
  } catch {
    // Fallback lokal jika offline / tabel users belum dibuat
    const users = getLocalUsers();
    if (users.find((u) => u.username === username)) return showAuthMsg("Username sudah terdaftar.");
    users.push({ username, password, name: name || username, role });
    localStorage.setItem(KEY_LOCAL_USERS, JSON.stringify(users));
    showAuthMsg("Akun berhasil dibuat (lokal)! Silakan masuk.", true);
    document.getElementById("loginUsername").value = username;
    document.getElementById("loginPin").value = "";
    registerForm.reset();
    setTimeout(() => setAuthMode("login"), 900);
  }
});

btnGuestLogin.addEventListener("click", () => {
  showApp({ name: "Penguji Demo", role: "Akun Google (Demo)" });
});

const btnTogglePw = document.getElementById("btnTogglePw");
if (btnTogglePw) {
  btnTogglePw.addEventListener("click", () => {
    const pw = document.getElementById("loginPin");
    pw.type = pw.type === "password" ? "text" : "password";
  });
}

const btnForgot = document.getElementById("btnForgot");
if (btnForgot) {
  btnForgot.addEventListener("click", (e) => {
    e.preventDefault();
    showCornAlert("Akun Default Demo", "Username: irhan\nKata sandi: 123456\n\nAtau buat akun baru lewat tombol Daftar.");
  });
}

const btnSignupDemo = document.getElementById("btnSignupDemo");
if (btnSignupDemo) {
  btnSignupDemo.addEventListener("click", (e) => {
    e.preventDefault();
    setAuthMode("register");
  });
}

btnBackToLogin?.addEventListener("click", (e) => {
  e.preventDefault();
  setAuthMode("login");
});

const cornLoader = document.getElementById("cornLoader");
const cornLoaderText = document.getElementById("cornLoaderText");
const cornModal = document.getElementById("cornModal");
const cornModalBackdrop = document.getElementById("cornModalBackdrop");
const cornModalTitle = document.getElementById("cornModalTitle");
const cornModalDesc = document.getElementById("cornModalDesc");
const cornModalCancel = document.getElementById("cornModalCancel");
const cornModalConfirm = document.getElementById("cornModalConfirm");

function showCornLoader(msg = "Memuat CornScan UV...") {
  if (cornLoaderText) cornLoaderText.textContent = msg;
  cornLoader?.classList.remove("hidden");
}

function hideCornLoader() {
  cornLoader?.classList.add("hidden");
}

function showCornConfirm({ title, desc, confirmText = "Ya, Lanjutkan", onConfirm }) {
  if (!cornModal) {
    if (confirm(title)) onConfirm?.();
    return;
  }
  if (cornModalCancel) cornModalCancel.style.display = "";
  const actionsEl = cornModal.querySelector(".corn-modal-actions");
  if (actionsEl) actionsEl.style.gridTemplateColumns = "1fr 1fr";
  if (cornModalTitle) cornModalTitle.textContent = title;
  if (cornModalDesc) cornModalDesc.textContent = desc;
  if (cornModalConfirm) cornModalConfirm.textContent = confirmText;
  cornModal.classList.remove("hidden");

  const close = () => {
    cornModal.classList.add("hidden");
    cornModalCancel?.removeEventListener("click", onCancel);
    cornModalBackdrop?.removeEventListener("click", onCancel);
    cornModalConfirm?.removeEventListener("click", onOk);
  };
  const onCancel = () => close();
  const onOk = () => {
    close();
    onConfirm?.();
  };
  cornModalCancel?.addEventListener("click", onCancel);
  cornModalBackdrop?.addEventListener("click", onCancel);
  cornModalConfirm?.addEventListener("click", onOk);
}

function showCornAlert(title, desc = "", buttonText = "OK") {
  if (!cornModal) {
    alert(desc ? `${title}\n\n${desc}` : title);
    return;
  }
  if (cornModalCancel) cornModalCancel.style.display = "none";
  const actionsEl = cornModal.querySelector(".corn-modal-actions");
  if (actionsEl) actionsEl.style.gridTemplateColumns = "1fr";
  if (cornModalTitle) cornModalTitle.textContent = title;
  if (cornModalDesc) cornModalDesc.textContent = desc || "";
  if (cornModalConfirm) cornModalConfirm.textContent = buttonText;
  cornModal.classList.remove("hidden");

  const close = () => {
    cornModal.classList.add("hidden");
    cornModalBackdrop?.removeEventListener("click", close);
    cornModalConfirm?.removeEventListener("click", close);
  };
  cornModalBackdrop?.addEventListener("click", close);
  cornModalConfirm?.addEventListener("click", close);
}

function handleLogout() {
  showCornConfirm({
    title: "Keluar & Ganti Operator?",
    desc: "Anda akan kembali ke halaman login untuk berganti akun operator.",
    confirmText: "Ya, Keluar",
    onConfirm: () => {
      showCornLoader("Mengganti operator...");
      setTimeout(() => {
        localStorage.removeItem(KEY_USER);
        stopCamera();
        appShell.classList.add("hidden");
        loginScreen.classList.remove("hidden");
        hideCornLoader();
      }, 450);
    },
  });
}

btnLogout?.addEventListener("click", handleLogout);

// Auto restore session if present
try {
  const savedUser = JSON.parse(localStorage.getItem(KEY_USER) || "null");
  if (savedUser?.name) showApp(savedUser);
} catch {}

// --- NAVIGATION ---
function switchTab(tabId) {
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === tabId));
  if (tabId === "tab-home") renderDashboard();
  if (tabId === "tab-history") renderHistory();
  if (tabId === "tab-guide") renderChecklist();
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

document.querySelectorAll("[data-goto]").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.goto));
});

// --- DASHBOARD ---
function renderDashboard() {
  const list = getHistory();
  const total = list.length;
  const low = list.filter((i) => i.status === "RENDAH").length;
  const mid = list.filter((i) => i.status === "SEDANG").length;
  const high = list.filter((i) => i.status === "TINGGI").length;
  const elisaCount = list.filter((i) => i.elisa !== undefined && i.elisa !== null && i.elisa !== "").length;
  const avgMv = total > 0 ? list.reduce((a, b) => a + Number(b.intensityMv || 0), 0) / total : 0;

  document.getElementById("statTotal").textContent = total;
  document.getElementById("statAvgMv").innerHTML = `${avgMv.toFixed(0)} <small>mV</small>`;
  document.getElementById("statHigh").textContent = high;
  document.getElementById("statElisa").textContent = elisaCount;

  const pct = (n) => (total > 0 ? `${((n / total) * 100).toFixed(0)}%` : "0%");
  document.getElementById("barLow").style.width = pct(low);
  document.getElementById("barMid").style.width = pct(mid);
  document.getElementById("barHigh").style.width = pct(high);
  document.getElementById("cntLow").textContent = low;
  document.getElementById("cntMid").textContent = mid;
  document.getElementById("cntHigh").textContent = high;
  renderIntensityChart(list);
}

function isDemoSource(source) {
  const s = String(source || "").toLowerCase();
  return s.includes("simulasi") || s.includes("demo");
}

function renderIntensityChart(list) {
  const canvas = document.getElementById("intensityChart");
  const empty = document.getElementById("chartEmpty");
  const summary = document.getElementById("chartSummary");
  if (!canvas) return;
  const recent = list.slice(0, 10).reverse();
  if (summary) summary.textContent = `${recent.length} sampel terbaru`;
  if (!recent.length) {
    canvas.classList.add("hidden");
    empty?.classList.remove("hidden");
    return;
  }
  canvas.classList.remove("hidden");
  empty?.classList.add("hidden");

  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth || 360;
  const cssH = 165;
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const textCol = isDark ? "#93a4b8" : "#5f7065";
  const gridCol = isDark ? "#2a3444" : "#dde3da";

  const padL = 36, padR = 10, padT = 18, padB = 28;
  const plotW = cssW - padL - padR;
  const plotH = cssH - padT - padB;
  const maxVal = Math.max(500, ...recent.map((r) => Number(r.intensityMv || 0)));

  ctx.strokeStyle = gridCol;
  ctx.lineWidth = 1;
  ctx.font = "10px sans-serif";
  ctx.fillStyle = textCol;
  [0, 0.5, 1].forEach((f) => {
    const y = padT + plotH * (1 - f);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(cssW - padR, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(maxVal * f)}`, 2, y + 3);
  });

  const step = plotW / recent.length;
  const barW = Math.min(26, step * 0.58);
  recent.forEach((item, i) => {
    const mv = Number(item.intensityMv || 0);
    const h = Math.max(3, (mv / maxVal) * plotH);
    const x = padL + i * step + (step - barW) / 2;
    const y = padT + plotH - h;
    ctx.fillStyle = item.status === "TINGGI" ? "#d13844" : item.status === "SEDANG" ? "#d48a10" : "#2e854e";
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, barW, h, [4, 4, 0, 0]) : ctx.rect(x, y, barW, h);
    ctx.fill();

    ctx.fillStyle = textCol;
    ctx.textAlign = "center";
    ctx.fillText(`${Math.round(mv)}`, x + barW / 2, y - 4);
    const lbl = String(item.id || "").slice(-6);
    ctx.fillText(lbl, x + barW / 2, cssH - 8);
  });
}

// --- SENSITIVITY ---
const sensLabels = { 1: "Sangat Rendah", 2: "Rendah", 3: "Sedang", 4: "Tinggi", 5: "Sangat Tinggi" };
sensitivitySlider.addEventListener("input", () => {
  threshValue.textContent = sensLabels[sensitivitySlider.value];
});

// --- CAMERA ---
btnStartCam.addEventListener("click", async () => {
  if (mediaStream) {
    stopCamera();
    return;
  }
  try {
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    videoEl.srcObject = mediaStream;
    videoEl.style.display = "block";
    previewImg.style.display = "none";
    emptyState.style.display = "none";
    scanFrame.classList.add("visible");
    clearOverlay();
    currentSource = "camera";
    btnCapture.disabled = false;
    btnStartCam.innerHTML = "<span>⏹</span> Tutup";
  } catch {
    showCornAlert("Kamera Tidak Dapat Diakses", "Gunakan tombol 'Upload Foto' untuk memilih gambar jagung.");
  }
});

function stopCamera() {
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
  videoEl.style.display = "none";
  btnStartCam.innerHTML = "<span>📷</span> Kamera";
  if (currentSource === "camera") {
    currentSource = null;
    btnCapture.disabled = true;
    scanFrame.classList.remove("visible");
    emptyState.style.display = "flex";
  }
}

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  stopCamera();
  const reader = new FileReader();
  reader.onload = (ev) => {
    previewImg.onload = () => {
      previewImg.style.display = "block";
      videoEl.style.display = "none";
      emptyState.style.display = "none";
      scanFrame.classList.add("visible");
      clearOverlay();
      currentSource = "image";
      btnCapture.disabled = false;
    };
    previewImg.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

toggleOverlay.addEventListener("change", () => {
  overlayCanvas.style.opacity = toggleOverlay.checked ? "1" : "0";
});

function clearOverlay() {
  overlayCanvas.getContext("2d").clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
}

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return [h, max === 0 ? 0 : d / max, max];
}

// --- ANALYZE BGYF + AI ---
btnCapture.addEventListener("click", async () => {
  if (!currentSource) return;
  const srcW = currentSource === "camera" ? videoEl.videoWidth : previewImg.naturalWidth;
  const srcH = currentSource === "camera" ? videoEl.videoHeight : previewImg.naturalHeight;
  if (!srcW || !srcH) return;

  const scale = Math.min(1, 320 / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  workCanvas.width = w; workCanvas.height = h;
  const wctx = workCanvas.getContext("2d");

  if (currentSource === "camera") {
    wctx.drawImage(videoEl, 0, 0, w, h);
    previewImg.src = workCanvas.toDataURL("image/jpeg", 0.85);
    previewImg.style.display = "block";
    videoEl.style.display = "none";
  } else {
    wctx.drawImage(previewImg, 0, 0, w, h);
  }

  const data = wctx.getImageData(0, 0, w, h).data;

  // --- VALIDASI KUALITAS FOTO (TOLAK FOTO GELAP / POLOS) ---
  let lumSum = 0;
  let lumSqSum = 0;
  const totalPixels = w * h;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    lumSum += lum;
    lumSqSum += lum * lum;
  }
  const avgLum = totalPixels > 0 ? lumSum / totalPixels : 0;
  const variance = totalPixels > 0 ? Math.max(0, lumSqSum / totalPixels - avgLum * avgLum) : 0;
  const contrast = Math.sqrt(variance);

  if (avgLum < 55) {
    clearOverlay();
    resultCard.classList.add("hidden");
    repeatCard.classList.add("hidden");
    showCornAlert(
      "Foto Terlalu Gelap",
      `Kecerahan foto hanya ${avgLum.toFixed(0)}/255 (terlalu redup untuk dianalisis AI). Nyalakan pencahayaan / UV 365 nm dan arahkan kamera tepat ke sampel jagung.`
    );
    return;
  }
  if (contrast < 18) {
    clearOverlay();
    resultCard.classList.add("hidden");
    repeatCard.classList.add("hidden");
    showCornAlert(
      "Foto Tidak Jelas",
      `Gambar terlihat polos, blur, atau kamera tertutup (kontras ${contrast.toFixed(0)}). Pastikan biji jagung terlihat jelas di dalam kotak scan.`
    );
    return;
  }

  overlayCanvas.width = w; overlayCanvas.height = h;
  const octx = overlayCanvas.getContext("2d");
  const overlayData = octx.createImageData(w, h);
  const odata = overlayData.data;

  const level = Number(sensitivitySlider.value);
  const sMin = 0.28 - (level - 3) * 0.05;
  const vMin = 0.55 - (level - 3) * 0.07;
  const hMin = 42 - (level - 3) * 3;
  const hMax = 135 + (level - 3) * 5;

  const x0 = Math.floor(w * 0.14), x1 = Math.ceil(w * 0.86);
  const y0 = Math.floor(h * 0.14), y1 = Math.ceil(h * 0.86);

  const mask = new Uint8Array(w * h);
  let totalRoi = 0, bgyfCount = 0, sumH = 0, sumS = 0, sumV = 0, sumF = 0;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = y * w + x, p = idx * 4;
      const [hv, sv, vv] = rgbToHsv(data[p], data[p + 1], data[p + 2]);
      totalRoi++; sumH += hv; sumS += sv; sumV += vv;
      if (hv >= hMin && hv <= hMax && sv >= sMin && vv >= vMin && data[p + 1] >= data[p + 2] * 1.1) {
        mask[idx] = 1; bgyfCount++; sumF += vv * sv;
        odata[p] = 56; odata[p + 1] = 255; odata[p + 2] = 123; odata[p + 3] = 150;
      }
    }
  }
  octx.putImageData(overlayData, 0, 0);
  overlayCanvas.style.opacity = toggleOverlay.checked ? "1" : "0";

  // Count spots
  const visited = new Uint8Array(w * h);
  let spots = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const start = y * w + x;
      if (mask[start] === 1 && !visited[start]) {
        const stack = [start]; visited[start] = 1; let size = 0;
        while (stack.length) {
          const cur = stack.pop(); size++;
          const cx = cur % w, cy = (cur - cx) / w;
          for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
            if (nx >= x0 && nx < x1 && ny >= y0 && ny < y1) {
              const ni = ny * w + nx;
              if (mask[ni] === 1 && !visited[ni]) { visited[ni] = 1; stack.push(ni); }
            }
          }
        }
        if (size >= 6) spots++;
      }
    }
  }

  const areaPct = totalRoi > 0 ? (bgyfCount / totalRoi) * 100 : 0;
  const intensityMv = totalRoi > 0 ? Math.min(3300, (sumF / totalRoi) * 3300) : 0;
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = w; thumbCanvas.height = h;
  const tctx = thumbCanvas.getContext("2d");
  tctx.drawImage(workCanvas, 0, 0); tctx.drawImage(overlayCanvas, 0, 0);

  const status = areaPct >= 5 || spots >= 12 ? "TINGGI" : areaPct >= 1.2 || spots >= 4 ? "SEDANG" : "RENDAH";
  repeatCard.classList.add("hidden");

  let aiPredictions = null;
  let aiError = null;
  const origBtnHtml = btnCapture.innerHTML;
  btnCapture.disabled = true;
  btnCapture.innerHTML = "<span>⏳</span> Menganalisis AI...";
  renderAiStatus("Memuat model AI dan menganalisis gambar jagung...");
  showCornLoader("Menganalisis gambar jagung dengan AI...");
  try {
    aiPredictions = await predictWithAi(workCanvas);
  } catch (err) {
    aiPredictions = null;
    aiError = err?.message || String(err);
    console.error("AI error:", err);
  } finally {
    hideCornLoader();
    btnCapture.disabled = false;
    btnCapture.innerHTML = origBtnHtml;
  }

  if (aiPredictions && aiPredictions.length) {
    latestAiPredictions = aiPredictions;
    renderAiResult(aiPredictions);
    updateEspAiDisplay(latestEspPayload?.delta_v ?? intensityMv);
  } else {
    renderAiStatus(aiError || "Model AI tidak mengembalikan hasil.", true);
  }
  const topAi = aiPredictions ? [...aiPredictions].sort((a, b) => b.probability - a.probability)[0] : null;
  if (topAi && topAi.probability < 0.65) {
    clearOverlay();
    resultCard.classList.add("hidden");
    repeatCard.classList.add("hidden");
    showCornAlert(
      "Hasil AI Kurang Yakin",
      "Pastikan objek di dalam kotak scan adalah jagung dengan pencahayaan jelas (bukan benda lain atau foto blur)."
    );
    return;
  }
  showResult({
    id: sampleIdInput.value.trim() || `JGG-${Date.now().toString().slice(-4)}`,
    timestamp: new Date().toISOString(),
    operator: currentUser?.name || "Tamu",
    source: topAi ? `${currentSource === "camera" ? "Kamera HP" : "Upload Foto"} • AI` : currentSource === "camera" ? "Kamera HP" : "Upload Foto",
    areaPct: Number(areaPct.toFixed(2)),
    spots,
    intensityMv: Number(intensityMv.toFixed(1)),
    status,
    hsv: `${(sumH / totalRoi).toFixed(0)}° / ${((sumS / totalRoi) * 100).toFixed(0)}% / ${((sumV / totalRoi) * 100).toFixed(0)}%`,
    thumb: thumbCanvas.toDataURL("image/jpeg", 0.7),
  });
  if (topAi) {
    resultNote.textContent = `Deteksi AI: ${topAi.className} (${(topAi.probability * 100).toFixed(1)}%). ${resultNote.textContent}`;
  }
});

// --- SIMULATE ESP32 3x MEASUREMENT ---
function runEspSimulation() {
  switchTab("tab-scan");
  const base = 80 + Math.random() * 520;
  const readings = [0, 1, 2].map(() => Number((base + (Math.random() - 0.5) * base * 0.06).toFixed(1)));
  showRepeatAndResult(readings, "Simulasi ESP32 (3×)");
}

btnSimScan.addEventListener("click", runEspSimulation);
btnQuickSim.addEventListener("click", runEspSimulation);

btnFetchEsp.addEventListener("click", async () => {
  const url = localStorage.getItem(KEY_ESP_IP) || "http://192.168.4.1/data";
  try {
    const res = await fetch(url);
    const json = await res.json();
    connBadge.className = "badge-conn online";
    connBadge.textContent = "TERHUBUNG";
    espStatusText.textContent = "Terhubung";
    const dv = Number(json.delta_v ?? 0);
    const readings = Array.isArray(json.ulangan) ? json.ulangan : [dv, dv, dv];
    showRepeatAndResult(readings, "ESP32 Wi-Fi");
  } catch {
    connBadge.className = "badge-conn offline";
    connBadge.textContent = "OFFLINE";
    espStatusText.textContent = "Gagal terhubung";
    showCornAlert("Gagal Terhubung ke ESP32", `Tidak dapat terhubung ke ${url}. Pastikan HP terhubung ke Wi-Fi ESP32 atau gunakan tombol 'Demo ESP32 (3×)'.`);
  }
});

function showRepeatAndResult(readings, sourceName) {
  const mean = readings.reduce((a, b) => a + b, 0) / readings.length;
  const variance = readings.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / readings.length;
  const sd = Math.sqrt(variance);
  const cv = mean > 0 ? (sd / mean) * 100 : 0;

  repeatCard.classList.remove("hidden");
  repeatList.innerHTML = readings
    .map((v, i) => `<div class="rep-box"><small>Ulangan ${i + 1}</small><strong>${v.toFixed(1)} mV</strong></div>`)
    .join("");
  repMean.textContent = `${mean.toFixed(1)} mV`;
  repSd.textContent = `${sd.toFixed(1)} mV`;
  cvBadge.textContent = `CV: ${cv.toFixed(1)}% ${cv <= 5 ? "✓" : "⚠"}`;
  cvBadge.className = `status-pill ${cv <= 5 ? "status-low" : "status-mid"}`;

  const status = mean >= 450 ? "TINGGI" : mean >= 180 ? "SEDANG" : "RENDAH";
  showResult({
    id: sampleIdInput.value.trim() || `JGG-${Date.now().toString().slice(-4)}`,
    timestamp: new Date().toISOString(),
    operator: currentUser?.name || "Tamu",
    source: sourceName,
    areaPct: null,
    spots: null,
    intensityMv: Number(mean.toFixed(1)),
    cvPct: Number(cv.toFixed(1)),
    status,
    hsv: "—",
    thumb: null,
  });
}

function saveResultToHistory(res) {
  const list = getHistory();
  list.unshift(res);
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list.slice(0, 100)));
  const m = sampleIdInput.value.match(/^(.*?)(\d+)$/);
  if (m) sampleIdInput.value = `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, "0")}`;
  btnSaveResult.disabled = true;
  renderDashboard();

  // Sinkronkan ke Supabase
  fetch(`${SUPABASE_URL}/rest/v1/scans`, {
    method: "POST",
    headers: sbHeaders({ Prefer: "return=representation" }),
    body: JSON.stringify({
      sample_id: res.id,
      timestamp: res.timestamp,
      operator: res.operator || "Tamu",
      source: res.source || "Web App",
      area_pct: res.areaPct,
      spots: res.spots,
      intensity_mv: res.intensityMv,
      cv_pct: res.cvPct ?? null,
      elisa: res.elisa ?? null,
      status: res.status || "RENDAH",
      hsv: res.hsv || "—",
    }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((rows) => {
      const inserted = Array.isArray(rows) ? rows[0] : rows;
      if (inserted?.id) {
        const cur = getHistory();
        const found = cur.find((x) => x.id === res.id && x.timestamp === res.timestamp);
        if (found) {
          found.dbId = inserted.id;
          localStorage.setItem(KEY_HISTORY, JSON.stringify(cur));
        }
      }
    })
    .catch(() => {});
}

function buildCategoryReason(res) {
  if (res.areaPct !== null && res.areaPct !== undefined) {
    if (res.status === "TINGGI") {
      return `Alasan kategori TINGGI: luas area pendaran BGYF ${res.areaPct}% (batas ≥ 5%) atau jumlah titik pendaran ${res.spots} titik (batas ≥ 12 titik).`;
    }
    if (res.status === "SEDANG") {
      return `Alasan kategori SEDANG: luas area pendaran BGYF ${res.areaPct}% (rentang 1,2%–4,9%) atau jumlah titik ${res.spots} titik (rentang 4–11 titik).`;
    }
    return `Alasan kategori RENDAH: luas area pendaran BGYF ${res.areaPct}% (< 1,2%) dan jumlah titik pendaran ${res.spots} titik (< 4 titik).`;
  }
  const mv = Number(res.intensityMv || 0);
  if (res.status === "TINGGI") return `Alasan kategori TINGGI: rerata intensitas ΔV terukur ${mv} mV (ambang batas ≥ 450 mV).`;
  if (res.status === "SEDANG") return `Alasan kategori SEDANG: rerata intensitas ΔV terukur ${mv} mV (rentang 180–449 mV).`;
  return `Alasan kategori RENDAH: rerata intensitas ΔV terukur ${mv} mV (di bawah ambang 180 mV).`;
}

function showResult(res) {
  lastResult = res;
  resultCard.classList.remove("hidden");
  btnSaveResult.disabled = false;
  const sc = res.status === "TINGGI" ? "status-high" : res.status === "SEDANG" ? "status-mid" : "status-low";
  resultStatus.textContent = res.status;
  resultStatus.className = `status-pill ${sc}`;

  const demo = isDemoSource(res.source);
  const sourceBadge = document.getElementById("resultSourceBadge");
  if (sourceBadge) {
    sourceBadge.textContent = demo ? "DEMO / SIMULASI" : "REAL DEVICE";
    sourceBadge.className = `source-badge ${demo ? "demo" : "real"}`;
  }

  const resultMeta = document.getElementById("resultMeta");
  if (resultMeta) {
    const dt = new Date(res.timestamp).toLocaleString("id-ID", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    resultMeta.innerHTML = `<span>ID: <strong>${res.id}</strong></span><span>Operator: <strong>${res.operator || "Tamu"}</strong></span><span>Waktu: <strong>${dt}</strong></span>`;
  }

  resArea.textContent = res.areaPct !== null && res.areaPct !== undefined ? `${res.areaPct}%` : "—";
  resSpots.textContent = res.spots !== null && res.spots !== undefined ? `${res.spots}` : "—";
  resIntensity.textContent = `${res.intensityMv} mV`;
  const resCv = document.getElementById("resCv");
  if (resCv) resCv.textContent = res.cvPct !== null && res.cvPct !== undefined ? `${res.cvPct}%` : "—";
  resHsv.textContent = res.hsv || "—";
  const resMode = document.getElementById("resMode");
  if (resMode) resMode.textContent = res.source || "—";

  const resultReason = document.getElementById("resultReason");
  if (resultReason) resultReason.textContent = buildCategoryReason(res);

  resultNote.textContent =
    res.status === "TINGGI"
      ? "Indikasi fluoresensi tinggi. Pisahkan sampel dan lanjutkan uji konfirmasi ELISA di laboratorium."
      : res.status === "SEDANG"
      ? "Indikasi sedang. Ulangi pengukuran di kotak gelap dan catat untuk pembandingan ELISA."
      : "Indikasi rendah. Tetap lakukan verifikasi laboratorium jika diperlukan untuk pakan ternak.";
  if (getSettings().autoSave) {
    saveResultToHistory(res);
  }
  resultCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

btnSaveResult.addEventListener("click", () => {
  if (!lastResult) return;
  saveResultToHistory(lastResult);
  showCornAlert("Berhasil Disimpan", `Hasil ${lastResult.id} tersimpan ke Riwayat!`);
});

btnResetScan.addEventListener("click", () => {
  resultCard.classList.add("hidden");
  repeatCard.classList.add("hidden");
  clearOverlay();
  if (mediaStream) { videoEl.style.display = "block"; previewImg.style.display = "none"; }
});

// --- HISTORY & ELISA CORRELATION ---
function getHistory() {
  try { return JSON.parse(localStorage.getItem(KEY_HISTORY) || "[]"); }
  catch { return []; }
}

function calcPearson(pairs) {
  const n = pairs.length;
  if (n < 2) return null;
  const xs = pairs.map((p) => p[0]), ys = pairs.map((p) => p[1]);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  if (dx === 0 || dy === 0) return null;
  const r = num / Math.sqrt(dx * dy);
  return { r, r2: r * r };
}

function renderHistory() {
  const list = getHistory();
  const pairs = list
    .filter((i) => i.elisa !== undefined && i.elisa !== null && i.elisa !== "")
    .map((i) => [Number(i.intensityMv), Number(i.elisa)]);
  const corr = calcPearson(pairs);
  elisaStats.textContent = corr ? `r = ${corr.r.toFixed(2)} | R² = ${corr.r2.toFixed(2)}` : `r = — | R² = — (${pairs.length} data)`;

  const testState = JSON.parse(localStorage.getItem(KEY_TESTS) || "{}");
  const t3Done = !!testState.T3;
  const calibPill = document.getElementById("calibStatusPill");
  const calibSummary = document.getElementById("calibSummary");
  if (calibSummary) {
    calibSummary.textContent = `Kalibrasi T3: ${t3Done ? "Selesai" : "Belum"} • Uji ELISA: ${pairs.length}`;
  }
  if (calibPill) {
    if (corr && corr.r >= 0.7) {
      calibPill.textContent = "Tervalidasi ELISA ✓";
      calibPill.className = "status-pill status-low";
    } else if (pairs.length >= 2) {
      calibPill.textContent = "Perlu Kalibrasi Ulang";
      calibPill.className = "status-pill status-mid";
    } else {
      calibPill.textContent = "Belum Tervalidasi";
      calibPill.className = "status-pill";
    }
  }

  const q = searchInput.value.trim().toLowerCase();
  const f = filterStatus.value;
  const filtered = list.filter((i) => {
    const matchText = !q || i.id.toLowerCase().includes(q) || (i.operator || "").toLowerCase().includes(q);
    const matchStatus = f === "ALL" || i.status === f;
    return matchText && matchStatus;
  });

  if (!filtered.length) {
    historyList.innerHTML = `<p class="muted-center">Tidak ada data sesuai filter.</p>`;
    return;
  }

  historyList.innerHTML = filtered
    .map((item) => {
      const idx = list.indexOf(item);
      const sc = item.status === "TINGGI" ? "status-high" : item.status === "SEDANG" ? "status-mid" : "status-low";
      const dateStr = new Date(item.timestamp).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
      const thumb = item.thumb ? `<img class="history-thumb" src="${item.thumb}" alt="${item.id}" />` : `<div class="history-thumb">⚡</div>`;
      const demo = isDemoSource(item.source);
      const metricsLine = [
        `${item.intensityMv} mV`,
        item.cvPct !== null && item.cvPct !== undefined ? `CV ${item.cvPct}%` : null,
        item.areaPct !== null && item.areaPct !== undefined ? `BGYF ${item.areaPct}%` : null,
        item.spots !== null && item.spots !== undefined ? `${item.spots} titik` : null,
      ].filter(Boolean).join(" • ");
      return `
        <div class="history-item">
          <div class="history-main">
            ${thumb}
            <div class="history-info">
              <div class="history-top">
                <span class="history-id">${item.id}</span>
                <div class="result-badges">
                  <span class="source-badge ${demo ? "demo" : "real"}">${demo ? "DEMO" : "REAL"}</span>
                  <span class="status-pill ${sc}">${item.status}</span>
                </div>
              </div>
              <div class="history-meta">
                ${metricsLine}<br/>
                ${item.source} • Op: ${item.operator || "—"} • ${dateStr}
              </div>
            </div>
          </div>
          <div class="elisa-row">
            <label>ELISA (µg/kg):</label>
            <input type="number" step="0.1" value="${item.elisa ?? ""}" placeholder="Hasil lab" data-idx="${idx}" class="elisa-input" />
            <button class="btn btn-sm btn-secondary save-elisa-btn" data-idx="${idx}">Simpan</button>
            <button type="button" class="btn btn-sm btn-danger delete-item-btn" data-idx="${idx}" title="Hapus sampel ini">🗑️</button>
          </div>
        </div>
      `;
    })
    .join("");

  document.querySelectorAll(".save-elisa-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.idx);
      const input = document.querySelector(`.elisa-input[data-idx="${i}"]`);
      const all = getHistory();
      all[i].elisa = input.value === "" ? null : Number(input.value);
      localStorage.setItem(KEY_HISTORY, JSON.stringify(all));
      if (all[i].dbId) {
        fetch(`${SUPABASE_URL}/rest/v1/scans?id=eq.${all[i].dbId}`, {
          method: "PATCH",
          headers: sbHeaders(),
          body: JSON.stringify({ elisa: all[i].elisa }),
        }).catch(() => {});
      }
      renderHistory();
      renderDashboard();
    });
  });

  document.querySelectorAll(".delete-item-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.idx);
      const all = getHistory();
      const target = all[i];
      if (!target) return;
      showCornConfirm({
        title: `Hapus ${target.id}?`,
        desc: `Data pengukuran ${target.id} (${target.intensityMv} mV • ${target.status}) akan dihapus dari riwayat.`,
        confirmText: "Ya, Hapus",
        onConfirm: () => {
          all.splice(i, 1);
          localStorage.setItem(KEY_HISTORY, JSON.stringify(all));
          if (target.dbId) {
            fetch(`${SUPABASE_URL}/rest/v1/scans?id=eq.${target.dbId}`, {
              method: "DELETE",
              headers: sbHeaders(),
            }).catch(() => {});
          }
          renderHistory();
          renderDashboard();
          showCornAlert("Data Dihapus", `Sampel ${target.id} berhasil dihapus dari riwayat.`);
        },
      });
    });
  });
}

searchInput.addEventListener("input", renderHistory);
filterStatus.addEventListener("change", renderHistory);

btnExportCsv.addEventListener("click", () => {
  const list = getHistory();
  if (!list.length) return showCornAlert("Belum Ada Data", "Belum ada riwayat pengukuran untuk diekspor.");
  const header = "ID_Sampel,Waktu,Operator,Sumber,Luas_BGYF_Pct,Jumlah_Titik,Intensitas_mV,ELISA_ug_kg,Status\n";
  const rows = list
    .map((r) => `"${r.id}","${r.timestamp}","${r.operator || ""}","${r.source}",${r.areaPct ?? ""},${r.spots ?? ""},${r.intensityMv},${r.elisa ?? ""},"${r.status}"`)
    .join("\n");
  const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `cornscan_uv_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
});

btnPrintReport.addEventListener("click", () => {
  const list = getHistory();
  const reportEl = document.getElementById("printReportArea");
  if (!reportEl) return window.print();

  const pairs = list
    .filter((i) => i.elisa !== undefined && i.elisa !== null && i.elisa !== "")
    .map((i) => [Number(i.intensityMv), Number(i.elisa)]);
  const corr = calcPearson(pairs);
  const testState = JSON.parse(localStorage.getItem(KEY_TESTS) || "{}");
  const nowStr = new Date().toLocaleString("id-ID", {
    day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const highCount = list.filter((x) => x.status === "TINGGI").length;
  const rowsHtml = list.length
    ? list.map((r) => {
        const dt = new Date(r.timestamp).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
        const modeTag = isDemoSource(r.source) ? "DEMO" : "REAL DEVICE";
        return `
          <tr>
            <td><strong>${r.id}</strong></td>
            <td>${dt}</td>
            <td>${r.operator || "—"}</td>
            <td>${modeTag}<br/><small>${r.source || "—"}</small></td>
            <td>${r.intensityMv ?? "—"} mV</td>
            <td>${r.cvPct !== null && r.cvPct !== undefined ? `${r.cvPct}%` : "—"}</td>
            <td>${r.areaPct !== null && r.areaPct !== undefined ? `${r.areaPct}%` : "—"}</td>
            <td>${r.spots !== null && r.spots !== undefined ? r.spots : "—"}</td>
            <td>${r.elisa !== null && r.elisa !== undefined && r.elisa !== "" ? `${r.elisa} µg/kg` : "—"}</td>
            <td><strong>${r.status}</strong></td>
          </tr>
        `;
      }).join("")
    : `<tr><td colspan="10" style="text-align:center;">Belum ada data pengukuran.</td></tr>`;

  reportEl.innerHTML = `
    <div class="rep-doc-head">
      <div>
        <h1>CornScan UV — Laporan Pemeriksaan Skrining Awal</h1>
        <p style="font-size:11.5px;color:#555;">Deteksi Fluoresensi BGYF, AI, &amp; Sensor ESP32</p>
      </div>
      <div class="rep-doc-meta">
        <div>Tanggal Cetak: <strong>${nowStr}</strong></div>
        <div>Operator: <strong>${currentUser?.name || "Tamu"}</strong> (${currentUser?.role || "—"})</div>
      </div>
    </div>
    <div class="rep-doc-summary">
      <div class="rep-doc-box">Total Sampel<strong>${list.length}</strong></div>
      <div class="rep-doc-box">Indikasi Tinggi<strong>${highCount}</strong></div>
      <div class="rep-doc-box">Kalibrasi T3<strong>${testState.T3 ? "Selesai" : "Belum"}</strong></div>
      <div class="rep-doc-box">Validasi ELISA<strong>${corr ? `r = ${corr.r.toFixed(2)}` : `${pairs.length} data`}</strong></div>
    </div>
    <table class="rep-doc-table">
      <thead>
        <tr>
          <th>ID Sampel</th>
          <th>Tanggal &amp; Waktu</th>
          <th>Operator</th>
          <th>Mode / Sumber</th>
          <th>ΔV</th>
          <th>CV</th>
          <th>Luas BGYF</th>
          <th>Titik</th>
          <th>ELISA</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="rep-doc-warn">
      <strong>Peringatan Keamanan:</strong> Hasil pada laporan ini merupakan skrining awal respons fluoresensi BGYF dan klasifikasi visual AI, <strong>bukan pengukuran kadar aflatoksin pasti (µg/kg)</strong>. Sampel berisiko harus dikonfirmasi dengan uji laboratorium resmi (ELISA/HPLC) sebelum keputusan konsumsi atau pakan.
    </div>
  `;
  window.print();
});

btnClearHistory.addEventListener("click", () => {
  showCornConfirm({
    title: "Hapus Semua Riwayat?",
    desc: "Seluruh data pengukuran yang tersimpan akan dihapus permanen.",
    confirmText: "Ya, Hapus",
    onConfirm: () => {
      localStorage.removeItem(KEY_HISTORY);
      renderHistory();
      renderDashboard();
      showCornAlert("Riwayat Dihapus", "Semua riwayat pengukuran telah dibersihkan.");
    },
  });
});

// --- GUIDE / ESP IP / CHECKLIST T1-T8 ---
btnSaveEspIp.addEventListener("click", () => {
  localStorage.setItem(KEY_ESP_IP, espIpInput.value.trim());
  showCornAlert("IP Disimpan", "Alamat IP ESP32 berhasil disimpan.");
});

btnSaveEsp.addEventListener("click", () => {
  const id = espSampleId.value.trim();
  const dv = parseFloat(espDeltaV.value);
  if (!id || Number.isNaN(dv)) return showCornAlert("Data Belum Lengkap", "Isi ID Sampel dan ΔV (mV) terlebih dahulu.");
  const list = getHistory();
  list.unshift({
    id, timestamp: new Date().toISOString(), operator: currentUser?.name || "Tamu",
    source: "Input Manual ESP32", areaPct: null, spots: null, intensityMv: dv,
    status: dv >= 450 ? "TINGGI" : dv >= 180 ? "SEDANG" : "RENDAH", thumb: null,
  });
  localStorage.setItem(KEY_HISTORY, JSON.stringify(list));
  espSampleId.value = ""; espDeltaV.value = "";
  renderDashboard();
  showCornAlert("Berhasil Disimpan", `Data ${id} tersimpan.`);
});

function renderChecklist() {
  const state = JSON.parse(localStorage.getItem(KEY_TESTS) || "{}");
  const doneCount = TEST_ITEMS.filter((t) => state[t.id]).length;
  testProgress.textContent = `${doneCount}/${TEST_ITEMS.length}`;
  testChecklist.innerHTML = TEST_ITEMS.map(
    (t) => `
      <label class="check-item ${state[t.id] ? "done" : ""}">
        <input type="checkbox" data-tid="${t.id}" ${state[t.id] ? "checked" : ""} />
        <div><strong>${t.title}</strong><br/><span style="color:var(--text-muted)">${t.desc}</span></div>
      </label>
    `
  ).join("");
  document.querySelectorAll("[data-tid]").forEach((cb) => {
    cb.addEventListener("change", () => {
      const s = JSON.parse(localStorage.getItem(KEY_TESTS) || "{}");
      s[cb.dataset.tid] = cb.checked;
      localStorage.setItem(KEY_TESTS, JSON.stringify(s));
      renderChecklist();
    });
  });
}

// --- SETTINGS MODAL & PREFERENCES ---
const DEFAULT_SETTINGS = {
  theme: "light",
  overlayDefault: true,
  autoSave: false,
  defaultSens: 3,
};

const SENS_LABELS = ["", "Sangat Rendah", "Rendah", "Sedang", "Tinggi", "Sangat Tinggi"];

const settingsModal = document.getElementById("settingsModal");
const btnSettings = document.getElementById("btnSettings");
const btnCloseSettings = document.getElementById("btnCloseSettings");
const settingsBackdrop = document.getElementById("settingsBackdrop");

const profileAvatar = document.getElementById("profileAvatar");
const profileDisplayName = document.getElementById("profileDisplayName");
const profileDisplayRole = document.getElementById("profileDisplayRole");
const setUserName = document.getElementById("setUserName");
const setUserRole = document.getElementById("setUserRole");
const btnSaveProfile = document.getElementById("btnSaveProfile");
const btnSettingsLogout = document.getElementById("btnSettingsLogout");

const btnThemeLight = document.getElementById("btnThemeLight");
const btnThemeDark = document.getElementById("btnThemeDark");
const setOverlayDefault = document.getElementById("setOverlayDefault");
const setAutoSave = document.getElementById("setAutoSave");
const setDefaultSens = document.getElementById("setDefaultSens");
const setSensLabel = document.getElementById("setSensLabel");
const setEspIp = document.getElementById("setEspIp");
const btnSaveSettingsEsp = document.getElementById("btnSaveSettingsEsp");
const setHistoryCount = document.getElementById("setHistoryCount");
const btnResetSettings = document.getElementById("btnResetSettings");
const btnSettingsClearHistory = document.getElementById("btnSettingsClearHistory");

function getSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY_SETTINGS) || "{}") };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(next) {
  localStorage.setItem(KEY_SETTINGS, JSON.stringify(next));
  applySettings(next);
}

function applySettings(s) {
  const isDark = s.theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", isDark ? "#0b0f14" : "#164b2c");

  btnThemeLight?.classList.toggle("active", !isDark);
  btnThemeDark?.classList.toggle("active", isDark);

  if (setOverlayDefault) setOverlayDefault.checked = !!s.overlayDefault;
  if (toggleOverlay) {
    toggleOverlay.checked = !!s.overlayDefault;
    overlayCanvas.style.opacity = toggleOverlay.checked ? "1" : "0";
  }

  if (setAutoSave) setAutoSave.checked = !!s.autoSave;

  const sens = Number(s.defaultSens) || 3;
  if (setDefaultSens) setDefaultSens.value = String(sens);
  if (setSensLabel) setSensLabel.textContent = `${SENS_LABELS[sens] || "Sedang"} (${sens})`;
  if (sensitivitySlider) {
    sensitivitySlider.value = String(sens);
    if (threshValue) threshValue.textContent = SENS_LABELS[sens] || "Sedang";
  }
}

function syncSettingsModal() {
  const user = currentUser || { name: "Tamu", role: "Mode Cepat" };
  profileAvatar.textContent = (user.name || "T").trim().charAt(0).toUpperCase() || "T";
  profileDisplayName.textContent = user.name || "Tamu";
  profileDisplayRole.textContent = user.role || "Operator / Mahasiswa";
  setUserName.value = user.name || "";
  setUserRole.value = user.role || "";
  setEspIp.value = localStorage.getItem(KEY_ESP_IP) || "http://192.168.4.1/data";
  setHistoryCount.textContent = String(getHistory().length);
  applySettings(getSettings());
}

function openSettings() {
  syncSettingsModal();
  settingsModal.classList.remove("hidden");
}

function closeSettings() {
  settingsModal.classList.add("hidden");
}

btnSettings?.addEventListener("click", openSettings);
btnCloseSettings?.addEventListener("click", closeSettings);
settingsBackdrop?.addEventListener("click", closeSettings);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !settingsModal.classList.contains("hidden")) closeSettings();
});

btnSaveProfile?.addEventListener("click", () => {
  const name = setUserName.value.trim() || "Tamu";
  const role = setUserRole.value.trim() || "Operator / Mahasiswa";
  currentUser = { name, role };
  localStorage.setItem(KEY_USER, JSON.stringify(currentUser));
  headerOperator.textContent = `${name} • ${role}`;
  welcomeName.textContent = name;
  welcomeRole.textContent = role;
  syncSettingsModal();
  showCornAlert("Profil Diperbarui", "Profil akun Anda berhasil diperbarui.");
});

btnSettingsLogout?.addEventListener("click", () => {
  closeSettings();
  handleLogout();
});

[btnThemeLight, btnThemeDark].forEach((btn) => {
  btn?.addEventListener("click", () => {
    const s = getSettings();
    s.theme = btn.dataset.themeVal;
    saveSettings(s);
  });
});

setOverlayDefault?.addEventListener("change", () => {
  const s = getSettings();
  s.overlayDefault = setOverlayDefault.checked;
  saveSettings(s);
});

setAutoSave?.addEventListener("change", () => {
  const s = getSettings();
  s.autoSave = setAutoSave.checked;
  saveSettings(s);
});

setDefaultSens?.addEventListener("input", () => {
  const s = getSettings();
  s.defaultSens = Number(setDefaultSens.value);
  saveSettings(s);
});

btnSaveSettingsEsp?.addEventListener("click", () => {
  const ip = setEspIp.value.trim() || "http://192.168.4.1/data";
  localStorage.setItem(KEY_ESP_IP, ip);
  if (espIpInput) espIpInput.value = ip;
  showCornAlert("IP Disimpan", "Alamat IP ESP32 berhasil disimpan.");
});

btnResetSettings?.addEventListener("click", () => {
  showCornConfirm({
    title: "Reset Pengaturan?",
    desc: "Kembalikan semua pengaturan aplikasi ke nilai default?",
    confirmText: "Ya, Reset",
    onConfirm: () => {
      saveSettings({ ...DEFAULT_SETTINGS });
      syncSettingsModal();
      showCornAlert("Pengaturan Direset", "Semua pengaturan kembali ke default.");
    },
  });
});

btnSettingsClearHistory?.addEventListener("click", () => {
  showCornConfirm({
    title: "Hapus Semua Riwayat?",
    desc: "Seluruh data riwayat pengukuran akan dihapus permanen.",
    confirmText: "Ya, Hapus",
    onConfirm: () => {
      localStorage.removeItem(KEY_HISTORY);
      renderHistory();
      renderDashboard();
      syncSettingsModal();
      showCornAlert("Riwayat Dihapus", "Semua riwayat pengukuran telah dibersihkan.");
    },
  });
});

// --- INFO / CARA PEMAKAIAN MODAL ---
const infoModal = document.getElementById("infoModal");
const btnInfo = document.getElementById("btnInfo");
const btnCloseInfo = document.getElementById("btnCloseInfo");
const infoBackdrop = document.getElementById("infoBackdrop");

function openInfo() {
  infoModal?.classList.remove("hidden");
}

function closeInfo() {
  infoModal?.classList.add("hidden");
}

btnInfo?.addEventListener("click", openInfo);
btnCloseInfo?.addEventListener("click", closeInfo);
infoBackdrop?.addEventListener("click", closeInfo);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && infoModal && !infoModal.classList.contains("hidden")) closeInfo();
});

// --- INTERACTIVE WALKTHROUGH TOUR ---
const TOUR_STEPS = [
  {
    tab: "tab-home",
    selector: ".stats-grid",
    title: "1. Beranda & Ringkasan",
    desc: "Di sini Anda bisa melihat total sampel, rata-rata intensitas fluoresensi (mV), indikasi tinggi, dan jumlah uji ELISA.",
  },
  {
    tab: "tab-scan",
    selector: ".scanner-controls",
    title: "2. Ambil Foto atau Data ESP32",
    desc: "Isi ID sampel lalu pilih Kamera, Upload Foto jagung, atau tekan Tarik ESP32 / Demo ESP32 (3×).",
  },
  {
    tab: "tab-scan",
    selector: "#btnCapture",
    title: "3. Scan & Analisis BGYF",
    desc: "Setelah foto siap, tekan tombol ini untuk menghitung persentase area berpendar hijau-kuning, titik pendaran, dan status risiko.",
  },
  {
    tab: "tab-history",
    selector: "#tab-history .card",
    title: "4. Riwayat & Korelasi ELISA",
    desc: "Semua hasil tersimpan di tab Riwayat. Anda bisa memasukkan nilai uji lab ELISA (µg/kg) serta export CSV atau cetak laporan.",
  },
  {
    tab: "tab-home",
    selector: ".header-right",
    title: "5. Tombol Info & Pengaturan",
    desc: "Tekan ikon bulat (i) untuk membuka panduan/demo kapan saja, dan ikon (⚙️) untuk profil akun, mode gelap/terang, serta preferensi scan.",
  },
];

const tourOverlay = document.getElementById("tourOverlay");
const tourStepBadge = document.getElementById("tourStepBadge");
const tourTitle = document.getElementById("tourTitle");
const tourDesc = document.getElementById("tourDesc");
const tourDots = document.getElementById("tourDots");
const tourProgressFill = document.getElementById("tourProgressFill");
const btnStartTour = document.getElementById("btnStartTour");
const btnTourSkip = document.getElementById("btnTourSkip");
const btnTourPrev = document.getElementById("btnTourPrev");
const btnTourNext = document.getElementById("btnTourNext");

const KEY_TOUR_SEEN = "cornscan_tour_seen_v1";
const TOUR_AUTO_MS = 3500;
let tourIndex = 0;
let highlightedEl = null;
let tourTimer = null;

function stopTourTimer() {
  if (tourTimer) {
    clearTimeout(tourTimer);
    tourTimer = null;
  }
}

function clearTourHighlight() {
  if (highlightedEl) {
    highlightedEl.classList.remove("tour-highlight");
    highlightedEl = null;
  }
}

function restartTourAutoAdvance() {
  stopTourTimer();
  if (tourProgressFill) {
    tourProgressFill.classList.remove("running");
    tourProgressFill.style.width = "0%";
    void tourProgressFill.offsetWidth;
    tourProgressFill.classList.add("running");
  }
  tourTimer = setTimeout(() => {
    if (tourIndex < TOUR_STEPS.length - 1) {
      tourIndex++;
      renderTourStep();
    } else {
      endTour();
    }
  }, TOUR_AUTO_MS);
}

function renderTourStep() {
  const step = TOUR_STEPS[tourIndex];
  if (!step) return endTour();

  switchTab(step.tab);
  clearTourHighlight();

  tourStepBadge.textContent = `Langkah ${tourIndex + 1} / ${TOUR_STEPS.length}`;
  tourTitle.textContent = step.title;
  tourDesc.textContent = step.desc;
  tourDots.innerHTML = TOUR_STEPS.map(
    (_, i) => `<span class="tour-dot ${i === tourIndex ? "active" : ""}"></span>`
  ).join("");

  btnTourPrev.style.visibility = tourIndex === 0 ? "hidden" : "visible";
  btnTourNext.textContent = tourIndex === TOUR_STEPS.length - 1 ? "Selesai ✓" : "Lanjut →";

  setTimeout(() => {
    const target = document.querySelector(step.selector);
    if (target) {
      target.classList.add("tour-highlight");
      highlightedEl = target;
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, 60);

  restartTourAutoAdvance();
}

function startTour() {
  closeInfo();
  tourIndex = 0;
  tourOverlay?.classList.remove("hidden");
  renderTourStep();
}

function endTour() {
  stopTourTimer();
  clearTourHighlight();
  localStorage.setItem(KEY_TOUR_SEEN, "1");
  tourOverlay?.classList.add("hidden");
}

btnStartTour?.addEventListener("click", startTour);
btnTourSkip?.addEventListener("click", endTour);
btnTourPrev?.addEventListener("click", () => {
  if (tourIndex > 0) {
    tourIndex--;
    renderTourStep();
  }
});
btnTourNext?.addEventListener("click", () => {
  if (tourIndex < TOUR_STEPS.length - 1) {
    tourIndex++;
    renderTourStep();
  } else {
    endTour();
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && tourOverlay && !tourOverlay.classList.contains("hidden")) endTour();
});

// Auto-run tour once on first visit after app shell is visible
if (currentUser && !localStorage.getItem(KEY_TOUR_SEEN)) {
  setTimeout(startTour, 600);
}

// --- MONITOR ALAT ESP32 (PENGGANTI LCD: WI-FI & BLUETOOTH) ---
const espLiveBadge = document.getElementById("espLiveBadge");
const monDeltaV = document.getElementById("monDeltaV");
const monRisk = document.getElementById("monRisk");
const monUv = document.getElementById("monUv");
const monTempHum = document.getElementById("monTempHum");
const monAiStatus = document.getElementById("monAiStatus");
const monAiDetail = document.getElementById("monAiDetail");
const btnEspWifiLive = document.getElementById("btnEspWifiLive");
const btnEspBle = document.getElementById("btnEspBle");
const btnEspMonSim = document.getElementById("btnEspMonSim");
const btnEspAiCheck = document.getElementById("btnEspAiCheck");
const btnEspUseResult = document.getElementById("btnEspUseResult");

const BLE_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const BLE_TX_CHAR_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";

let wifiPollTimer = null;
let bleDevice = null;
let latestEspPayload = null;
let latestEspMode = null;
let latestAiPredictions = null;

function updateEspAiDisplay(mv = 0) {
  if (!monAiStatus || !monAiDetail) return;
  const sensorRisk = mv >= 450 ? "TINGGI" : mv >= 180 ? "SEDANG" : "RENDAH";
  if (latestAiPredictions && latestAiPredictions.length) {
    const top = [...latestAiPredictions].sort((a, b) => b.probability - a.probability)[0];
    const pct = (top.probability * 100).toFixed(1);
    const hasSensor = !!latestEspPayload;
    monAiStatus.textContent = `${top.className} (${pct}%)`;
    monAiDetail.textContent = hasSensor
      ? `Gabungan AI visual (${top.className} ${pct}%) + sensor ESP32 ΔV ${Number(latestEspPayload.delta_v).toFixed(1)} mV (risiko ${sensorRisk}).`
      : `Hasil AI visual terakhir: ${top.className} (${pct}%). Hubungkan ESP32 untuk validasi tegangan ΔV.`;
    return;
  }
  if (latestEspPayload) {
    monAiStatus.textContent = `Estimasi Sensor: ${sensorRisk}`;
    monAiDetail.textContent = `ΔV ${Number(mv).toFixed(1)} mV terbaca dari ${latestEspMode || "ESP32"}. Klik "Scan dengan AI" untuk menggabungkan dengan deteksi kamera.`;
  } else {
    monAiStatus.textContent = "Menunggu data";
    monAiDetail.textContent = "Hubungkan ESP32 atau lakukan Scan AI agar hasil sensor dan kamera digabung otomatis.";
  }
}

function updateEspMonitor(payload, modeLabel = "Live") {
  const mv = Number(payload?.delta_v ?? 0);
  const risk = mv >= 450 ? "TINGGI" : mv >= 180 ? "SEDANG" : "RENDAH";
  const uvOn = payload?.uv_on !== undefined ? !!payload.uv_on : true;
  const temp = payload?.suhu ?? payload?.temp ?? payload?.temperature ?? null;
  const hum = payload?.kelembapan ?? payload?.humidity ?? payload?.hum ?? null;

  latestEspPayload = {
    delta_v: Number(mv.toFixed(1)),
    ulangan: Array.isArray(payload?.ulangan) ? payload.ulangan : null,
    uv_on: uvOn,
    temp,
    hum,
  };
  latestEspMode = modeLabel;

  if (monDeltaV) monDeltaV.textContent = `${mv.toFixed(1)} mV`;
  if (monRisk) monRisk.textContent = risk;
  if (monUv) monUv.textContent = uvOn ? "Aktif" : "Mati";
  if (monTempHum) {
    if (temp !== null && hum !== null) {
      monTempHum.textContent = `${Number(temp).toFixed(1)}°C / ${Number(hum).toFixed(0)}%`;
    } else if (temp !== null) {
      monTempHum.textContent = `${Number(temp).toFixed(1)}°C`;
    } else if (hum !== null) {
      monTempHum.textContent = `${Number(hum).toFixed(0)}%`;
    } else {
      monTempHum.textContent = "—";
    }
  }

  if (espLiveBadge) {
    espLiveBadge.textContent = modeLabel;
    espLiveBadge.className = `status-pill monitor-pill ${modeLabel.includes("Bluetooth") ? "ble" : "online"}`;
  }
  if (connBadge) {
    connBadge.className = "badge-conn online";
    connBadge.textContent = modeLabel.includes("Bluetooth") ? "BLE" : "ESP32";
  }
  if (espStatusText) espStatusText.textContent = `Terhubung (${modeLabel})`;
  if (btnEspUseResult) btnEspUseResult.disabled = false;
  updateEspAiDisplay(mv);
}

function stopWifiLive() {
  if (wifiPollTimer) {
    clearInterval(wifiPollTimer);
    wifiPollTimer = null;
  }
  if (btnEspWifiLive) btnEspWifiLive.textContent = "📶 Hubungkan Wi-Fi";
}

async function pollEspWifiOnce() {
  const url = localStorage.getItem(KEY_ESP_IP) || "http://192.168.4.1/data";
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP error");
  const json = await res.json();
  updateEspMonitor(json, "Wi-Fi Live");
}

btnEspWifiLive?.addEventListener("click", async () => {
  if (wifiPollTimer) {
    stopWifiLive();
    if (espLiveBadge) {
      espLiveBadge.textContent = "Offline";
      espLiveBadge.className = "status-pill monitor-pill";
    }
    return;
  }
  try {
    await pollEspWifiOnce();
    btnEspWifiLive.textContent = "⏹ Putus Wi-Fi";
    wifiPollTimer = setInterval(() => {
      pollEspWifiOnce().catch(() => {
        stopWifiLive();
        if (espLiveBadge) {
          espLiveBadge.textContent = "Terputus";
          espLiveBadge.className = "status-pill monitor-pill";
        }
      });
    }, 1500);
  } catch {
    const url = localStorage.getItem(KEY_ESP_IP) || "http://192.168.4.1/data";
    showCornAlert("Gagal Terhubung Wi-Fi", `Tidak dapat terhubung ke ESP32 (${url}). Pastikan HP terhubung ke hotspot ESP32, atau gunakan koneksi Bluetooth (BLE).`);
  }
});

btnEspBle?.addEventListener("click", async () => {
  if (bleDevice?.gatt?.connected) {
    bleDevice.gatt.disconnect();
    btnEspBle.textContent = "🔵 Hubungkan Bluetooth";
    if (espLiveBadge) {
      espLiveBadge.textContent = "Offline";
      espLiveBadge.className = "status-pill monitor-pill";
    }
    return;
  }
  if (!navigator.bluetooth) {
    showCornAlert("Bluetooth Tidak Didukung", "Browser ini belum mendukung Web Bluetooth. Gunakan Chrome di Android atau Laptop (HTTPS), atau gunakan mode Wi-Fi.");
    return;
  }
  try {
    bleDevice = await navigator.bluetooth.requestDevice({
      filters: [{ services: [BLE_SERVICE_UUID] }],
      optionalServices: [BLE_SERVICE_UUID],
    });
    bleDevice.addEventListener("gattserverdisconnected", () => {
      btnEspBle.textContent = "🔵 Hubungkan Bluetooth";
      if (espLiveBadge) {
        espLiveBadge.textContent = "Offline";
        espLiveBadge.className = "status-pill monitor-pill";
      }
    });
    const server = await bleDevice.gatt.connect();
    const service = await server.getPrimaryService(BLE_SERVICE_UUID);
    const char = await service.getCharacteristic(BLE_TX_CHAR_UUID);
    await char.startNotifications();
    char.addEventListener("characteristicvaluechanged", (ev) => {
      const raw = new TextDecoder().decode(ev.target.value).trim();
      try {
        const parsed = JSON.parse(raw);
        updateEspMonitor(parsed, "Bluetooth Live");
      } catch {
        const num = parseFloat(raw);
        if (!Number.isNaN(num)) updateEspMonitor({ delta_v: num }, "Bluetooth Live");
      }
    });
    btnEspBle.textContent = "⏹ Putus Bluetooth";
    if (espLiveBadge) {
      espLiveBadge.textContent = "Bluetooth Siap";
      espLiveBadge.className = "status-pill monitor-pill ble";
    }
  } catch (err) {
    if (err?.name !== "NotFoundError") {
      showCornAlert("Gagal Menghubungkan Bluetooth", `${err?.message || err}`);
    }
  }
});

btnEspMonSim?.addEventListener("click", () => {
  const mv = Number((90 + Math.random() * 480).toFixed(1));
  const temp = Number((26 + Math.random() * 8).toFixed(1));
  const hum = Math.round(55 + Math.random() * 30);
  updateEspMonitor({ delta_v: mv, uv_on: true, temp, hum }, "Simulasi Live");
});

btnEspAiCheck?.addEventListener("click", () => {
  switchTab("tab-scan");
  if (latestEspPayload) {
    renderAiStatus(`Data ESP32 aktif (ΔV ${Number(latestEspPayload.delta_v).toFixed(1)} mV). Ambil foto atau unggah gambar jagung lalu tekan "Scan & Analisis BGYF" untuk menggabungkan dengan AI.`);
  }
});

btnEspUseResult?.addEventListener("click", () => {
  if (!latestEspPayload) return;
  const mv = latestEspPayload.delta_v;
  const readings = Array.isArray(latestEspPayload.ulangan) && latestEspPayload.ulangan.length
    ? latestEspPayload.ulangan
    : [mv, mv, mv];
  switchTab("tab-scan");
  showRepeatAndResult(readings, `ESP32 (${latestEspMode || "Live"})`);
  if (latestAiPredictions && latestAiPredictions.length) {
    renderAiResult(latestAiPredictions);
  }
});

// Apply saved theme & preferences on startup
applySettings(getSettings());
syncHistoryFromBackend();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

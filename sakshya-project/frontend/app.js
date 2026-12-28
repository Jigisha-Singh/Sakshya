/* Sakshya (ಸಾಕ್ಷ್ಯ) — Frontend Application Controller */

const API_HOST = window.location.hostname === "127.0.0.1" ? "127.0.0.1" : "localhost";
const API_BASE = (window.location.protocol === "file:" || !["8000", "8080"].includes(window.location.port))
  ? `http://${API_HOST}:8000`
  : window.location.origin;

const TOKEN_STORAGE_KEY = "sakshya_auth_token_v3";
const SANDBOX_USERS_KEY = "sakshya_sandbox_users_v3";
const SANDBOX_APPS_KEY = "sakshya_sandbox_apps_v3";

const HOBLIS = [
  { value: "Kengeri", label: "Kengeri (Bengaluru South)" },
  { value: "Yelahanka", label: "Yelahanka (Bengaluru North)" },
  { value: "Bidadi", label: "Bidadi (Ramanagara)" },
  { value: "Nelamangala", label: "Nelamangala (Bengaluru Rural)" },
  { value: "Anekal", label: "Anekal (Bengaluru Urban)" }
];

const ROLE_META = {
  citizen: {
    label: "Citizen",
    defaultView: "citizen",
    allowed: ["citizen", "verifier"],
    cadres: []
  },
  ri_va: {
    label: "Field officer",
    defaultView: "field",
    allowed: ["field", "verifier"],
    cadres: ["Village Accountant (VA)", "Revenue Inspector (RI)"]
  },
  da: {
    label: "Signing officer",
    defaultView: "signing",
    allowed: ["signing", "verifier"],
    cadres: ["Deputy Tahsildar (DT)", "Tahsildar (Grade-1)"]
  },
  oversight: {
    label: "District officer",
    defaultView: "oversight",
    allowed: ["oversight", "verifier"],
    cadres: ["Assistant Commissioner (AC)", "Deputy Commissioner (DC)"]
  }
};

const PILOT_KEYS = {
  ri_va: "REV-RIVA-2026",
  da: "REV-DA-2026",
  oversight: "REV-DC-2026"
};

const DEFAULT_USERS = [
  {
    username: "manjula.citizen",
    password: "Citizen@2026",
    full_name: "Manjula Naik",
    role: "citizen",
    role_label: "Citizen",
    badge: "CITIZEN",
    hobli: "Kengeri",
    kutumba_id: "KTB-2026-1001",
    allowed_views: ["citizen", "verifier"]
  },
  {
    username: "riva.kengeri",
    password: "Field@2026",
    full_name: "Ramesh Hegde",
    role: "ri_va",
    role_label: "RI / VA",
    badge: "RI / VA",
    hobli: "Kengeri",
    employee_id: "KA-REV-2104",
    allowed_views: ["field", "verifier"]
  },
  {
    username: "da.tahsildar",
    password: "Desk@2026",
    full_name: "Smt. Kavitha Rao",
    role: "da",
    role_label: "DA (Tahsildar)",
    badge: "DA / TAHSILDAR",
    hobli: "Kengeri",
    employee_id: "KA-REV-1088",
    allowed_views: ["signing", "verifier"]
  },
  {
    username: "dc.oversight",
    password: "Oversight@2026",
    full_name: "Dr. Harish Murthy",
    role: "oversight",
    role_label: "AC / DC",
    badge: "AC / DC",
    hobli: "All Hoblis",
    employee_id: "KA-IAS-0412",
    allowed_views: ["oversight", "verifier"]
  }
];

const PRESETS = {
  green: {
    applicant_name: "Manjula Naik",
    kutumba_id: "KTB-2026-1001",
    survey_no: "41/2",
    village: "Kengeri",
    hobli: "Kengeri",
    declared_income: 110000,
    sample: "01_GREEN_clean_manjula.png"
  },
  yellow_blur: {
    applicant_name: "Rekha Bhat",
    kutumba_id: "KTB-2026-1003",
    survey_no: "43/4",
    village: "Yelahanka",
    hobli: "Yelahanka",
    declared_income: 42000,
    sample: "03_YELLOW_blurry_rekha.png"
  },
  yellow_spell: {
    applicant_name: "Kiran P. Gowdaa",
    kutumba_id: "KTB-2026-1004",
    survey_no: "44/1",
    village: "Jakkur",
    hobli: "Yelahanka",
    declared_income: 110000,
    sample: "04_YELLOW_spelling_kiran.png"
  },
  red_income: {
    applicant_name: "Ramesh Rao",
    kutumba_id: "KTB-2026-1005",
    survey_no: "45/2",
    village: "Bidadi",
    hobli: "Bidadi",
    declared_income: 36000,
    sample: "05_RED_tampered_income_ramesh.png"
  },
  red_rccms: {
    applicant_name: "Suresh Kulkarni",
    kutumba_id: "KTB-2026-1006",
    survey_no: "46/3",
    village: "Manchanayakanahalli",
    hobli: "Anekal",
    declared_income: 55000,
    sample: "06_RED_rccms_dispute_suresh.png"
  }
};

const DEMO_CERT_ID = "CERT-KA-8F4A21C9";

let apiOnline = false;
let authToken = localStorage.getItem(TOKEN_STORAGE_KEY) || null;
let currentUser = null;
let authMode = "signin";
let selectedRole = "citizen";
let currentView = "auth";

let allApps = [];
let citizenCertByAppId = new Map();
let fieldStatusTab = "Pending";
let signingFilter = "ALL";
let selectedAppId = null;
let lastIssuedCertPayload = null;
let modalCertPayload = null;
let activePresetKey = "green";
let toastTimer = null;

function $(id) {
  return document.getElementById(id);
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInr(amount) {
  return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
}

function queueMeta(queue) {
  if (String(queue).startsWith("Green")) {
    return {
      tone: "green",
      label: "Low risk · Fast-track",
      note: "Records match cleanly. Sent straight to the DA Signing Desk for human review and signing."
    };
  }
  if (String(queue).startsWith("Yellow")) {
    return {
      tone: "amber",
      label: "Moderate risk · Desk check",
      note: "OCR clarity or minor name variance needs an officer desk check. Nothing is flagged as fraud."
    };
  }
  return {
    tone: "red",
    label: "High risk · Field verification",
    note: "An RI / VA officer will verify on site before the Tahsildar decides. Nothing is rejected automatically."
  };
}

function queueBadgeHtml(queue) {
  const { tone, label } = queueMeta(queue);
  return `<span class="badge badge-${tone}"><i></i>${esc(label)}</span>`;
}

function renderXaiBars(containerId, items) {
  const box = $(containerId);
  if (!box) return;
  if (!items || !items.length) {
    box.innerHTML = `<p class="hint">No feature attributions recorded.</p>`;
    return;
  }
  box.innerHTML = items.map(item => {
    const pos = item.impact > 0;
    const width = Math.min(100, Math.max(8, Math.abs(item.impact) * 2));
    return `
      <div class="xai-row">
        <div class="top">
          <span>${esc(item.feature)}</span>
          <span class="mono">${pos ? "+" : ""}${item.impact} pts</span>
        </div>
        <div class="bar-track"><div class="bar-fill ${pos ? "up" : "down"}" style="width:${width}%"></div></div>
      </div>
    `;
  }).join("");
}

function showToast(msg, tone = "info") {
  const bar = $("toast-bar");
  const inner = $("toast-inner");
  if (!bar || !inner) return;
  clearTimeout(toastTimer);
  const cls = tone === "success" ? "toast toast-success" : tone === "error" ? "toast toast-error" : "toast";
  inner.className = cls;
  inner.innerHTML = `<span>${esc(msg)}</span><button type="button" class="toast-x" aria-label="Dismiss notification" onclick="hideToast()">&times;</button>`;
  bar.classList.remove("hidden");
  toastTimer = setTimeout(hideToast, 6000);
}

function hideToast() {
  clearTimeout(toastTimer);
  $("toast-bar")?.classList.add("hidden");
}

function confirmAction({ title, body, okLabel = "Confirm", danger = false }) {
  return new Promise(resolve => {
    const dlg = $("confirm-dialog");
    if (!dlg || typeof dlg.showModal !== "function") {
      resolve(window.confirm(`${title}\n\n${body}`));
      return;
    }
    $("confirm-title").textContent = title;
    $("confirm-body").textContent = body;
    const okBtn = $("confirm-ok");
    const cancelBtn = $("confirm-cancel");
    okBtn.textContent = okLabel;
    okBtn.className = danger ? "btn btn-danger solid" : "btn";

    const cleanup = result => {
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      dlg.removeEventListener("cancel", onCancel);
      if (dlg.open) dlg.close();
      resolve(result);
    };
    const onOk = () => cleanup(true);
    const onCancel = e => {
      if (e) e.preventDefault();
      cleanup(false);
    };

    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
    dlg.addEventListener("cancel", onCancel);
    dlg.showModal();
  });
}

function populateHobliSelects() {
  document.querySelectorAll("select[data-hobli]").forEach(sel => {
    const includeAll = sel.dataset.hobli === "all";
    const opts = HOBLIS.map(h => `<option value="${esc(h.value)}">${esc(h.label)}</option>`);
    if (includeAll) {
      opts.push(`<option value="All Hoblis">All Hoblis (District / Sub-Division)</option>`);
    }
    sel.innerHTML = opts.join("");
  });
}

function scrollToAuthCard() {
  navigateTo("auth");
  setTimeout(() => {
    $("auth-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 60);
}

/* -----------------------------------------------------------------------
   INTERACTIVE LANDING PAGE TRIAGE SIMULATOR
   ----------------------------------------------------------------------- */
function setSimScore(rawVal) {
  const score = Math.max(0, Math.min(100, Number(rawVal) || 0));
  $("sim-slider").value = score;
  $("sim-score-pill").textContent = `${score} / 100`;

  const badge = $("sim-lane-badge");
  const title = $("sim-title");
  const desc = $("sim-desc");
  const owner = $("sim-owner");

  if (score <= 30) {
    badge.className = "badge badge-green";
    badge.innerHTML = "<i></i>Low risk · Fast-track";
    title.textContent = "Goes to the DA Signing Desk";
    desc.textContent = "Kutumba income, Bhoomi RTC and GIS boundaries match. No field visit is needed. The Tahsildar reviews the case and signs a tamper-evident QR certificate.";
    owner.textContent = "Handled by: DA Signing Desk";
  } else if (score <= 70) {
    badge.className = "badge badge-amber";
    badge.innerHTML = "<i></i>Moderate risk · Desk check";
    title.textContent = "Confidence-gated officer desk review";
    desc.textContent = "Low Kannada OCR clarity or minor transliteration variance detected. Routed to Desk Check so an officer inspects only the highlighted field without penalizing the citizen.";
    owner.textContent = "Handled by: DA Desk Check";
  } else {
    badge.className = "badge badge-red";
    badge.innerHTML = "<i></i>High risk · Field verification";
    title.textContent = "Dispatched for RI / VA site visit";
    desc.textContent = "High ELA pixel tamper spike, Kutumba income mismatch, or active RCCMS dispute flagged. Requires physical inspection and RI endorsement before DA review.";
    owner.textContent = "Handled by: RI / VA Field";
  }
}

/* -----------------------------------------------------------------------
   LOCAL SANDBOX DATA HELPERS (FALLBACK WHEN FASTAPI IS NOT RUNNING)
   ----------------------------------------------------------------------- */
function getSandboxUsers() {
  const saved = JSON.parse(localStorage.getItem(SANDBOX_USERS_KEY) || "[]");
  return [...DEFAULT_USERS, ...saved];
}

function saveSandboxUser(userObj) {
  const saved = JSON.parse(localStorage.getItem(SANDBOX_USERS_KEY) || "[]");
  saved.push(userObj);
  localStorage.setItem(SANDBOX_USERS_KEY, JSON.stringify(saved));
}

function getSandboxApps() {
  const existing = localStorage.getItem(SANDBOX_APPS_KEY);
  if (existing) return JSON.parse(existing);
  const seeded = [
    {
      app_id: "APP-2026-001",
      owner_username: "manjula.citizen",
      applicant_name: "Manjula Naik",
      kutumba_id: "KTB-2026-1001",
      survey_no: "41/2",
      village: "Kengeri",
      hobli: "Kengeri",
      declared_income: 110000,
      ocr_confidence: 0.96,
      tamper_score: 7.5,
      risk_score: 12,
      queue: "Green: Fast-track",
      status: "Pending",
      reason_codes: ["All fields match Bhoomi, Kutumba & GIS jurisdiction"],
      xai_contributions: [
        { feature: "Kutumba Income Match", impact: -16, detail: "Declared income matches Kutumba record" },
        { feature: "ELA Visual Forensics", impact: -8, detail: "Clean document scan" }
      ],
      field_notes: "",
      officer_remarks: ""
    },
    {
      app_id: "APP-2026-052",
      owner_username: "citizen.demo",
      applicant_name: "Rekha Bhat",
      kutumba_id: "KTB-2026-1003",
      survey_no: "43/4",
      village: "Yelahanka",
      hobli: "Yelahanka",
      declared_income: 42000,
      ocr_confidence: 0.64,
      tamper_score: 18.0,
      risk_score: 46,
      queue: "Yellow: Desk check",
      status: "Pending",
      reason_codes: ["LOW_OCR_CONFIDENCE (64%): Degraded Kannada scan routed to Desk Check"],
      xai_contributions: [
        { feature: "OCR Confidence Gate", impact: 34, detail: "Confidence 0.64 < 0.75 threshold" }
      ],
      field_notes: "",
      officer_remarks: ""
    },
    {
      app_id: "APP-2026-078",
      owner_username: "citizen.demo",
      applicant_name: "Ramesh Rao",
      kutumba_id: "KTB-2026-1005",
      survey_no: "45/2",
      village: "Bidadi",
      hobli: "Bidadi",
      declared_income: 36000,
      ocr_confidence: 0.91,
      tamper_score: 82.4,
      risk_score: 88,
      queue: "Red: Field visit",
      status: "Pending",
      reason_codes: [
        "KUTUMBA_INCOME_MISMATCH: Declared Rs. 36,000 vs Kutumba Rs. 90,000",
        "HIGH_ELA_TAMPER (82.4/100): Localized pixel manipulation near income box"
      ],
      xai_contributions: [
        { feature: "Kutumba Income Check", impact: 42, detail: "60% deviation" },
        { feature: "ELA Visual Tamper Score", impact: 36, detail: "Residual spike 82.4/100" }
      ],
      field_notes: "",
      officer_remarks: ""
    }
  ];
  localStorage.setItem(SANDBOX_APPS_KEY, JSON.stringify(seeded));
  return seeded;
}

function setSandboxApps(apps) {
  localStorage.setItem(SANDBOX_APPS_KEY, JSON.stringify(apps));
}

async function computeSha256Hex(str) {
  const buf = new TextEncoder().encode(str);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function buildDeterministicQrSvg(seedText) {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const size = 21;
  let cells = "";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inFinder = (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
      let dark = false;
      if (inFinder) {
        const lr = r < 7 ? r : r - (size - 7);
        const lc = c < 7 ? c : c - (size - 7);
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        h = (h ^ (r * 37 + c * 91)) * 1103515245 + 12345;
        dark = ((h >>> 16) & 1) === 1;
      }
      if (dark) {
        cells += `<rect x="${c}" y="${r}" width="1" height="1" fill="#0D1D25"/>`;
      }
    }
  }
  return `<svg viewBox="0 0 ${size} ${size}" class="qr-img" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#FFFFFF"/>${cells}</svg>`;
}

function extractApiError(data, status) {
  if (!data || !data.detail) return `Request failed (${status})`;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail.map(d => d.msg || JSON.stringify(d)).join("; ");
  }
  return JSON.stringify(data.detail);
}

async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(extractApiError(data, res.status));
    err.status = res.status;
    throw err;
  }
  return data;
}

/* -----------------------------------------------------------------------
   AUTH MODE & ROLE SELECTION
   ----------------------------------------------------------------------- */
function setAuthMode(mode) {
  authMode = mode;
  $("mode-btn-signin")?.classList.toggle("active", mode === "signin");
  $("mode-btn-signup")?.classList.toggle("active", mode === "signup");
  $("signin-form")?.classList.toggle("hidden", mode !== "signin");
  $("signup-form")?.classList.toggle("hidden", mode !== "signup");
}

function setSelectedRole(role) {
  selectedRole = role;
  Object.keys(ROLE_META).forEach(r => {
    $(`role-tab-${r}`)?.classList.toggle("active", r === role);
  });

  $("signin-role-label").textContent = ROLE_META[role].label;

  const isOfficer = role !== "citizen";
  $("citizen-signup-block")?.classList.toggle("hidden", isOfficer);
  $("officer-signup-block")?.classList.toggle("hidden", !isOfficer);
  $("reg-employee-id").required = isOfficer;
  $("reg-dept-key").required = isOfficer;

  if (isOfficer) {
    const cadreSel = $("reg-cadre");
    cadreSel.innerHTML = ROLE_META[role].cadres.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    const keyHints = {
      ri_va: "Field nodal key (pilot: REV-RIVA-2026)",
      da: "Signing desk key (pilot: REV-DA-2026)",
      oversight: "District command key (pilot: REV-DC-2026)"
    };
    $("reg-token-label").textContent = keyHints[role];
  }

  const bannerTexts = {
    citizen: "Self-registration with optional Kutumba ID. Citizens are locked out of all officer workspaces.",
    ri_va: "Field inspection clearance for Red-lane cases. Requires Karnataka HRMS ID and nodal key.",
    da: "Signing desk clearance for registry verification and SHA-256 QR issuance.",
    oversight: "District command clearance for Hobli metrics, benchmarks and audit logs."
  };
  $("signup-role-banner").textContent = bannerTexts[role];
}

function selectRoleGateway(role) {
  setSelectedRole(role);
  setAuthMode(role === "citizen" ? "signup" : "signin");
  $("auth-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function handleSignIn(e) {
  e.preventDefault();
  hideToast();
  const username = $("login-username").value.trim();
  const password = $("login-password").value;
  const enforceGate = $("enforce-expected-role").checked;

  if (apiOnline) {
    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          expected_role: enforceGate ? selectedRole : null
        })
      });
      completeAuthentication(res.token, res.user, `Signed in: ${res.user.full_name} (${res.user.badge || res.user.role_label})`);
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  const found = getSandboxUsers().find(u => u.username.toLowerCase() === username.toLowerCase() && u.password === password);
  if (!found) {
    showToast("Invalid credentials. Try a demo account or create a new account.", "error");
    return;
  }
  if (enforceGate && found.role !== selectedRole) {
    showToast(`Role gate rejected: '${found.username}' belongs to ${found.role_label}, not ${ROLE_META[selectedRole].label}.`, "error");
    return;
  }
  completeAuthentication(`sandbox:${found.username}`, found, `Signed in: ${found.full_name} (${found.badge || found.role_label})`);
}

async function handleSignUp(e) {
  e.preventDefault();
  hideToast();
  const isOfficer = selectedRole !== "citizen";
  const hobli = isOfficer ? $("reg-off-hobli").value : $("reg-cit-hobli").value;

  const payload = {
    full_name: $("reg-fullname").value.trim(),
    username: $("reg-username").value.trim(),
    contact: $("reg-contact").value.trim(),
    password: $("reg-password").value,
    role: selectedRole,
    hobli,
    kutumba_id: $("reg-kutumba").value.trim(),
    employee_id: $("reg-employee-id").value.trim(),
    dept_key: $("reg-dept-key").value.trim(),
    cadre: isOfficer ? $("reg-cadre").value : "Citizen"
  };

  if (apiOnline) {
    try {
      const res = await apiFetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      completeAuthentication(res.token, res.user, `Account created: ${res.user.full_name} (${res.user.badge})`);
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  if (isOfficer && payload.dept_key.toUpperCase() !== PILOT_KEYS[selectedRole]) {
    showToast(`Invalid department key for ${ROLE_META[selectedRole].label}. Expected pilot key: ${PILOT_KEYS[selectedRole]}`, "error");
    return;
  }
  if (getSandboxUsers().some(u => u.username.toLowerCase() === payload.username.toLowerCase())) {
    showToast(`Username '${payload.username}' is already registered.`, "error");
    return;
  }
  const badgeMap = {
    citizen: "CITIZEN",
    ri_va: "RI / VA",
    da: "DA / TAHSILDAR",
    oversight: "AC / DC"
  };
  const newUser = {
    username: payload.username,
    password: payload.password,
    full_name: payload.full_name,
    role: selectedRole,
    role_label: ROLE_META[selectedRole].label,
    badge: badgeMap[selectedRole] || ROLE_META[selectedRole].label.toUpperCase(),
    hobli,
    kutumba_id: payload.kutumba_id,
    employee_id: payload.employee_id,
    allowed_views: ROLE_META[selectedRole].allowed
  };
  saveSandboxUser(newUser);
  completeAuthentication(`sandbox:${newUser.username}`, newUser, `Account created: ${newUser.full_name} (${newUser.badge})`);
}

async function quickDemoLogin(role, username, password) {
  setAuthMode("signin");
  setSelectedRole(role);
  $("login-username").value = username;
  $("login-password").value = password;

  if (apiOnline) {
    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, expected_role: role })
      });
      completeAuthentication(res.token, res.user, `Signed in: ${res.user.full_name} (${res.user.badge})`);
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  const found = getSandboxUsers().find(u => u.username === username);
  if (found) {
    completeAuthentication(`sandbox:${found.username}`, found, `Signed in (sandbox): ${found.full_name} (${found.badge})`);
  }
}

function completeAuthentication(token, user, message) {
  authToken = token;
  currentUser = user;
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  updateHeaderForUser();
  showToast(message, "success");
  navigateTo(ROLE_META[user.role]?.defaultView || "auth");
}

function resetSessionViews() {
  $("triage-result")?.classList.add("hidden");
  $("dossier-content")?.classList.add("hidden");
  $("dossier-empty")?.classList.remove("hidden");
  $("issued-cert-card")?.classList.add("hidden");
  $("qr-verify-result")?.classList.add("hidden");
  citizenCertByAppId.clear();
  lastIssuedCertPayload = null;
}

async function logoutUser() {
  if (authToken && apiOnline && !authToken.startsWith("sandbox:")) {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch (_) {}
  }
  authToken = null;
  currentUser = null;
  allApps = [];
  selectedAppId = null;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  resetSessionViews();
  updateHeaderForUser();
  navigateTo("auth");
  showToast("Signed out safely. Session token revoked.", "info");
}

/* -----------------------------------------------------------------------
   STRICT FRONTEND ROUTER & CLEARANCE GUARD
   ----------------------------------------------------------------------- */
function updateHeaderForUser() {
  const nav = $("role-nav");
  const pill = $("user-pill");
  const guestBtn = $("guest-signin-btn");

  if (!currentUser) {
    pill.classList.add("hidden");
    guestBtn.classList.remove("hidden");
    nav.innerHTML = `
      <button type="button" onclick="navigateTo('auth')" id="nav-auth" class="nav-tab">Home</button>
      <button type="button" onclick="navigateTo('verifier')" id="nav-verifier" class="nav-tab">Public QR verifier</button>
    `;
    return;
  }

  pill.classList.remove("hidden");
  guestBtn.classList.add("hidden");
  $("user-pill-name").textContent = currentUser.full_name;
  $("user-pill-role").textContent = currentUser.badge;

  const roleNavItems = {
    citizen: [
      { id: "citizen", label: "Apply and track" },
      { id: "verifier", label: "Public QR verifier" }
    ],
    ri_va: [
      { id: "field", label: "Field queue" },
      { id: "verifier", label: "Public QR verifier" }
    ],
    da: [
      { id: "signing", label: "Signing desk" },
      { id: "verifier", label: "Public QR verifier" }
    ],
    oversight: [
      { id: "oversight", label: "Oversight and benchmark" },
      { id: "verifier", label: "Public QR verifier" }
    ]
  };

  const items = roleNavItems[currentUser.role] || [];
  nav.innerHTML = items.map(item =>
    `<button type="button" onclick="navigateTo('${item.id}')" id="nav-${item.id}" class="nav-tab">${item.label}</button>`
  ).join("");
}

function isViewAllowed(view) {
  if (view === "verifier") return true;
  if (!currentUser) return view === "auth";
  return (currentUser.allowed_views || ROLE_META[currentUser.role]?.allowed || []).includes(view);
}

function navigateTo(view, updateHash = true) {
  const allViews = ["auth", "forbidden", "citizen", "field", "signing", "oversight", "verifier"];
  if (!allViews.includes(view)) view = "auth";

  if (!isViewAllowed(view)) {
    const targetLabel = {
      citizen: "Citizen Portal",
      field: "RI / VA Field Officer Dashboard",
      signing: "DA Signing Desk (Tahsildar)",
      oversight: "AC / DC District Oversight Dashboard"
    }[view] || "this restricted workspace";

    allViews.forEach(v => $(`view-${v}`)?.classList.toggle("hidden", v !== "forbidden"));
    document.querySelectorAll("#role-nav .nav-tab").forEach(btn => btn.classList.remove("active"));
    $("forbidden-msg").textContent = currentUser
      ? `Your account '${currentUser.username}' holds ${currentUser.badge} clearance and is strictly prohibited from accessing ${targetLabel}.`
      : `You must sign in with authorized government credentials to access ${targetLabel}.`;
    currentView = "forbidden";
    return;
  }

  currentView = view;
  allViews.forEach(v => $(`view-${v}`)?.classList.toggle("hidden", v !== view));
  document.querySelectorAll("#role-nav .nav-tab").forEach(btn => {
    btn.classList.toggle("active", btn.id === `nav-${view}`);
  });

  if (updateHash) {
    history.replaceState(null, "", `#${view}`);
  }

  if (view === "citizen") loadCitizenApps();
  if (view === "field") loadFieldApps();
  if (view === "signing") loadSigningApps();
  if (view === "oversight") loadOversightAndBenchmark();
}

function goHome() {
  if (!currentUser) {
    navigateTo("auth");
  } else {
    navigateTo(ROLE_META[currentUser.role]?.defaultView || "auth");
  }
}

window.addEventListener("hashchange", () => {
  const target = window.location.hash.replace("#", "").trim();
  if (target) navigateTo(target, false);
});

/* -----------------------------------------------------------------------
   BOOT & BACKEND DETECTION
   ----------------------------------------------------------------------- */
async function boot() {
  populateHobliSelects();
  setSelectedRole("citizen");
  setAuthMode("signin");
  setSimScore(12);
  loadPreset("green");
  updateHeaderForUser();

  try {
    const res = await fetch(`${API_BASE}/`);
    if (!res.ok) throw new Error("API error");
    apiOnline = true;
    $("api-dot").className = "dot ok";
    $("api-label").textContent = "Backend connected";
  } catch (_) {
    apiOnline = false;
    $("api-dot").className = "dot sandbox";
    $("api-label").textContent = "Sandbox mode";
  }

  if (authToken) {
    if (apiOnline && !authToken.startsWith("sandbox:")) {
      try {
        const me = await apiFetch("/api/auth/me");
        currentUser = me.user;
        updateHeaderForUser();
      } catch (_) {
        authToken = null;
        currentUser = null;
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        updateHeaderForUser();
      }
    } else if (authToken.startsWith("sandbox:")) {
      const uname = authToken.replace("sandbox:", "");
      const found = getSandboxUsers().find(u => u.username === uname);
      if (found) {
        currentUser = found;
        updateHeaderForUser();
      }
    }
  }

  const initialHash = window.location.hash.replace("#", "").trim();
  if (initialHash) {
    navigateTo(initialHash, false);
  } else {
    goHome();
  }
}

/* -----------------------------------------------------------------------
   CITIZEN PORTAL
   ----------------------------------------------------------------------- */
function loadPreset(key) {
  activePresetKey = key;
  const p = PRESETS[key];
  if (!p) return;

  document.querySelectorAll("[data-preset]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.preset === key);
  });

  $("f-name").value = p.applicant_name;
  $("f-kutumba").value = p.kutumba_id;
  $("f-survey").value = p.survey_no;
  $("f-village").value = p.village;
  $("f-hobli").value = p.hobli;
  $("f-income").value = p.declared_income;
  $("attach-sample-btn").textContent = `Attach ${p.sample}`;
}

async function attachCurrentPresetSample() {
  const p = PRESETS[activePresetKey] || PRESETS.green;
  if (!apiOnline) {
    showToast(`Simulated sample scan '${p.sample}' attached for sandbox evaluation.`, "info");
    $("file-preview-name").textContent = p.sample;
    $("file-preview-img").src = "data:image/svg+xml;utf8," + encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='80'><rect width='120' height='80' fill='#0D1D25'/><text x='10' y='35' fill='#EAD95A' font-size='10' font-family='monospace'>FORM-C SCAN</text><text x='10' y='52' fill='#D59D80' font-size='8' font-family='monospace'>${p.kutumba_id}</text></svg>`
    );
    $("file-preview-box").classList.remove("hidden");
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/static/samples/${p.sample}`);
    if (!res.ok) throw new Error("Sample scan not found");
    const blob = await res.blob();
    const file = new File([blob], p.sample, { type: "image/png" });
    const dt = new DataTransfer();
    dt.items.add(file);
    $("f-file").files = dt.files;
    previewSelectedFile(file);
    showToast(`Attached sample certificate '${p.sample}' for forensic extraction.`, "info");
  } catch (err) {
    showToast(err.message, "error");
  }
}

function previewSelectedFile(file) {
  const box = $("file-preview-box");
  if (!file) {
    box.classList.add("hidden");
    return;
  }
  $("file-preview-name").textContent = file.name;
  const reader = new FileReader();
  reader.onload = ev => {
    $("file-preview-img").src = ev.target.result;
    box.classList.remove("hidden");
  };
  reader.readAsDataURL(file);
}

function clearAttachedFile() {
  $("f-file").value = "";
  $("file-preview-box").classList.add("hidden");
}

function evaluateSandboxApplication(form) {
  const isBlur = activePresetKey === "yellow_blur";
  const isSpell = activePresetKey === "yellow_spell";
  const isTamper = activePresetKey === "red_income" || form.declared_income < 40000;
  const isDispute = activePresetKey === "red_rccms" || form.survey_no === "46/3";

  let risk_score = 10;
  let ocr_confidence = 0.96;
  let tamper_score = 9.0;
  const reasons = [];
  const xai = [];

  if (isBlur) {
    risk_score = 44;
    ocr_confidence = 0.63;
    reasons.push("LOW_OCR_CONFIDENCE (63%): Routed to Desk Check instead of fraud penalty");
    xai.push({ feature: "OCR Confidence Gate", impact: 34, detail: "Confidence 0.63 < 0.75" });
  }
  if (isSpell) {
    risk_score = 38;
    reasons.push("NAME_VARIANCE (79% match): Minor Kannada-English transliteration difference");
    xai.push({ feature: "Fuzzy Name Match", impact: 24, detail: "79% similarity" });
  }
  if (isTamper) {
    risk_score = 86;
    tamper_score = 81.5;
    reasons.push(`KUTUMBA_INCOME_MISMATCH: Declared Rs. ${form.declared_income.toLocaleString()} vs Kutumba Rs. 90,000`);
    reasons.push("HIGH_ELA_TAMPER (81.5/100): Localized pixel residual anomaly detected");
    xai.push({ feature: "Kutumba Income Check", impact: 42, detail: "Income deviation" });
    xai.push({ feature: "ELA Visual Tamper Score", impact: 36, detail: "Residual spike 81.5/100" });
  }
  if (isDispute) {
    risk_score = 91;
    reasons.push(`ACTIVE_RCCMS_DISPUTE (RCCMS-2026-01): Boundary & Tenancy Dispute on Survey ${form.survey_no}`);
    xai.push({ feature: "RCCMS Court Dispute", impact: 48, detail: "Active court dispute" });
  }
  if (!reasons.length) {
    reasons.push("All document fields match Bhoomi, Kutumba, RCCMS & GIS jurisdiction");
    xai.push({ feature: "Kutumba Income Match", impact: -14, detail: "Income within tolerance" });
    xai.push({ feature: "ELA Visual Forensics", impact: -6, detail: "Clean ELA profile (9/100)" });
  }

  const queue = risk_score <= 30 ? "Green: Fast-track" : risk_score <= 70 ? "Yellow: Desk check" : "Red: Field visit";
  return {
    app_id: `APP-2026-${Math.floor(101 + Math.random() * 890)}`,
    owner_username: currentUser.username,
    ...form,
    ocr_confidence,
    tamper_score,
    risk_score,
    ml_high_risk_prob: Number((risk_score / 100).toFixed(2)),
    queue,
    status: "Pending",
    reason_codes: reasons,
    xai_contributions: xai,
    field_notes: "",
    officer_remarks: ""
  };
}

async function submitApplication(e) {
  e.preventDefault();
  const btn = $("apply-submit");
  const form = {
    applicant_name: $("f-name").value.trim(),
    kutumba_id: $("f-kutumba").value.trim(),
    survey_no: $("f-survey").value.trim(),
    village: $("f-village").value.trim(),
    hobli: $("f-hobli").value,
    declared_income: Number($("f-income").value)
  };

  btn.disabled = true;
  try {
    if (apiOnline) {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      const fileInput = $("f-file");
      if (fileInput.files && fileInput.files[0]) {
        fd.append("file", fileInput.files[0]);
      }
      const data = await apiFetch("/api/apply", { method: "POST", body: fd });
      renderTriageResult(data);
      showToast(`Application ${data.app_id} analysed and routed to ${queueMeta(data.queue).label}.`, "success");
      await loadCitizenApps();
      return;
    }

    const newApp = evaluateSandboxApplication(form);
    const apps = getSandboxApps();
    apps.unshift(newApp);
    setSandboxApps(apps);
    renderTriageResult(newApp);
    showToast(`Application ${newApp.app_id} analysed and routed to ${queueMeta(newApp.queue).label}.`, "success");
    await loadCitizenApps();
  } catch (err) {
    showToast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

function renderTriageResult(data) {
  $("triage-placeholder")?.classList.add("hidden");
  $("triage-result")?.classList.remove("hidden");

  const meta = queueMeta(data.queue);
  $("res-lane-box").className = `lane-box lane-${meta.tone}`;
  $("res-queue").textContent = meta.label;
  $("res-appid").textContent = data.app_id;
  $("res-lane-note").textContent = meta.note;

  $("res-score").textContent = data.risk_score;
  $("res-ocr").textContent = `${Math.round((data.ocr_confidence || 0) * 100)}%`;
  $("res-tamper").textContent = `${data.tamper_score}/100`;
  $("res-ml").textContent = data.ml_high_risk_prob ?? "0.04";

  renderXaiBars("res-xai", data.xai_contributions);
  $("res-reasons").innerHTML = (data.reason_codes || []).map(r => `<li>${esc(r)}</li>`).join("");
}

async function loadCitizenApps() {
  if (!currentUser || currentUser.role !== "citizen") return;
  const tbody = $("citizen-table-body");
  tbody.innerHTML = `<tr><td colspan="5" class="loading">Loading your applications…</td></tr>`;

  if (apiOnline) {
    try {
      const data = await apiFetch("/api/applications");
      allApps = data.applications || [];
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="5" class="state error"><b>Could not load applications</b>${esc(err.message)}</td></tr>`;
      showToast(err.message, "error");
      return;
    }
  } else {
    allApps = getSandboxApps().filter(a => a.owner_username === currentUser.username);
  }

  citizenCertByAppId.clear();
  if (!allApps.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="state"><b>No applications yet</b>Submit an application above to see its risk assessment here.</td></tr>`;
    return;
  }

  tbody.innerHTML = allApps.map(app => {
    let certCell;
    if (app.issued_certificate) {
      citizenCertByAppId.set(app.app_id, app.issued_certificate);
      certCell = `<button type="button" class="link" onclick="openCertModalForApp('${esc(app.app_id)}')">View QR</button>`;
    } else if (app.status === "Rejected") {
      certCell = `<span class="muted">${esc(app.officer_remarks || "Rejected")}</span>`;
    } else {
      certCell = `<span class="muted">Under review</span>`;
    }

    return `
      <tr>
        <td class="mono">${esc(app.app_id)}</td>
        <td>${esc(app.applicant_name)}</td>
        <td>${queueBadgeHtml(app.queue)}</td>
        <td>${esc(app.status)}</td>
        <td>${certCell}</td>
      </tr>
    `;
  }).join("");
}

function openCertModalForApp(appId) {
  const cert = citizenCertByAppId.get(appId);
  if (cert) openCertModal(cert);
}

function openCertModal(cert) {
  modalCertPayload = {
    cert_id: cert.cert_id,
    app_id: cert.app_id,
    applicant_name: cert.applicant_name,
    verified_income: cert.verified_income,
    hobli: cert.hobli,
    payload_hash: cert.payload_hash,
    signature: cert.signature
  };
  const wrap = $("modal-qr-wrap");
  if (cert.qr_image_path && apiOnline) {
    wrap.innerHTML = `<img src="${API_BASE}${esc(cert.qr_image_path)}" alt="Certificate QR" class="qr-img" />`;
  } else {
    wrap.innerHTML = buildDeterministicQrSvg(cert.payload_hash || cert.cert_id);
  }
  $("modal-cert-id").textContent = cert.cert_id;
  $("modal-cert-meta").textContent = `${cert.applicant_name} · Verified income ${formatInr(cert.verified_income)} · ${cert.hobli} Hobli`;

  const dlg = $("cert-modal");
  if (typeof dlg.showModal === "function") {
    if (!dlg.open) dlg.showModal();
  } else {
    dlg.setAttribute("open", "");
  }
}

function closeCertModal() {
  const dlg = $("cert-modal");
  if (typeof dlg.close === "function") {
    if (dlg.open) dlg.close();
  } else {
    dlg.removeAttribute("open");
  }
}

function verifyModalCert() {
  if (!modalCertPayload) return;
  closeCertModal();
  $("qr-input").value = JSON.stringify(modalCertPayload, null, 2);
  navigateTo("verifier");
  verifyQrNow();
}

/* -----------------------------------------------------------------------
   RI / VA FIELD OFFICER MODULE
   ----------------------------------------------------------------------- */
function setFieldTab(tab) {
  fieldStatusTab = tab;
  $("field-tab-pending")?.classList.toggle("active", tab === "Pending");
  $("field-tab-endorsed")?.classList.toggle("active", tab === "Field Endorsed");
  renderFieldQueue();
}

async function loadFieldApps() {
  if (!currentUser || currentUser.role !== "ri_va") return;
  const grid = $("field-cards-grid");
  grid.innerHTML = `<div class="loading">Loading field verification queue…</div>`;

  if (apiOnline) {
    try {
      const data = await apiFetch("/api/applications");
      allApps = data.applications || [];
    } catch (err) {
      grid.innerHTML = `<div class="state error"><b>Could not load field queue</b>${esc(err.message)}</div>`;
      showToast(err.message, "error");
      return;
    }
  } else {
    allApps = getSandboxApps();
  }
  renderFieldQueue();
}

function renderFieldQueue() {
  const pendingRed = allApps.filter(a => a.queue.startsWith("Red") && a.status === "Pending");
  $("field-count").textContent = pendingRed.length;

  const list = fieldStatusTab === "Pending"
    ? pendingRed
    : allApps.filter(a => a.status === "Field Endorsed");

  const grid = $("field-cards-grid");
  if (!list.length) {
    grid.innerHTML = `<div class="state"><b>Nothing in this queue</b>No applications currently marked ${esc(fieldStatusTab)}.</div>`;
    return;
  }

  grid.innerHTML = list.map(app => `
    <article class="case">
      <div class="row between" style="align-items:flex-start">
        <div>
          <h3>${esc(app.applicant_name)}</h3>
          <p class="hint mono">${esc(app.app_id)} · Survey ${esc(app.survey_no)} · ${esc(app.village)}, ${esc(app.hobli)} · Risk ${app.risk_score}</p>
        </div>
        ${queueBadgeHtml(app.queue)}
      </div>
      <ul class="flags">
        ${(app.reason_codes || []).map(r => `<li>${esc(r)}</li>`).join("")}
      </ul>
      ${app.status === "Pending" ? `
        <div class="case-form">
          <div>
            <label for="endorse-type-${esc(app.app_id)}">Finding</label>
            <select id="endorse-type-${esc(app.app_id)}">
              <option value="Field Verified - Clear">Verified: clear</option>
              <option value="Discrepancy Confirmed - Hold">Discrepancy confirmed: hold</option>
              <option value="Escalate to Tahsildar Hearing">Escalate to Tahsildar hearing</option>
            </select>
          </div>
          <div>
            <label for="note-${esc(app.app_id)}">Inspection notes</label>
            <input id="note-${esc(app.app_id)}" class="input" type="text" placeholder="What you observed" />
          </div>
          <button type="button" class="btn btn-ghost" onclick="submitFieldEndorse('${esc(app.app_id)}')">Endorse and forward</button>
        </div>
      ` : `
        <p class="verdict v-ok">✓ ${esc(app.field_notes || "Endorsed and forwarded to DA Signing Desk")}</p>
      `}
    </article>
  `).join("");
}

async function submitFieldEndorse(appId) {
  const noteEl = $(`note-${appId}`);
  const typeEl = $(`endorse-type-${appId}`);
  const notes = noteEl?.value.trim() || "Physical spot inspection completed; boundaries and residence verified.";
  const endorsement = typeEl ? typeEl.value : "Field Verified - Clear";

  if (apiOnline) {
    try {
      await apiFetch(`/api/field-endorse/${appId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field_notes: notes, endorsement })
      });
      showToast(`Application ${appId} endorsed and forwarded to the DA Signing Desk.`, "success");
      await loadFieldApps();
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  const apps = getSandboxApps();
  const target = apps.find(a => a.app_id === appId);
  if (target) {
    target.status = "Field Endorsed";
    target.field_notes = `[${endorsement}] ${notes} (by ${currentUser.full_name})`;
    setSandboxApps(apps);
  }
  showToast(`Application ${appId} endorsed and forwarded to the DA Signing Desk.`, "success");
  await loadFieldApps();
}

/* -----------------------------------------------------------------------
   DA SIGNING DESK MODULE
   ----------------------------------------------------------------------- */
function setSigningFilter(f) {
  signingFilter = f;
  ["ALL", "Green", "Yellow", "Red"].forEach(k => {
    $(`sig-flt-${k}`)?.classList.toggle("active", k === f);
  });
  renderSigningList();
}

async function loadSigningApps() {
  if (!currentUser || currentUser.role !== "da") return;
  const list = $("signing-list");
  list.innerHTML = `<div class="loading">Loading signing queue…</div>`;

  if (apiOnline) {
    try {
      const data = await apiFetch("/api/applications");
      allApps = data.applications || [];
    } catch (err) {
      list.innerHTML = `<div class="state error"><b>Could not load cases</b>${esc(err.message)}</div>`;
      showToast(err.message, "error");
      return;
    }
  } else {
    allApps = getSandboxApps();
  }
  renderSigningList();
}

function renderSigningList() {
  const list = $("signing-list");
  const q = ($("signing-search")?.value || "").trim().toLowerCase();
  const filtered = allApps.filter(a => {
    const queueOk = signingFilter === "ALL" || a.queue.startsWith(signingFilter);
    const searchOk = !q || a.app_id.toLowerCase().includes(q) || a.applicant_name.toLowerCase().includes(q) || a.hobli.toLowerCase().includes(q);
    return queueOk && searchOk;
  });

  if (!filtered.length) {
    list.innerHTML = `<div class="state"><b>No matching applications</b>Adjust your filter or search query.</div>`;
    return;
  }

  list.innerHTML = filtered.slice(0, 40).map(app => `
    <button type="button" class="item ${selectedAppId === app.app_id ? "active" : ""}" onclick="selectDossier('${esc(app.app_id)}')">
      <div class="r1"><b>${esc(app.applicant_name)}</b><span class="mono">${app.risk_score}</span></div>
      <div class="r2"><span class="mono">${esc(app.app_id)}</span><span>${esc(app.status)}</span></div>
      <div style="margin-top:4px">${queueBadgeHtml(app.queue)}</div>
    </button>
  `).join("");
}

async function selectDossier(appId) {
  selectedAppId = appId;
  renderSigningList();
  $("dossier-empty")?.classList.add("hidden");
  $("dossier-content")?.classList.remove("hidden");
  $("issued-cert-card")?.classList.add("hidden");

  let app, regs, cert;
  if (apiOnline) {
    try {
      const data = await apiFetch(`/api/applications/${appId}`);
      app = data.application;
      regs = data.registries || {};
      cert = data.issued_certificate;
    } catch (err) {
      showToast(err.message, "error");
      return;
    }
  } else {
    app = getSandboxApps().find(a => a.app_id === appId);
    if (!app) return;
    const isHigh = app.risk_score >= 71;
    regs = {
      kutumba: { verified_annual_income: isHigh ? 90000 : app.declared_income },
      bhoomi: { owner_name: app.applicant_name, land_acres: 1.75 },
      rccms_dispute: app.survey_no === "46/3" ? { case_id: "RCCMS-2026-01", dispute_type: "Boundary & Tenancy Dispute" } : null,
      gis_jurisdiction: { village: app.village, hobli: app.hobli }
    };
    cert = app.issued_certificate || null;
  }

  $("dos-appid").textContent = app.app_id;
  $("dos-name").textContent = app.applicant_name;
  $("dos-meta").textContent = `Kutumba ${app.kutumba_id} · Survey ${app.survey_no} · ${app.village}, ${app.hobli}`;
  $("dos-score").textContent = app.risk_score;
  $("dos-queue-badge").innerHTML = queueBadgeHtml(app.queue);

  const statusEl = $("dos-status");
  statusEl.textContent = app.status;
  statusEl.className = app.status === "Approved" ? "verdict v-ok"
    : app.status === "Rejected" ? "verdict v-bad"
    : app.status === "Field Endorsed" ? "verdict v-warn"
    : "hint";

  const notesWrap = $("dos-notes-wrap");
  if (app.field_notes) {
    $("dos-field-notes").textContent = app.field_notes;
    notesWrap?.classList.remove("hidden");
  } else {
    $("dos-field-notes").textContent = "";
    notesWrap?.classList.add("hidden");
  }
  $("dos-remarks").value = app.officer_remarks || "";

  const k = regs.kutumba;
  const b = regs.bhoomi;
  const d = regs.rccms_dispute;
  const g = regs.gis_jurisdiction;

  const incMatch = k && Math.abs(app.declared_income - k.verified_annual_income) / Math.max(k.verified_annual_income, 1) <= 0.25;
  const gisMatch = g && g.hobli.toLowerCase() === app.hobli.toLowerCase();

  $("dos-registry-rows").innerHTML = `
    <tr>
      <td>Kutumba income</td>
      <td class="mono">${formatInr(app.declared_income)}</td>
      <td class="mono">${k ? formatInr(k.verified_annual_income) : "Not found"}</td>
      <td><span class="verdict ${incMatch ? "v-ok" : "v-bad"}">${incMatch ? "✓ Match" : "✗ Mismatch"}</span></td>
    </tr>
    <tr>
      <td>Bhoomi RTC</td>
      <td class="mono">Survey ${esc(app.survey_no)}</td>
      <td>${b ? `${esc(b.owner_name)} (${b.land_acres} ac)` : "Missing"}</td>
      <td><span class="verdict ${b ? "v-ok" : "v-warn"}">${b ? "✓ Verified" : "Missing"}</span></td>
    </tr>
    <tr>
      <td>RCCMS court records</td>
      <td>No dispute claimed</td>
      <td>${d ? `${esc(d.case_id)} (${esc(d.dispute_type)})` : "Clear — no active case"}</td>
      <td><span class="verdict ${!d ? "v-ok" : "v-bad"}">${!d ? "✓ Clear" : "✗ Disputed"}</span></td>
    </tr>
    <tr>
      <td>GIS Hobli</td>
      <td>${esc(app.village)} &rarr; ${esc(app.hobli)}</td>
      <td>${g ? `${esc(g.village)} &rarr; ${esc(g.hobli)}` : "Unmapped"}</td>
      <td><span class="verdict ${gisMatch ? "v-ok" : "v-bad"}">${gisMatch ? "✓ Match" : "✗ Mismatch"}</span></td>
    </tr>
  `;

  $("dos-reasons").innerHTML = (app.reason_codes || []).map(r => `<li>${esc(r)}</li>`).join("");
  renderXaiBars("dos-xai", app.xai_contributions);

  if (cert) {
    showIssuedCert({ ...cert, qr_image_url: cert.qr_image_path });
  }
}

function showIssuedCert(cert) {
  lastIssuedCertPayload = {
    cert_id: cert.cert_id,
    app_id: cert.app_id,
    applicant_name: cert.applicant_name,
    verified_income: cert.verified_income,
    hobli: cert.hobli,
    payload_hash: cert.payload_hash,
    signature: cert.signature
  };
  $("issued-cert-card").classList.remove("hidden");
  $("issued-cert-id").textContent = cert.cert_id;
  $("issued-hash").textContent = cert.payload_hash;
  const wrap = $("issued-qr-wrap");
  if (cert.qr_image_url && apiOnline) {
    wrap.innerHTML = `<img src="${API_BASE}${esc(cert.qr_image_url)}" alt="Signed QR" class="qr-img" />`;
  } else {
    wrap.innerHTML = buildDeterministicQrSvg(cert.payload_hash);
  }
  const sampleBtn = $("load-sample-btn");
  if (sampleBtn) sampleBtn.textContent = "Load last issued certificate";
}

async function submitDecision(decision) {
  if (!selectedAppId) return;
  const remarksInput = $("dos-remarks");
  const remarks = remarksInput.value.trim();
  const activeApp = allApps.find(a => a.app_id === selectedAppId);

  if (decision === "Rejected" && !remarks) {
    showToast("Official remarks are mandatory before rejecting an application.", "error");
    remarksInput.focus();
    return;
  }

  if (decision === "Approved" && activeApp?.queue?.startsWith("Red") && activeApp.status === "Pending" && !remarks) {
    showToast("Red-lane case has not been Field Endorsed yet; enter explicit DA override remarks to proceed.", "error");
    remarksInput.focus();
    return;
  }

  if (decision === "Rejected") {
    const confirmed = await confirmAction({
      title: `Reject ${selectedAppId}?`,
      body: `This will reject the application with your remarks: "${remarks}".`,
      okLabel: "Reject application",
      danger: true
    });
    if (!confirmed) return;
  }

  if (apiOnline) {
    try {
      const data = await apiFetch(`/api/decide/${selectedAppId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, remarks })
      });
      await loadSigningApps();
      await selectDossier(selectedAppId);
      if (data.certificate) showIssuedCert(data.certificate);
      showToast(`Application ${selectedAppId} marked ${decision}.`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  const apps = getSandboxApps();
  const target = apps.find(a => a.app_id === selectedAppId);
  if (!target) return;
  target.status = decision;
  target.officer_remarks = remarks || `Verified and digitally signed by ${currentUser.full_name}.`;

  if (decision === "Approved") {
    const cert_id = `CERT-KA-${Math.random().toString(16).slice(2, 10).toUpperCase()}`;
    const canonical = JSON.stringify({
      cert_id,
      app_id: target.app_id,
      applicant_name: target.applicant_name,
      verified_income: Number(target.declared_income),
      hobli: target.hobli
    });
    const payload_hash = await computeSha256Hex(canonical);
    const signature = await computeSha256Hex(`SAKSHYA_SEAL:${payload_hash}`);
    target.issued_certificate = {
      cert_id,
      app_id: target.app_id,
      applicant_name: target.applicant_name,
      verified_income: Number(target.declared_income),
      hobli: target.hobli,
      payload_hash,
      signature
    };
  }

  setSandboxApps(apps);
  await loadSigningApps();
  await selectDossier(selectedAppId);
  showToast(`Application ${selectedAppId} marked ${decision}.`, "success");
}

function sendCertToVerifier() {
  if (!lastIssuedCertPayload) return;
  $("qr-input").value = JSON.stringify(lastIssuedCertPayload, null, 2);
  navigateTo("verifier");
  verifyQrNow();
}

/* -----------------------------------------------------------------------
   AC / DC OVERSIGHT & BENCHMARK MODULE
   ----------------------------------------------------------------------- */
async function loadOversightAndBenchmark() {
  if (!currentUser || currentUser.role !== "oversight") return;
  let metrics, bench;

  if (apiOnline) {
    try {
      [metrics, bench] = await Promise.all([
        apiFetch("/api/oversight/metrics"),
        apiFetch("/api/benchmark")
      ]);
    } catch (err) {
      showToast(err.message, "error");
      return;
    }
  } else {
    metrics = {
      summary: {
        total_applications: 100,
        green_fast_track: 50,
        yellow_desk_check: 25,
        red_field_visit: 25,
        approved: 0,
        rejected: 0,
        field_endorsed: 0,
        sakala_sla_compliance_pct: 94.2
      },
      hobli_breakdown: [
        { hobli: "Kengeri", avg_risk: 22, total_apps: 24, pending_apps: 6, high_risk_apps: 3 },
        { hobli: "Yelahanka", avg_risk: 36, total_apps: 22, pending_apps: 8, high_risk_apps: 5 },
        { hobli: "Bidadi", avg_risk: 52, total_apps: 20, pending_apps: 9, high_risk_apps: 7 },
        { hobli: "Nelamangala", avg_risk: 29, total_apps: 18, pending_apps: 5, high_risk_apps: 4 },
        { hobli: "Anekal", avg_risk: 48, total_apps: 16, pending_apps: 7, high_risk_apps: 6 }
      ],
      recent_audit_logs: [
        { actor_role: "DA", action: "CERT_ISSUED", details: "Signed SHA-256 QR issued for APP-2026-001", timestamp: "2026-11-30T10:14:22" },
        { actor_role: "RI_VA", action: "FIELD_ENDORSED", details: "Spot verification completed in Bidadi Hobli", timestamp: "2026-11-30T09:48:11" },
        { actor_role: "SYSTEM", action: "RBAC_GUARD", details: "Blocked cross-role dashboard probe from Citizen session", timestamp: "2026-11-30T09:12:05" }
      ]
    };
    bench = {
      manual_baseline: { avg_turnaround_days: 6.8 },
      sakshya_results: {
        field_visits_avoided_pct: 75,
        fast_track_share_pct: 50,
        planted_fraud_recall_pct: 100,
        days_saved_per_application: 4.9,
        avg_turnaround_days: 1.9
      }
    };
  }

  const s = metrics.summary;
  const tot = Math.max(s.total_applications, 1);
  const gPct = Math.round((s.green_fast_track / tot) * 100);
  const yPct = Math.round((s.yellow_desk_check / tot) * 100);
  const rPct = Math.round((s.red_field_visit / tot) * 100);

  $("kpi-total").textContent = s.total_applications;
  $("kpi-green").textContent = `${gPct}%`;
  $("kpi-yellow").textContent = `${yPct}%`;
  $("kpi-red").textContent = `${rPct}%`;
  $("kpi-sla").textContent = `${s.sakala_sla_compliance_pct}%`;

  $("dist-bar").innerHTML = `
    <div style="width:${(s.green_fast_track / tot) * 100}%;background:#3F7A55" title="Fast-track ${gPct}%"></div>
    <div style="width:${(s.yellow_desk_check / tot) * 100}%;background:#B58A12" title="Desk check ${yPct}%"></div>
    <div style="width:${(s.red_field_visit / tot) * 100}%;background:#A8321E" title="Field verification ${rPct}%"></div>
  `;

  $("decision-stats").innerHTML = `
    <span class="muted">Officer decisions:</span>
    <span><b>Approved ${s.approved ?? 0}</b></span>
    <span><b>Rejected ${s.rejected ?? 0}</b></span>
    <span><b>Field endorsed ${s.field_endorsed ?? 0}</b></span>
  `;

  const r = bench.sakshya_results;
  $("benchmark-grid").innerHTML = `
    <div>
      <span>Field visits avoided</span>
      <b>${r.field_visits_avoided_pct}%</b>
      <small>Manual baseline: 0%</small>
    </div>
    <div>
      <span>Fast-track share</span>
      <b>${r.fast_track_share_pct}%</b>
      <small>Reach the signing desk without a visit</small>
    </div>
    <div>
      <span>Planted fraud recall</span>
      <b>${r.planted_fraud_recall_pct}%</b>
      <small>Tampered and disputed cases caught</small>
    </div>
    <div>
      <span>Average turnaround</span>
      <b>${r.avg_turnaround_days} days</b>
      <small>${bench.manual_baseline.avg_turnaround_days} days manual · ${r.days_saved_per_application} days saved per application</small>
    </div>
  `;

  $("hobli-grid").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Hobli</th>
          <th class="num">Applications</th>
          <th class="num">Pending</th>
          <th class="num">High risk</th>
          <th class="num">Avg risk</th>
        </tr>
      </thead>
      <tbody>
        ${(metrics.hobli_breakdown || []).map(h => `
          <tr>
            <th>${esc(h.hobli)}</th>
            <td class="num">${h.total_apps}</td>
            <td class="num">${h.pending_apps}</td>
            <td class="num">${h.high_risk_apps}</td>
            <td class="num">${h.avg_risk}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;

  $("audit-feed").innerHTML = (metrics.recent_audit_logs || []).map(l => `
    <div>
      <div>
        <span class="mono">[${esc(l.actor_role)}]</span>
        <b>${esc(l.action)}</b>
        <span class="muted"> · ${esc(l.details)}</span>
      </div>
      <span class="muted mono">${esc((l.timestamp || "").replace("T", " "))}</span>
    </div>
  `).join("");
}

/* -----------------------------------------------------------------------
   PUBLIC QR VERIFIER
   ----------------------------------------------------------------------- */
async function buildDemoSampleCert() {
  const base = {
    cert_id: DEMO_CERT_ID,
    app_id: "APP-2026-001",
    applicant_name: "Manjula Naik",
    verified_income: 110000,
    hobli: "Kengeri"
  };
  const payload_hash = await computeSha256Hex(JSON.stringify(base));
  const signature = await computeSha256Hex(`SAKSHYA_SEAL:${payload_hash}`);
  return { ...base, payload_hash, signature };
}

async function loadSampleSignedQr() {
  const sample = lastIssuedCertPayload || await buildDemoSampleCert();
  $("qr-input").value = JSON.stringify(sample, null, 2);
  if (!lastIssuedCertPayload && apiOnline) {
    showToast("Loaded offline demo certificate. Approve a case on the DA Signing Desk to verify a live ledger certificate.", "info");
  }
  await verifyQrNow();
}

function simulateTamperAttack() {
  const raw = $("qr-input").value.trim();
  if (!raw) {
    showToast("Load a sample or issued certificate first to simulate tampering.", "info");
    return;
  }
  try {
    const obj = JSON.parse(raw);
    obj.verified_income = Number(obj.verified_income) + 1;
    $("qr-input").value = JSON.stringify(obj, null, 2);
    verifyQrNow();
  } catch (_) {
    showToast("Invalid JSON in certificate data box.", "error");
  }
}

function renderVerifyOutcome(box, valid, status, reason, cert) {
  box.classList.remove("hidden");
  box.className = `vresult ${valid ? "ok" : "bad"}`;
  const detailLine = cert
    ? `<p class="hint mono">Holder: ${esc(cert.applicant_name)} · Verified income: ${formatInr(cert.verified_income)} · Hobli: ${esc(cert.hobli)}</p>`
    : "";
  box.innerHTML = `
    <div class="t">${valid ? "✓" : "✕"} ${esc(status)}</div>
    <p>${esc(reason)}</p>
    ${detailLine}
  `;
}

async function verifyLocalSeal(obj, box) {
  const canonical = JSON.stringify({
    cert_id: obj.cert_id,
    app_id: obj.app_id,
    applicant_name: obj.applicant_name,
    verified_income: Number(obj.verified_income),
    hobli: obj.hobli
  });
  const recomputedHash = await computeSha256Hex(canonical);
  const expectedSig = await computeSha256Hex(`SAKSHYA_SEAL:${recomputedHash}`);

  if (recomputedHash === obj.payload_hash && expectedSig === obj.signature) {
    renderVerifyOutcome(box, true, "AUTHENTIC_VERIFIED", "SHA-256 digest & digital seal verified intact.", obj);
  } else {
    renderVerifyOutcome(box, false, "TAMPERED_OR_FORGED", "SHA-256 hash or digital seal mismatch — certificate fields have been altered after issuance.", null);
  }
}

async function verifyQrNow() {
  const raw = $("qr-input").value.trim();
  const box = $("qr-verify-result");
  if (!raw) return;

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (_) {
    showToast("Invalid JSON payload.", "error");
    return;
  }

  // Built-in demo sample certificate is signed locally when no live DA cert has been issued yet.
  if (apiOnline && parsed.cert_id !== DEMO_CERT_ID) {
    try {
      const data = await apiFetch("/api/verify-qr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qr_json: raw })
      });
      renderVerifyOutcome(box, Boolean(data.valid), data.status, data.reason, data.valid ? data.certificate : null);
    } catch (err) {
      showToast(err.message, "error");
    }
    return;
  }

  await verifyLocalSeal(parsed, box);
}

boot();

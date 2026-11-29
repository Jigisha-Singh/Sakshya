import hashlib
import hmac
import io
import json
import os
import random
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont, PngImagePlugin

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "sakshya.db"
SAMPLE_DIR = BASE_DIR / "sample_uploads"
QR_DIR = BASE_DIR / "static" / "qr"
VAULT_DIR = BASE_DIR / "vault"


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
    return f"{salt.hex()}:{digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt_hex, digest_hex = stored.split(":", 1)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 200_000)
    return hmac.compare_digest(actual, expected)


def get_conn():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _load_font(size: int, bold: bool = False):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "arialbd.ttf" if bold else "arial.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size=size)
        except Exception:
            continue
    return ImageFont.load_default()


def init_db():
    for d in (SAMPLE_DIR, QR_DIR, VAULT_DIR):
        d.mkdir(parents=True, exist_ok=True)

    conn = get_conn()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS bhoomi_records (
            survey_no TEXT PRIMARY KEY,
            owner_name TEXT,
            village TEXT,
            hobli TEXT,
            taluk TEXT,
            land_acres REAL,
            land_type TEXT
        );

        CREATE TABLE IF NOT EXISTS kutumba_records (
            kutumba_id TEXT PRIMARY KEY,
            head_name TEXT,
            member_name TEXT,
            caste TEXT,
            verified_annual_income INTEGER,
            village TEXT,
            hobli TEXT
        );

        CREATE TABLE IF NOT EXISTS rccms_disputes (
            case_id TEXT PRIMARY KEY,
            survey_no TEXT,
            party_name TEXT,
            dispute_type TEXT,
            status TEXT
        );

        CREATE TABLE IF NOT EXISTS gis_jurisdiction (
            village TEXT PRIMARY KEY,
            hobli TEXT,
            taluk TEXT
        );

        CREATE TABLE IF NOT EXISTS applications (
            app_id TEXT PRIMARY KEY,
            applicant_name TEXT,
            kutumba_id TEXT,
            survey_no TEXT,
            village TEXT,
            hobli TEXT,
            declared_income INTEGER,
            ocr_confidence REAL,
            tamper_score REAL,
            blur_score REAL,
            risk_score INTEGER,
            queue TEXT,
            status TEXT,
            reason_codes_json TEXT,
            xai_contributions_json TEXT,
            field_notes TEXT,
            officer_remarks TEXT,
            encrypted_doc_path TEXT,
            created_at TEXT,
            submitted_by_user_id TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS issued_certificates (
            cert_id TEXT PRIMARY KEY,
            app_id TEXT,
            applicant_name TEXT,
            verified_income INTEGER,
            hobli TEXT,
            payload_hash TEXT,
            signature TEXT,
            qr_image_path TEXT,
            issued_at TEXT
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            app_id TEXT,
            actor_role TEXT,
            action TEXT,
            details TEXT,
            timestamp TEXT
        );

        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            contact TEXT NOT NULL,
            role TEXT NOT NULL,
            role_label TEXT NOT NULL,
            hobli TEXT DEFAULT '',
            kutumba_id TEXT DEFAULT '',
            employee_id TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            role TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );
        """
    )

    cols = [r["name"] for r in cur.execute("PRAGMA table_info(applications)").fetchall()]
    if "submitted_by_user_id" not in cols:
        cur.execute("ALTER TABLE applications ADD COLUMN submitted_by_user_id TEXT DEFAULT ''")

    conn.commit()
    conn.close()


def seed_default_users(conn):
    cur = conn.cursor()
    now = datetime.now().isoformat(timespec="seconds")
    defaults = [
        (
            "USR-CIT-MANJULA",
            "manjula.citizen",
            "Manjula Naik",
            "manjula.naik@citizen.ka.in",
            "citizen",
            "Citizen Applicant",
            "Kengeri",
            "KTB-2026-1001",
            "",
            "Citizen@2026",
        ),
        (
            "USR-RIVA-KENGERI",
            "riva.kengeri",
            "Ramesh Hegde",
            "ri.kengeri@karnataka.gov.in",
            "ri_va",
            "RI / VA Field Officer",
            "Kengeri",
            "",
            "KA-REV-RIVA-104",
            "Field@2026",
        ),
        (
            "USR-DA-TAHSILDAR",
            "da.tahsildar",
            "Smt. Kavitha Rao",
            "da.tahsildar@karnataka.gov.in",
            "da",
            "DA (Desk Authority / Tahsildar)",
            "Bengaluru South",
            "",
            "KA-REV-DA-209",
            "Desk@2026",
        ),
        (
            "USR-DC-OVERSIGHT",
            "dc.oversight",
            "Dr. Harish Murthy",
            "dc.oversight@karnataka.gov.in",
            "oversight",
            "AC / DC District Oversight",
            "All Hoblis",
            "",
            "KA-REV-DC-001",
            "Oversight@2026",
        ),
    ]
    for uid, uname, fname, contact, role, rlabel, hobli, ktb, emp_id, pw in defaults:
        existing = cur.execute("SELECT id FROM users WHERE username = ?", (uname,)).fetchone()
        if not existing:
            cur.execute(
                """
                INSERT INTO users (id, username, full_name, contact, role, role_label, hobli, kutumba_id, employee_id, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (uid, uname, fname, contact, role, rlabel, hobli, ktb, emp_id, hash_password(pw), now),
            )
    cur.execute(
        "UPDATE applications SET submitted_by_user_id = 'USR-CIT-MANJULA' WHERE kutumba_id = 'KTB-2026-1001' AND (submitted_by_user_id IS NULL OR submitted_by_user_id = '')"
    )
    conn.commit()


def _render_sample_cert(
    filepath: Path,
    meta: dict,
    blur: bool = False,
    tamper_income_box: bool = False,
):
    img = Image.new("RGB", (880, 560), color=(248, 250, 252))
    draw = ImageDraw.Draw(img)

    f_title = _load_font(20, bold=True)
    f_sub = _load_font(14, bold=False)
    f_lbl = _load_font(15, bold=False)
    f_val = _load_font(16, bold=True)
    f_seal = _load_font(13, bold=True)

    # Border & Karnataka Revenue Header
    draw.rectangle([16, 16, 864, 544], outline=(16, 76, 100), width=4)
    draw.rectangle([16, 16, 864, 102], fill=(13, 29, 37))
    draw.text((40, 30), "GOVERNMENT OF KARNATAKA  |  REVENUE DEPARTMENT", fill=(232, 197, 104), font=f_title)
    draw.text((40, 64), "SAKSHYA PILOT - FORM-C INCOME CERTIFICATE ENCLOSURE", fill=(198, 198, 208), font=f_sub)

    rows = [
        ("Applicant Name", meta["applicant_name"]),
        ("Kutumba Family ID", meta["kutumba_id"]),
        ("Bhoomi Survey No.", meta["survey_no"]),
        ("Village / Hobli", f"{meta['village']} / {meta['hobli']}"),
        ("Declared Annual Income", f"Rs. {meta['declared_income']:,} /-"),
        ("Certificate Purpose", "Higher Education & State Welfare Scheme"),
    ]
    y = 132
    for label, val in rows:
        draw.text((45, y), f"{label}:", fill=(71, 85, 105), font=f_lbl)
        draw.text((310, y), str(val), fill=(15, 23, 42), font=f_val)
        draw.line([(45, y + 34), (835, y + 34)], fill=(226, 232, 240), width=1)
        y += 54

    # Official Seal Circle
    draw.ellipse([650, 395, 805, 510], outline=(16, 76, 100), width=3)
    draw.text((682, 434), "TAHSILDAR\nSEAL & SIGN", fill=(16, 76, 100), font=f_seal)

    if blur:
        img = img.filter(ImageFilter.GaussianBlur(radius=3.5))

    if tamper_income_box:
        # Realistic copy-paste splice: create edited patch, compress at JPEG q=35, paste onto clean PNG
        patch = Image.new("RGB", (260, 42), color=(255, 255, 255))
        dp = ImageDraw.Draw(patch)
        dp.rectangle([0, 0, 259, 41], outline=(182, 65, 15), width=1)
        dp.text((10, 10), f"Rs. {meta['declared_income']:,} /-", fill=(0, 0, 0), font=f_val)
        buf_p = io.BytesIO()
        patch.save(buf_p, "JPEG", quality=35)
        buf_p.seek(0)
        spliced_patch = Image.open(buf_p).convert("RGB")
        img.paste(spliced_patch, (300, 340))

    pnginfo = PngImagePlugin.PngInfo()
    for k, v in meta.items():
        pnginfo.add_text(f"sakshya_{k}", str(v))
    img.save(filepath, "PNG", pnginfo=pnginfo)


def seed_all(force: bool = False):
    init_db()
    conn = get_conn()
    cur = conn.cursor()

    existing = cur.execute("SELECT COUNT(*) FROM applications").fetchone()[0]
    if existing > 0 and not force:
        seed_default_users(conn)
        conn.close()
        return

    for tbl in (
        "bhoomi_records",
        "kutumba_records",
        "rccms_disputes",
        "gis_jurisdiction",
        "applications",
        "issued_certificates",
        "audit_logs",
        "sessions",
    ):
        cur.execute(f"DELETE FROM {tbl}")

    jurisdictions = [
        ("Kengeri", "Kengeri", "Bengaluru South"),
        ("Uttarahalli", "Kengeri", "Bengaluru South"),
        ("Yelahanka", "Yelahanka", "Bengaluru North"),
        ("Jakkur", "Yelahanka", "Bengaluru North"),
        ("Bidadi", "Bidadi", "Ramanagara"),
        ("Manchanayakanahalli", "Bidadi", "Ramanagara"),
        ("Nelamangala", "Nelamangala", "Bengaluru Rural"),
        ("Thyamagondlu", "Nelamangala", "Bengaluru Rural"),
        ("Anekal", "Anekal", "Bengaluru Urban"),
        ("Attibele", "Anekal", "Bengaluru Urban"),
    ]
    cur.executemany("INSERT INTO gis_jurisdiction VALUES (?, ?, ?)", jurisdictions)

    first_names = [
        "Manjula", "Basavaraj", "Rekha", "Kiran", "Ramesh", "Suresh",
        "Lakshmi", "Manjunath", "Savitha", "Prakash", "Anitha", "Girish",
        "Kavitha", "Nagaraj", "Shobha", "Venkatesh", "Suma", "Harish",
        "Geetha", "Mahesh", "Divya", "Santosh", "Padma", "Naveen", "Roopa",
    ]
    last_names = ["Gowda", "Patil", "Shetty", "Naik", "Hegde", "Rao", "Murthy", "Reddy", "Kulkarni", "Bhat"]
    castes = ["Vokkaliga", "Lingayat", "SC", "ST", "OBC-2A", "OBC-3B", "General"]

    random.seed(42)
    profiles = []
    for i in range(1, 41):
        name = f"{first_names[(i - 1) % len(first_names)]} {last_names[(i * 3) % len(last_names)]}"
        village, hobli, taluk = jurisdictions[(i - 1) % len(jurisdictions)]
        kutumba_id = f"KTB-2026-{1000 + i}"
        survey_no = f"{40 + i}/{1 + (i % 4)}"
        income = random.choice([42000, 55000, 68000, 75000, 90000, 110000])
        caste = castes[i % len(castes)]
        acres = round(0.5 + (i % 6) * 0.75, 2)

        cur.execute(
            "INSERT INTO bhoomi_records VALUES (?, ?, ?, ?, ?, ?, ?)",
            (survey_no, name, village, hobli, taluk, acres, "Dry/Agricultural"),
        )
        cur.execute(
            "INSERT INTO kutumba_records VALUES (?, ?, ?, ?, ?, ?, ?)",
            (kutumba_id, name, name, caste, income, village, hobli),
        )
        profiles.append((name, kutumba_id, survey_no, village, hobli, income))

    disputed_surveys = [profiles[5][2], profiles[12][2], profiles[19][2], profiles[27][2], profiles[34][2]]
    for idx, s_no in enumerate(disputed_surveys, start=1):
        cur.execute(
            "INSERT INTO rccms_disputes VALUES (?, ?, ?, ?, ?)",
            (f"RCCMS-2026-0{idx}", s_no, "Revenue Dispute Party", "Boundary & Tenancy Dispute", "ACTIVE"),
        )

    now = datetime.now()
    for idx in range(1, 101):
        app_id = f"APP-2026-{idx:03d}"
        prof = profiles[(idx - 1) % len(profiles)]
        name, kutumba_id, survey_no, village, hobli, true_income = prof
        created_at = (now - timedelta(hours=random.randint(1, 160))).isoformat(timespec="seconds")

        if idx <= 50:
            declared_income = true_income
            ocr_conf = round(random.uniform(0.88, 0.99), 2)
            tamper = round(random.uniform(4.0, 18.0), 1)
            blur = round(random.uniform(110.0, 260.0), 1)
            risk = random.randint(6, 26)
            queue = "Green: Fast-track"
            status = "Pending"
            reasons = ["All fields match Bhoomi, Kutumba & GIS jurisdiction"]
            xai = [
                {"feature": "Kutumba Income Match", "impact": -18, "detail": "Declared income matches Kutumba record"},
                {"feature": "Visual Forensics (ELA)", "impact": -10, "detail": "No pixel splicing detected"},
            ]
        elif idx <= 75:
            declared_income = true_income
            ocr_conf = round(random.uniform(0.58, 0.73), 2)
            tamper = round(random.uniform(15.0, 32.0), 1)
            blur = round(random.uniform(42.0, 64.0), 1)
            risk = random.randint(38, 62)
            queue = "Yellow: Desk check"
            status = "Pending"
            reasons = [
                f"LOW_OCR_CONFIDENCE ({int(ocr_conf*100)}%): Degraded Kannada/English scan routed to Desk Check",
                "Minor transliteration spelling variance in applicant name",
            ]
            xai = [
                {"feature": "OCR Confidence Gate", "impact": +28, "detail": f"OCR confidence {ocr_conf} < 0.75 threshold"},
                {"feature": "Fuzzy Name Variance", "impact": +14, "detail": "Minor Kannada-English transliteration difference"},
            ]
        else:
            fraud_type = idx % 3
            ocr_conf = round(random.uniform(0.84, 0.96), 2)
            blur = round(random.uniform(105.0, 220.0), 1)
            risk = random.randint(76, 95)
            queue = "Red: Field visit"
            status = "Pending"
            if fraud_type == 0:
                declared_income = 38000
                tamper = round(random.uniform(68.0, 89.0), 1)
                reasons = [
                    f"KUTUMBA_INCOME_MISMATCH: Declared Rs. {declared_income:,} vs Kutumba Rs. {true_income:,}",
                    f"HIGH_ELA_TAMPER ({tamper}/100): Localized pixel manipulation near income box",
                ]
                xai = [
                    {"feature": "Kutumba Income Mismatch", "impact": +42, "detail": "Significant income discrepancy"},
                    {"feature": "ELA Pixel Tamper Score", "impact": +36, "detail": f"ELA residual spike ({tamper}/100)"},
                ]
            elif fraud_type == 1:
                declared_income = true_income
                survey_no = disputed_surveys[idx % len(disputed_surveys)]
                tamper = round(random.uniform(12.0, 28.0), 1)
                reasons = [
                    f"ACTIVE_RCCMS_DISPUTE on Survey No. {survey_no}",
                    "Mandatory VA/RI field verification required under Revenue rules",
                ]
                xai = [
                    {"feature": "RCCMS Active Litigation", "impact": +52, "detail": f"Active court dispute on {survey_no}"},
                    {"feature": "Kutumba Income Match", "impact": -8, "detail": "Income consistent"},
                ]
            else:
                declared_income = true_income
                hobli = "Anekal" if hobli != "Anekal" else "Yelahanka"
                tamper = round(random.uniform(55.0, 78.0), 1)
                reasons = [
                    f"GIS_JURISDICTION_MISMATCH: Village '{village}' does not belong to '{hobli}' Hobli",
                    f"Elevated ELA visual anomaly score ({tamper}/100)",
                ]
                xai = [
                    {"feature": "GIS Hobli Mismatch", "impact": +45, "detail": f"{village} mapped outside {hobli}"},
                    {"feature": "ELA Pixel Tamper Score", "impact": +30, "detail": "Seal/region residual mismatch"},
                ]

        submitted_by = "USR-CIT-MANJULA" if kutumba_id == "KTB-2026-1001" else ""
        cur.execute(
            """
            INSERT INTO applications (
                app_id, applicant_name, kutumba_id, survey_no, village, hobli,
                declared_income, ocr_confidence, tamper_score, blur_score, risk_score,
                queue, status, reason_codes_json, xai_contributions_json,
                field_notes, officer_remarks, encrypted_doc_path, created_at, submitted_by_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                app_id, name, kutumba_id, survey_no, village, hobli,
                declared_income, ocr_conf, tamper, blur, risk, queue, status,
                json.dumps(reasons), json.dumps(xai), "", "", "", created_at, submitted_by,
            ),
        )

    cur.execute(
        "INSERT INTO audit_logs (app_id, actor_role, action, details, timestamp) VALUES (?, ?, ?, ?, ?)",
        ("SYSTEM", "System", "SEED_INITIALIZED", "Seeded 100 synthetic applications & mock Karnataka registries", now.isoformat(timespec="seconds")),
    )

    conn.commit()
    seed_default_users(conn)
    conn.close()

    samples = [
        ("01_GREEN_clean_manjula.png", {
            "applicant_name": profiles[0][0], "kutumba_id": profiles[0][1], "survey_no": profiles[0][2],
            "village": profiles[0][3], "hobli": profiles[0][4], "declared_income": profiles[0][5],
        }, False, False),
        ("02_GREEN_clean_basavaraj.png", {
            "applicant_name": profiles[1][0], "kutumba_id": profiles[1][1], "survey_no": profiles[1][2],
            "village": profiles[1][3], "hobli": profiles[1][4], "declared_income": profiles[1][5],
        }, False, False),
        ("03_YELLOW_blurry_rekha.png", {
            "applicant_name": profiles[2][0], "kutumba_id": profiles[2][1], "survey_no": profiles[2][2],
            "village": profiles[2][3], "hobli": profiles[2][4], "declared_income": profiles[2][5],
        }, True, False),
        ("04_YELLOW_spelling_kiran.png", {
            "applicant_name": "Kiran P. Gowdaa", "kutumba_id": profiles[3][1], "survey_no": profiles[3][2],
            "village": profiles[3][3], "hobli": profiles[3][4], "declared_income": profiles[3][5],
        }, False, False),
        ("05_RED_tampered_income_ramesh.png", {
            "applicant_name": profiles[4][0], "kutumba_id": profiles[4][1], "survey_no": profiles[4][2],
            "village": profiles[4][3], "hobli": profiles[4][4], "declared_income": 36000,
        }, False, True),
        ("06_RED_rccms_dispute_suresh.png", {
            "applicant_name": profiles[5][0], "kutumba_id": profiles[5][1], "survey_no": profiles[5][2],
            "village": profiles[5][3], "hobli": "Anekal", "declared_income": profiles[5][5],
        }, False, False),
    ]
    for fname, meta, is_blur, is_tamper in samples:
        _render_sample_cert(SAMPLE_DIR / fname, meta, blur=is_blur, tamper_income_box=is_tamper)


if __name__ == "__main__":
    seed_all(force=True)
    print(f"Seeded {DB_PATH} and generated 6 sample certificates in {SAMPLE_DIR}")

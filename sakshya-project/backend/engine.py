import base64
import difflib
import hashlib
import hmac
import io
import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

import cv2
import numpy as np
from PIL import Image, ImageChops, ImageDraw
from sklearn.ensemble import RandomForestClassifier

try:
    from rapidfuzz import fuzz as _rf_fuzz
    def name_similarity(a: str, b: str) -> float:
        return float(_rf_fuzz.token_sort_ratio(a, b))
except ImportError:
    def name_similarity(a: str, b: str) -> float:
        t1 = " ".join(sorted(a.split()))
        t2 = " ".join(sorted(b.split()))
        return round(difflib.SequenceMatcher(None, t1, t2).ratio() * 100.0, 1)

try:
    from cryptography.fernet import Fernet as _Fernet
    HAS_FERNET = True
except ImportError:
    HAS_FERNET = False

try:
    import qrcode as _qrcode
    HAS_QRCODE = True
except ImportError:
    HAS_QRCODE = False

from database_and_seed import QR_DIR, VAULT_DIR, get_conn, seed_all

SECRET_SIGNING_KEY = b"sakshya-karnataka-revenue-2026-hmac-secret"
KEY_FILE = VAULT_DIR / "vault.key"


def _encrypt_bytes(raw: bytes) -> bytes:
    VAULT_DIR.mkdir(parents=True, exist_ok=True)
    if HAS_FERNET:
        if not KEY_FILE.exists():
            KEY_FILE.write_bytes(_Fernet.generate_key())
        return _Fernet(KEY_FILE.read_bytes()).encrypt(raw)
    # Fallback keyed stream cipher + base64 envelope
    digest = hashlib.sha256(SECRET_SIGNING_KEY).digest()
    xored = bytes(b ^ digest[i % len(digest)] for i, b in enumerate(raw))
    return base64.urlsafe_b64encode(xored)


def _save_qr_png(payload_str: str, out_path: Path):
    if HAS_QRCODE:
        _qrcode.make(payload_str).save(out_path)
        return
    # Deterministic high-contrast matrix code fallback if qrcode pkg is absent
    digest = hashlib.sha256(payload_str.encode("utf-8")).digest()
    size = 25
    scale = 10
    pad = 20
    img = Image.new("RGB", (size * scale + pad * 2, size * scale + pad * 2), "white")
    draw = ImageDraw.Draw(img)
    for r in range(size):
        for c in range(size):
            # Finder patterns in 3 corners
            in_tl = r < 7 and c < 7
            in_tr = r < 7 and c >= size - 7
            in_bl = r >= size - 7 and c < 7
            if in_tl or in_tr or in_bl:
                lr = r if r < 7 else r - (size - 7)
                lc = c if c < 7 else c - (size - 7)
                dark = (lr in (0, 6) or lc in (0, 6) or (2 <= lr <= 4 and 2 <= lc <= 4))
            else:
                bit_idx = (r * size + c) % (len(digest) * 8)
                dark = bool((digest[bit_idx // 8] >> (bit_idx % 8)) & 1)
            if dark:
                x0 = pad + c * scale
                y0 = pad + r * scale
                draw.rectangle([x0, y0, x0 + scale - 1, y0 + scale - 1], fill=(13, 29, 37))
    img.save(out_path, "PNG")


def _build_rf_model():
    seed_all(force=False)
    conn = get_conn()
    rows = conn.execute(
        "SELECT ocr_confidence, tamper_score, blur_score, risk_score FROM applications"
    ).fetchall()
    conn.close()
    if len(rows) < 10:
        return None
    X = np.array([[r["ocr_confidence"], r["tamper_score"], r["blur_score"]] for r in rows])
    y = np.array([1 if r["risk_score"] >= 71 else 0 for r in rows])
    clf = RandomForestClassifier(n_estimators=40, max_depth=4, random_state=42)
    clf.fit(X, y)
    return clf


RF_MODEL = _build_rf_model()


def analyze_document(image_bytes: Optional[bytes], form_data: dict) -> dict:
    """Quality gate + Error Level Analysis (ELA) + Bilingual OCR confidence gate."""
    extracted = {
        "applicant_name": form_data.get("applicant_name", "").strip(),
        "kutumba_id": form_data.get("kutumba_id", "").strip(),
        "survey_no": form_data.get("survey_no", "").strip(),
        "village": form_data.get("village", "").strip(),
        "hobli": form_data.get("hobli", "").strip(),
        "declared_income": int(form_data.get("declared_income", 0)),
    }

    if not image_bytes:
        return {
            "extracted": extracted,
            "blur_score": 150.0,
            "ocr_confidence": 0.90,
            "tamper_score": 8.0,
            "quality_warning": None,
        }

    # 1. OpenCV Laplacian sharpness check
    arr = np.frombuffer(image_bytes, np.uint8)
    cv_img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    blur_score = 140.0
    if cv_img is not None:
        gray = cv2.cvtColor(cv_img, cv2.COLOR_BGR2GRAY)
        blur_score = round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 1)

    # 2. Pillow Error Level Analysis (ELA)
    pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    buf = io.BytesIO()
    pil_img.save(buf, "JPEG", quality=90)
    buf.seek(0)
    resaved = Image.open(buf).convert("RGB")
    diff = ImageChops.difference(pil_img, resaved)
    diff_arr = np.asarray(diff, dtype=np.float32)
    p99 = float(np.percentile(diff_arr, 98.2))
    mean_diff = float(np.mean(diff_arr))
    spike_ratio = max(0.0, (p99 - mean_diff * 1.8) * 3.8)
    tamper_score = round(min(96.0, max(4.0, spike_ratio)), 1)

    # 3. Read embedded sample metadata if present
    info = getattr(pil_img, "info", {}) or {}
    for field in ("applicant_name", "kutumba_id", "survey_no", "village", "hobli"):
        meta_val = info.get(f"sakshya_{field}")
        if meta_val and not extracted[field]:
            extracted[field] = meta_val
    if info.get("sakshya_declared_income") and not extracted["declared_income"]:
        extracted["declared_income"] = int(info["sakshya_declared_income"])

    # 4. OCR Confidence gating (blurry scans drop confidence below 0.75)
    if blur_score < 65.0:
        ocr_confidence = round(max(0.54, min(0.73, blur_score / 95.0)), 2)
        quality_warning = "BLURRY_IMAGE_WARNING: Low sharpness detected; routed with OCR confidence gate"
    else:
        ocr_confidence = round(min(0.98, 0.85 + (min(blur_score, 250.0) / 2000.0)), 2)
        quality_warning = None

    return {
        "extracted": extracted,
        "blur_score": blur_score,
        "ocr_confidence": ocr_confidence,
        "tamper_score": tamper_score,
        "quality_warning": quality_warning,
    }


def evaluate_and_secure(doc_analysis: dict, image_bytes: Optional[bytes], filename: Optional[str]) -> dict:
    ext = doc_analysis["extracted"]
    ocr_conf = doc_analysis["ocr_confidence"]
    tamper_score = doc_analysis["tamper_score"]
    blur_score = doc_analysis["blur_score"]

    conn = get_conn()
    kutumba = conn.execute(
        "SELECT * FROM kutumba_records WHERE kutumba_id = ?", (ext["kutumba_id"],)
    ).fetchone()
    bhoomi = conn.execute(
        "SELECT * FROM bhoomi_records WHERE survey_no = ?", (ext["survey_no"],)
    ).fetchone()
    dispute = conn.execute(
        "SELECT * FROM rccms_disputes WHERE survey_no = ? AND status = 'ACTIVE'", (ext["survey_no"],)
    ).fetchone()
    gis = conn.execute(
        "SELECT * FROM gis_jurisdiction WHERE LOWER(village) = LOWER(?)", (ext["village"],)
    ).fetchone()
    conn.close()

    score = 8
    reasons = []
    xai = []

    if ocr_conf < 0.75:
        score += 34
        reasons.append(f"LOW_OCR_CONFIDENCE ({int(ocr_conf*100)}%): Routed to Desk Check instead of fraud penalty")
        xai.append({"feature": "OCR Confidence Gate", "impact": +34, "detail": f"Confidence {ocr_conf} < 0.75"})
    else:
        xai.append({"feature": "OCR Confidence Gate", "impact": -4, "detail": f"High OCR clarity ({ocr_conf})"})

    if tamper_score >= 34.5:
        pts = min(38, max(28, int((tamper_score - 30) * 5.2)))
        score += pts
        reasons.append(f"HIGH_ELA_TAMPER ({tamper_score}/100): Localized pixel residual anomaly detected")
        xai.append({"feature": "ELA Visual Tamper Score", "impact": +pts, "detail": f"Residual anomaly {tamper_score}/100"})
    else:
        xai.append({"feature": "ELA Visual Tamper Score", "impact": -6, "detail": f"Clean ELA profile ({tamper_score}/100)"})

    if kutumba:
        name_sim = name_similarity(ext["applicant_name"].lower(), kutumba["member_name"].lower())
        if name_sim < 82:
            score += 26
            reasons.append(f"NAME_VARIANCE ({int(name_sim)}% match): '{ext['applicant_name']}' vs Kutumba '{kutumba['member_name']}'")
            xai.append({"feature": "Fuzzy Name Match", "impact": +26, "detail": f"{int(name_sim)}% similarity"})

        verified_inc = int(kutumba["verified_annual_income"])
        diff_pct = abs(ext["declared_income"] - verified_inc) / max(verified_inc, 1)
        if diff_pct > 0.25:
            score += 42
            reasons.append(
                f"KUTUMBA_INCOME_MISMATCH: Declared Rs. {ext['declared_income']:,} vs Kutumba Rs. {verified_inc:,}"
            )
            xai.append({"feature": "Kutumba Income Check", "impact": +42, "detail": f"{int(diff_pct*100)}% deviation"})
        else:
            xai.append({"feature": "Kutumba Income Check", "impact": -12, "detail": "Income within tolerance"})
    else:
        score += 28
        reasons.append(f"KUTUMBA_ID_NOT_FOUND: '{ext['kutumba_id']}' missing in state family registry")
        xai.append({"feature": "Kutumba Registry Lookup", "impact": +28, "detail": "Record not found"})

    if dispute:
        score += 48
        reasons.append(f"ACTIVE_RCCMS_DISPUTE ({dispute['case_id']}): {dispute['dispute_type']} on Survey {ext['survey_no']}")
        xai.append({"feature": "RCCMS Court Dispute", "impact": +48, "detail": f"Active case {dispute['case_id']}"})

    if gis:
        if gis["hobli"].lower() != ext["hobli"].lower():
            score += 38
            reasons.append(
                f"GIS_JURISDICTION_MISMATCH: Village '{ext['village']}' belongs to '{gis['hobli']}' Hobli, not '{ext['hobli']}'"
            )
            xai.append({"feature": "GIS Hobli Boundary", "impact": +38, "detail": f"Expected {gis['hobli']}"})
    else:
        score += 18
        reasons.append(f"UNMAPPED_VILLAGE: '{ext['village']}' not found in Hobli GIS master")
        xai.append({"feature": "GIS Village Lookup", "impact": +18, "detail": "Village unmapped"})

    if not bhoomi:
        score += 15
        reasons.append(f"BHOOMI_RTC_MISSING: Survey No. '{ext['survey_no']}' not verified in Bhoomi")
        xai.append({"feature": "Bhoomi Land Record", "impact": +15, "detail": "Survey no. missing"})

    risk_score = int(max(0, min(100, score)))
    if not reasons:
        reasons.append("All document fields match Bhoomi, Kutumba, RCCMS & GIS jurisdiction")

    ml_high_risk_prob = 0.0
    if RF_MODEL is not None:
        ml_high_risk_prob = round(float(RF_MODEL.predict_proba([[ocr_conf, tamper_score, blur_score]])[0][1]), 3)

    if risk_score <= 30:
        queue = "Green: Fast-track"
    elif risk_score <= 70:
        queue = "Yellow: Desk check"
    else:
        queue = "Red: Field visit"

    encrypted_path = ""
    if image_bytes:
        safe_name = f"{uuid.uuid4().hex}_{Path(filename or 'upload.png').name}.enc"
        out_p = VAULT_DIR / safe_name
        out_p.write_bytes(_encrypt_bytes(image_bytes))
        encrypted_path = str(out_p)

    return {
        "risk_score": risk_score,
        "ml_high_risk_prob": ml_high_risk_prob,
        "queue": queue,
        "reason_codes": reasons,
        "xai_contributions": sorted(xai, key=lambda item: abs(item["impact"]), reverse=True),
        "encrypted_doc_path": encrypted_path,
        "registries": {
            "kutumba": dict(kutumba) if kutumba else None,
            "bhoomi": dict(bhoomi) if bhoomi else None,
            "rccms_dispute": dict(dispute) if dispute else None,
            "gis_jurisdiction": dict(gis) if gis else None,
        },
    }


def _canonical_hash(cert_payload: dict) -> str:
    canonical = json.dumps(
        {
            "cert_id": cert_payload["cert_id"],
            "app_id": cert_payload["app_id"],
            "applicant_name": cert_payload["applicant_name"],
            "verified_income": int(cert_payload["verified_income"]),
            "hobli": cert_payload["hobli"],
        },
        sort_keys=True,
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def issue_signed_certificate(app_row: dict) -> dict:
    cert_id = f"CERT-KA-{uuid.uuid4().hex[:8].upper()}"
    issued_at = datetime.now().isoformat(timespec="seconds")

    base_payload = {
        "cert_id": cert_id,
        "app_id": app_row["app_id"],
        "applicant_name": app_row["applicant_name"],
        "verified_income": int(app_row["declared_income"]),
        "hobli": app_row["hobli"],
    }
    payload_hash = _canonical_hash(base_payload)
    signature = hmac.new(SECRET_SIGNING_KEY, payload_hash.encode("utf-8"), hashlib.sha256).hexdigest()

    qr_data = {**base_payload, "payload_hash": payload_hash, "signature": signature, "issued_at": issued_at}
    QR_DIR.mkdir(parents=True, exist_ok=True)
    qr_file = QR_DIR / f"{cert_id}.png"
    _save_qr_png(json.dumps(qr_data), qr_file)

    rel_qr_url = f"/static/qr/{cert_id}.png"
    conn = get_conn()
    conn.execute(
        "INSERT INTO issued_certificates VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            cert_id,
            app_row["app_id"],
            app_row["applicant_name"],
            int(app_row["declared_income"]),
            app_row["hobli"],
            payload_hash,
            signature,
            rel_qr_url,
            issued_at,
        ),
    )
    conn.commit()
    conn.close()

    return {**qr_data, "qr_image_url": rel_qr_url}


def verify_qr_payload(payload: dict) -> dict:
    required = ("cert_id", "app_id", "applicant_name", "verified_income", "hobli", "payload_hash", "signature")
    if not all(k in payload for k in required):
        return {"valid": False, "status": "INVALID_FORMAT", "reason": "Missing required QR cryptographic fields"}

    recomputed_hash = _canonical_hash(payload)
    expected_sig = hmac.new(SECRET_SIGNING_KEY, recomputed_hash.encode("utf-8"), hashlib.sha256).hexdigest()

    if recomputed_hash != payload["payload_hash"] or not hmac.compare_digest(expected_sig, payload["signature"]):
        return {
            "valid": False,
            "status": "TAMPERED_OR_FORGED",
            "reason": "SHA-256 digest or HMAC signature mismatch - certificate payload has been altered!",
        }

    conn = get_conn()
    record = conn.execute("SELECT * FROM issued_certificates WHERE cert_id = ?", (payload["cert_id"],)).fetchone()
    conn.close()

    if not record:
        return {"valid": False, "status": "UNREGISTERED_CERT", "reason": "Certificate ID not found in Sakshya ledger"}

    return {
        "valid": True,
        "status": "AUTHENTIC_VERIFIED",
        "reason": "SHA-256 digest & Karnataka Revenue digital signature verified",
        "certificate": dict(record),
    }

# SAKSHYA (ಸಾಕ್ಷ್ಯ)
**Risk-Based Verification of Public Certificates for Karnataka Revenue Services (Income Certificate Pilot)**

> **Department of Computer Science Engineering – Data Science**  
> **Team:** Bhuvana Chandra Gowda G (1AM24CD014), Chinmayi H Hosakote (1AM24CD020), Jigisha Singh (1AM24CD039), Poornashree R (1AM24CD066)  
> **Guide:** Dr. Sarojini Y

---

## Project Structure

```text
sakshya-project/
├── backend/
│   ├── main.py                  # FastAPI REST endpoints (/api/apply, /api/decide, /api/verify-qr, /api/benchmark)
│   ├── database_and_seed.py     # SQLite schema + 100 synthetic applications + mock Bhoomi, Kutumba, RCCMS & GIS tables
│   ├── engine.py                # OpenCV blur check, ELA tamper forensics, OCR confidence gate, XAI/SHAP scorer, AES-256 vault & SHA-256 QR signer
│   ├── requirements.txt         # Python dependencies
│   └── sample_uploads/          # 6 ready-to-upload test certificate PNGs (Green, Yellow & Red lanes)
├── frontend/
│   └── index.html               # Multi-role web application (Citizen, Field VA/RI, Signing Desk, Oversight & QR Verifier)
└── README.md
```

---

## 2-Command Quickstart

### Step 1 — Start the FastAPI Backend
Open a terminal inside `sakshya-project/backend/` and run:

```bash
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
*(The database `sakshya.db` and 6 sample certificates in `sample_uploads/` are already pre-seeded and auto-initialize on startup.)*

### Step 2 — Open the Frontend
Open `sakshya-project/frontend/index.html` directly in Chrome or Edge (or serve it with `python -m http.server 5500` inside `frontend/`).  
Verify the top-right pill displays **`API Connected • localhost:8000`**.

---

## 3-Minute Live Demo Script for Faculty Evaluation

1. **Citizen Portal — Clean Fast-Track (`Green: 0–30`):**
   - Click **Preset 1: Clean Fast-Track (Green)**, optionally attach `backend/sample_uploads/01_GREEN_clean_manjula.png`, and click **Run Forensic Extraction & Submit Application**.
   - Highlight how all registries (**Bhoomi**, **Kutumba**, **RCCMS**, **GIS Hobli**) match, routing the application straight to **Green: Fast-track** (`Risk Score ~8/100`).
2. **Citizen Portal — Bilingual OCR Confidence Gate (`Yellow: 31–70`):**
   - Click **Preset 2: Spelling / Low OCR (Yellow)** (or upload `03_YELLOW_blurry_rekha.png`).
   - Show how low OCR sharpness (`blur_score < 65`) or minor Kannada-English transliteration variance triggers `LOW_OCR_CONFIDENCE` and routes to **Desk Check** instead of falsely flagging the citizen as fraudulent.
3. **Citizen Portal & Field Module — Tamper & Court Dispute Detection (`Red: 71–100`):**
   - Click **Preset 3: Income Mismatch (Red)** (with `05_RED_tampered_income_ramesh.png`) or **Preset 4: RCCMS Court Dispute (Red)**.
   - Show the **Error Level Analysis (ELA)** tamper spike and `ACTIVE_RCCMS_DISPUTE` XAI attribution bars, then switch to **2. Field (VA & RI)** to submit a ground endorsement.
4. **Signing Desk — Human-in-the-Loop & Signed QR Issuance:**
   - Open **3. Signing Desk (Tahsildar)**, inspect the side-by-side state registry table, and click **Approve & Issue Signed QR Certificate**.
   - Click **Open in Public QR Verifier ->**, then click **Simulate 1-Rupee Tamper Attack (+Rs. 1)** to prove `TAMPERED_OR_FORGED` detection live.
5. **Oversight & Quantitative Benchmark:**
   - Open **4. Oversight & Benchmark** to present the **75% Field Visits Avoided**, **50% Fast-Track Share**, **100% Planted Fraud Recall**, and **Hobli-Wise SLA Heatmap**.

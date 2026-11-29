# SAKSHYA (ಸಾಕ್ಷ್ಯ) — Heritage & Multi-Role Frontend

## Visual & Heritage Design Language
Built strictly from the two Mysuru & Karnataka Heritage reference palettes:
- **Monumental Dusk Poster (`#0D1D25`, `#104C64`, `#D59D80`, `#C0754D`, `#B6410F`, `#EAD95A`)**: Inspired by the 12th-century Hoysala stone chariot of Sri Venugopala Swamy Temple at KRS Backwaters, Mysuru.
- **Layered Role Swatch Deck**: Six tactile capsule layers matching the exact hex swatches (`#0D1D25`, `#104C64`, `#C6C6D0`, `#D59D80`, `#C0754D`, `#B6410F`) for Citizen, RI/VA, DA Signing Desk, AC/DC Oversight, Public QR Verifier, and the RBAC Firewall.

## Role-Specific Sign-Up & Strict Access Isolation
1. **Citizen (`citizen`)**: Self-enrollment with Kutumba Family ID, Home Hobli, and preferred script (`ಕನ್ನಡ + English`). Strictly isolated to `#citizen` and `#verifier`—any attempt to visit `#signing` (DA Dashboard), `#field`, or `#oversight` triggers an **HTTP 403 Clearance Boundary Shield**.
2. **RI / VA Field Officer (`ri_va`)**: Requires Cadre (`Village Accountant` / `Revenue Inspector`), HRMS Employee ID, and Department Key (`REV-RIVA-2026`).
3. **DA Signing Desk (`da`)**: Requires Cadre (`Deputy Tahsildar` / `Tahsildar`), HRMS Employee ID, and Department Key (`REV-DA-2026`).
4. **AC / DC Oversight (`oversight`)**: Requires Cadre (`Assistant Commissioner` / `Deputy Commissioner`), HRMS Employee ID, and Department Key (`REV-DC-2026`).

## How to Run
Replace your existing `frontend/` folder with this `frontend/` folder, then serve it:
```bash
cd frontend
python -m http.server 5500
```
Open `http://127.0.0.1:5500` in your browser. It connects automatically to FastAPI (`http://localhost:8000`) when running, and also includes a built-in **Interactive Sandbox** if opened standalone.

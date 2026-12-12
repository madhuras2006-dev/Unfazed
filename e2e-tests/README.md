# Browser tests (optional)

These drive the real app in a real browser (Chromium via Playwright, Python). They need a running
MongoDB, the backend on :5000 and the frontend on :5173, and a freshly seeded database
(`cd unfazed-backend && npm run seed`).

```bash
pip install playwright && playwright install chromium
python3 e2e-tests/phase1.py      # accounts, profile, branded link
python3 e2e-tests/phase2.py      # scheduling, double booking, CRM, intake
python3 e2e-tests/phase3.py      # payments, invoices, packages, notes
python3 e2e-tests/phase4.py      # plans, upgrade prompts, chat, analytics, enquiries
```
Re-seed between files (each one leaves test data behind). The backend has its own suite (`npm test`),
which is the main safety net: 106 tests.

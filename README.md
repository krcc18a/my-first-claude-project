# Northwood Spend Dashboard

Deployment-ready Streamlit dashboard for executive spend tracking, built from a cleaned private SQLite dataset.

## What This Setup Delivers

- Interactive Streamlit dashboard (YTD KPIs, trends, category/vendor analysis, anomaly flags)
- Password-protected app access
- Private data workflow from `expenses.csv` to `data/private_expenses.db`
- Streamlit Community Cloud-compatible deploy flow

## Project Files

- `streamlit_app.py`: Streamlit entrypoint for deployment
- `build_private_sqlite.py`: cleans CSV and builds SQLite database
- `prepare_streamlit_secret.py`: generates secure password hash and optional SQLite base64 payload
- `.gitignore`: keeps private data and secrets out of git

## Local Setup

1. Install dependencies:

   ```powershell
   pip install -r requirements.txt
   ```

2. Build private SQLite input:

   ```powershell
   python build_private_sqlite.py --input expenses.csv --output data/private_expenses.db
   ```

3. Generate secrets values:

   ```powershell
   python prepare_streamlit_secret.py --db data/private_expenses.db
   ```

4. Create `.streamlit/secrets.toml` (local only, never commit):

   ```toml
   app_password_hash = "<paste from script output>"
   sqlite_b64 = "<optional paste from script output>"
   ```

5. Run app:

   ```powershell
   streamlit run streamlit_app.py
   ```

## GitHub Push

Initialize and push repository:

```powershell
git init
git add .
git commit -m "Prepare secure Streamlit dashboard deployment"
git branch -M main
git remote add origin https://github.com/<your-user>/<your-repo>.git
git push -u origin main
```

## Streamlit Community Cloud Deployment

1. Open Streamlit Community Cloud and create app from your GitHub repo.
2. Set main file path to: `streamlit_app.py`
3. In app settings -> Secrets, paste:
   - `app_password_hash` (required)
   - `sqlite_b64` (recommended for cloud if no DB file is present)
4. Deploy and share the generated app URL.

## Security Notes

- Keep `expenses.csv` outside git for private deployments.
- Keep `data/private_expenses.db` outside git.
- Never commit `.streamlit/secrets.toml`.
- Rotate dashboard password by generating a new `app_password_hash`.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Stack

- Runtime: Python 3.10 (see runtime.txt)
- App framework: Streamlit
- Data tools: pandas + sqlite3
- Charts: Plotly

## Repository Structure

- streamlit_app.py: main dashboard app entrypoint for Streamlit Community Cloud.
- build_private_sqlite.py: cleans expenses.csv and builds a private SQLite database.
- prepare_streamlit_secret.py: creates password hash and optional SQLite base64 payload for Streamlit secrets.
- data/private_expenses.db: generated private data store (ignored by git).

## Security and Deployment Notes

- Never commit raw private data or secrets.
- Keep expenses.csv, data/private_expenses.db, and .streamlit/secrets.toml out of git.
- Configure secrets on Streamlit Cloud:
	- app_password_hash (required)
	- sqlite_b64 (optional fallback if DB file is not present)

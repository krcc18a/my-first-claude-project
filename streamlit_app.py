import base64
import hashlib
import hmac
import os
import sqlite3
import tempfile
from pathlib import Path

import pandas as pd
import plotly.express as px
import streamlit as st


st.set_page_config(page_title="Northwood Spend Dashboard", page_icon="📊", layout="wide")


def verify_password(password: str, stored: str) -> bool:
    # Supports hashed secrets and plain fallback for local-only testing.
    if stored.startswith("pbkdf2_sha256$"):
        try:
            _, iter_text, salt, expected = stored.split("$", 3)
            derived = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode("utf-8"),
                salt.encode("utf-8"),
                int(iter_text),
            ).hex()
            return hmac.compare_digest(derived, expected)
        except Exception:
            return False
    return hmac.compare_digest(password, stored)


def get_configured_password() -> str | None:
    if "app_password_hash" in st.secrets:
        return st.secrets["app_password_hash"]
    if "app_password" in st.secrets:
        return st.secrets["app_password"]
    env_hash = os.environ.get("APP_PASSWORD_HASH")
    if env_hash:
        return env_hash
    env_plain = os.environ.get("APP_PASSWORD")
    if env_plain:
        return env_plain
    return None


def require_login() -> None:
    if st.session_state.get("authenticated"):
        return

    st.title("Northwood Spend Dashboard")
    st.caption("Protected view: enter password to continue")

    configured = get_configured_password()
    if not configured:
        st.error("Password is not configured. Add app_password_hash in Streamlit secrets.")
        st.stop()

    with st.form("login"):
        password = st.text_input("Password", type="password")
        submitted = st.form_submit_button("Sign in")
        if submitted:
            if verify_password(password, configured):
                st.session_state["authenticated"] = True
                st.rerun()
            else:
                st.error("Invalid password")

    st.stop()


def materialize_db_from_secret(sqlite_b64: str) -> Path:
    tmp_dir = Path(tempfile.gettempdir())
    db_path = tmp_dir / "private_expenses_streamlit.db"
    db_path.write_bytes(base64.b64decode(sqlite_b64))
    return db_path


@st.cache_data
def load_expenses() -> pd.DataFrame:
    local_db = Path(os.environ.get("EXPENSES_DB_PATH", "data/private_expenses.db"))
    db_path = local_db

    if not db_path.exists():
        sqlite_b64 = st.secrets.get("sqlite_b64")
        if not sqlite_b64:
            raise FileNotFoundError(
                "Database file not found. Provide data/private_expenses.db or sqlite_b64 in secrets."
            )
        db_path = materialize_db_from_secret(sqlite_b64)

    with sqlite3.connect(db_path) as conn:
        df = pd.read_sql_query("SELECT date, category, amount, department, vendor FROM expenses", conn)

    df["date"] = pd.to_datetime(df["date"])
    return df


def render_dashboard(df: pd.DataFrame) -> None:
    st.title("Northwood Spend Dashboard")
    st.caption("YTD spend, trends, category mix, and anomaly flags")

    min_date = df["date"].min().date()
    max_date = df["date"].max().date()

    with st.sidebar:
        st.header("Filters")
        date_range = st.date_input("Date range", value=(min_date, max_date), min_value=min_date, max_value=max_date)
        categories = sorted(df["category"].dropna().unique().tolist())
        departments = sorted(df["department"].dropna().unique().tolist())
        sel_cat = st.multiselect("Category", categories, default=categories)
        sel_dept = st.multiselect("Department", departments, default=departments)

    if isinstance(date_range, tuple) and len(date_range) == 2:
        start_date, end_date = date_range
    else:
        start_date, end_date = min_date, max_date

    filtered = df[
        (df["date"].dt.date >= start_date)
        & (df["date"].dt.date <= end_date)
        & (df["category"].isin(sel_cat))
        & (df["department"].isin(sel_dept))
    ].copy()

    if filtered.empty:
        st.warning("No rows match current filters.")
        return

    latest = filtered["date"].max()
    curr_year = latest.year
    curr_month = latest.month

    curr_ytd = filtered[
        (filtered["date"].dt.year == curr_year) & (filtered["date"].dt.month <= curr_month)
    ]["amount"].sum()
    prev_ytd = filtered[
        (filtered["date"].dt.year == curr_year - 1) & (filtered["date"].dt.month <= curr_month)
    ]["amount"].sum()
    pct_change = ((curr_ytd - prev_ytd) / abs(prev_ytd) * 100.0) if prev_ytd else None

    total_spend = filtered["amount"].sum()
    tx_count = len(filtered)

    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Filtered spend", f"${total_spend:,.2f}")
    m2.metric(f"{curr_year} YTD", f"${curr_ytd:,.2f}")
    m3.metric(f"{curr_year - 1} YTD", f"${prev_ytd:,.2f}")
    m4.metric("YTD delta", "n/a" if pct_change is None else f"{pct_change:+.1f}%")
    st.caption(f"Transactions in scope: {tx_count}")

    monthly = (
        filtered.assign(month=filtered["date"].dt.to_period("M").astype(str))
        .groupby("month", as_index=False)["amount"]
        .sum()
        .sort_values("month")
    )
    fig_month = px.line(
        monthly,
        x="month",
        y="amount",
        markers=True,
        title="Monthly Spend Trend",
        labels={"month": "Month", "amount": "Spend"},
    )
    st.plotly_chart(fig_month, use_container_width=True)

    c1, c2 = st.columns([1.2, 1])

    cat_totals = (
        filtered.groupby("category", as_index=False)["amount"]
        .sum()
        .sort_values("amount", ascending=False)
    )
    with c1:
        fig_cat = px.bar(
            cat_totals.head(12),
            x="category",
            y="amount",
            title="Top Categories",
            labels={"category": "Category", "amount": "Spend"},
        )
        st.plotly_chart(fig_cat, use_container_width=True)

    with c2:
        vendor_totals = (
            filtered.groupby("vendor", as_index=False)["amount"]
            .sum()
            .sort_values("amount", ascending=False)
            .head(10)
        )
        fig_vendor = px.pie(
            vendor_totals,
            names="vendor",
            values="amount",
            title="Top 10 Vendors Share",
        )
        st.plotly_chart(fig_vendor, use_container_width=True)

    st.subheader("Anomaly Flags")
    cat_month = (
        filtered.assign(month=filtered["date"].dt.to_period("M").astype(str))
        .groupby(["category", "month"], as_index=False)["amount"]
        .sum()
    )

    rows = []
    for cat, grp in cat_month.groupby("category"):
        if len(grp) < 2:
            continue
        mean = grp["amount"].mean()
        std = grp["amount"].std(ddof=0)
        if std == 0:
            continue
        z = (grp["amount"] - mean) / std
        flagged = grp.loc[z.abs() >= 2].copy()
        flagged["z_score"] = z[z.abs() >= 2].round(2).values
        flagged["category"] = cat
        rows.append(flagged)

    if rows:
        anomalies = pd.concat(rows, ignore_index=True).sort_values(
            "z_score", key=lambda s: s.abs(), ascending=False
        )
        st.dataframe(anomalies[["category", "month", "amount", "z_score"]], use_container_width=True)
    else:
        st.info("No category-month z-score flags above +/-2 under current filters.")


def main() -> None:
    require_login()

    try:
        expenses = load_expenses()
    except Exception as exc:
        st.error(str(exc))
        st.stop()

    render_dashboard(expenses)


if __name__ == "__main__":
    main()

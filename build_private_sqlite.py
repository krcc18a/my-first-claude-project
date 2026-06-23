import argparse
import re
import sqlite3
from pathlib import Path

import pandas as pd


CATEGORY_MAP = {
    "it": "IT",
    "information technology": "IT",
    "informationtechnology": "IT",
    "office supplies": "Office Supplies",
    "office_supply": "Office Supplies",
    "professional services": "Professional Services",
    "professionalservices": "Professional Services",
    "professional_services": "Professional Services",
}


def normalize_category(value: str) -> str:
    text = (value or "").strip().lower()
    if not text:
        return "(Missing)"
    text = re.sub(r"\s+", " ", text)
    mapped = CATEGORY_MAP.get(text)
    if mapped:
        return mapped
    return " ".join(word.capitalize() for word in text.split(" "))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build a cleaned private SQLite database from expenses.csv."
    )
    parser.add_argument(
        "--input",
        default="expenses.csv",
        help="Path to the input CSV file (default: expenses.csv)",
    )
    parser.add_argument(
        "--output",
        default="data/private_expenses.db",
        help="Path to the output SQLite file (default: data/private_expenses.db)",
    )
    return parser.parse_args()


def clean_dataframe(df: pd.DataFrame) -> pd.DataFrame:
    expected = ["date", "category", "amount", "department", "vendor"]
    missing = [col for col in expected if col not in df.columns]
    if missing:
        raise ValueError(f"CSV is missing required columns: {missing}")

    clean = df.copy()
    for col in expected:
        clean[col] = clean[col].astype(str).str.strip()

    clean["date"] = pd.to_datetime(clean["date"], errors="coerce")
    clean["amount"] = (
        clean["amount"]
        .str.replace(r"[^0-9.\-]", "", regex=True)
        .replace("", pd.NA)
        .astype(float)
    )

    clean = clean.dropna(subset=["date", "amount"]).copy()
    clean["date"] = clean["date"].dt.strftime("%Y-%m-%d")
    clean["category"] = clean["category"].apply(normalize_category)
    clean["department"] = clean["department"].str.replace(r"\s+", " ", regex=True)
    clean["vendor"] = clean["vendor"].str.replace(r"\s+", " ", regex=True)

    # Keep one record for exact duplicates after normalization.
    clean = clean.drop_duplicates(
        subset=["date", "category", "amount", "department", "vendor"]
    )

    return clean


def write_sqlite(df: pd.DataFrame, output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if output_path.exists():
        output_path.unlink()

    with sqlite3.connect(output_path) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")

        conn.execute(
            """
            CREATE TABLE expenses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                category TEXT NOT NULL,
                amount REAL NOT NULL,
                department TEXT NOT NULL,
                vendor TEXT NOT NULL
            );
            """
        )

        df.to_sql("expenses", conn, if_exists="append", index=False)

        conn.execute("CREATE INDEX idx_expenses_date ON expenses(date);")
        conn.execute("CREATE INDEX idx_expenses_category ON expenses(category);")
        conn.execute("CREATE INDEX idx_expenses_department ON expenses(department);")

        conn.execute(
            """
            CREATE VIEW monthly_totals AS
            SELECT substr(date, 1, 7) AS month, SUM(amount) AS total_spend
            FROM expenses
            GROUP BY month
            ORDER BY month;
            """
        )


def main() -> None:
    args = parse_args()
    input_path = Path(args.input)
    output_path = Path(args.output)

    if not input_path.exists():
        raise FileNotFoundError(f"Input file not found: {input_path}")

    raw = pd.read_csv(input_path)
    cleaned = clean_dataframe(raw)
    if cleaned.empty:
        raise ValueError("No valid rows found after cleaning.")

    write_sqlite(cleaned, output_path)
    print(f"Wrote {len(cleaned)} cleaned rows to {output_path}")


if __name__ == "__main__":
    main()

import argparse
import base64
import getpass
import hashlib
import secrets
from pathlib import Path


def make_hash(password: str, iterations: int = 200_000) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations
    )
    return f"pbkdf2_sha256${iterations}${salt}${digest.hex()}"


def encode_db(path: Path) -> str:
    content = path.read_bytes()
    return base64.b64encode(content).decode("utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate Streamlit secrets values for app password and SQLite payload."
    )
    parser.add_argument(
        "--db",
        default="data/private_expenses.db",
        help="Path to SQLite DB for optional sqlite_b64 value.",
    )
    parser.add_argument(
        "--password",
        default=None,
        help="Password to hash. If omitted, prompt securely.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    password = args.password or getpass.getpass("Dashboard password: ")
    if not password:
        raise ValueError("Password cannot be empty.")

    password_hash = make_hash(password)
    print("\nAdd this to your Streamlit secrets:\n")
    print(f"app_password_hash = \"{password_hash}\"")

    db_path = Path(args.db)
    if db_path.exists():
        db_b64 = encode_db(db_path)
        print(f"sqlite_b64 = \"{db_b64}\"")
    else:
        print("# sqlite_b64 omitted: database file not found at", db_path)


if __name__ == "__main__":
    main()

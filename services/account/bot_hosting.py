"""Start Luma Account from an extracted Bot-Hosting archive."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parent


def main():
    os.umask(0o077)
    os.chdir(ROOT)
    requirements = ROOT / "requirements.txt"
    dependency_version = hashlib.sha256(requirements.read_bytes()).hexdigest()
    environment = ROOT / ".venv"
    python = environment / "bin" / "python"
    marker = environment / ".luma-dependencies"
    interpreter = f"{sys.executable}\n{sys.version}\n{dependency_version}\n"

    if not python.is_file() or not marker.is_file() or marker.read_text() != interpreter:
        print("Installing Luma Account dependencies", flush=True)
        venv.EnvBuilder(with_pip=True, clear=True).create(environment)
        subprocess.run(
            [str(python), "-m", "pip", "install", "--no-cache-dir", "-r", str(requirements)],
            check=True,
        )
        marker.write_text(interpreter)

    os.environ.setdefault("LUMA_ORIGIN", "https://account.luma-os.download")
    database = Path(os.environ.get("LUMA_DB") or ROOT / "data" / "account.sqlite").expanduser()
    database = database.resolve()
    database.parent.mkdir(parents=True, exist_ok=True)
    os.environ["LUMA_DB"] = str(database)

    port = os.environ.get("PORT") or os.environ.get("SERVER_PORT") or "8000"
    if not port.isdecimal() or not 1 <= int(port) <= 65535:
        sys.exit("Set PORT to the HTTP port assigned by your hosting panel.")

    print(f"Luma Account 1.5.0 listening on 0.0.0.0:{port}", flush=True)
    os.execv(str(python), [
        str(python), "-m", "gunicorn", "--chdir", str(ROOT / "services" / "account"),
        "--no-control-socket", "--workers", "1", "--threads", "4", "--bind", f"0.0.0.0:{port}", "app:app",
    ])


if __name__ == "__main__":
    main()

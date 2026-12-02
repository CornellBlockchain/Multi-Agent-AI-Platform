"""Create each service's .env from its .env.example, then help fill in the keys.

Run from anywhere:  python3 scripts/setup_env.py

- Never overwrites a value that is already set.
- In a terminal it asks for each missing key (input is hidden; press Enter to
  skip). One Gemini key can serve all three services.
- --reuse-gemini-key copies a Gemini key that is already in one .env file into
  the others that lack it, without asking anything.
"""
import argparse
import getpass
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# The services that hold keys or settings. The dashboard needs none (its
# optional .env.local is described in frontend/.env.example), and the sandbox
# deliberately has no settings: it must never hold a key.
SERVICES = {
    "backend": ["GEMINI_API_KEY"],
    "agents/research": ["GEMINI_API_KEY", "BRAVE_API_KEY"],
    "agents/developer": ["GEMINI_API_KEY", "GITHUB_TOKEN"],
}
WHAT = {
    "GEMINI_API_KEY": "Gemini API key (https://aistudio.google.com/apikey)",
    "BRAVE_API_KEY": "Brave Search API key, for the research agent's web search",
    "GITHUB_TOKEN": "GitHub token, for the developer agent's GitHub tools",
}


def read_values(path: Path) -> dict[str, str]:
    values = {}
    for line in path.read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip()
    return values


def set_value(path: Path, key: str, value: str) -> None:
    lines = path.read_text().splitlines()
    for i, line in enumerate(lines):
        if line.partition("=")[0].strip() == key and not line.lstrip().startswith("#"):
            lines[i] = f"{key}={value}"
            break
    else:
        lines.append(f"{key}={value}")
    path.write_text("\n".join(lines) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reuse-gemini-key", action="store_true",
                        help="copy an existing Gemini key into the .env files that lack one, without prompting")
    args = parser.parse_args()

    files = {}
    for folder in SERVICES:
        example = ROOT / folder / ".env.example"
        target = example.with_name(".env")
        if target.exists():
            print(f"exists   {target.relative_to(ROOT)}")
        else:
            target.write_text(example.read_text())
            print(f"created  {target.relative_to(ROOT)}")
        files[folder] = target

    gemini = next((v for f in files.values() if (v := read_values(f).get("GEMINI_API_KEY"))), "")
    interactive = sys.stdin.isatty() and not args.reuse_gemini_key
    answers: dict[str, str] = {}

    for folder, keys in SERVICES.items():
        path = files[folder]
        current = read_values(path)
        for key in keys:
            if current.get(key):
                continue
            value = answers.get(key, "")
            if not value and key == "GEMINI_API_KEY" and gemini:
                value = gemini  # one key for all three services
            elif not value and interactive:
                value = getpass.getpass(f"{folder}: {WHAT[key]} (Enter to skip): ").strip()
            if value:
                answers[key] = value
                set_value(path, key, value)
                print(f"set      {key} in {path.relative_to(ROOT)}")

    print("\nStill missing:")
    missing = False
    for folder, keys in SERVICES.items():
        current = read_values(files[folder])
        for key in keys:
            if not current.get(key):
                missing = True
                print(f"  {files[folder].relative_to(ROOT)}: {key}  ({WHAT[key]})")
    if not missing:
        print("  nothing")
    print("\nThen start (or restart) the stack:  docker compose up --build -d")


if __name__ == "__main__":
    main()

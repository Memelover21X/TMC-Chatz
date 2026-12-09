#!/usr/bin/env python3
"""Write a release: What's New entry + app version bumps, following TMC Chatz's version rules.

  Android app  (android/version.properties) and Windows app (desktop/package.json), only when that app changes:
      minor  x.x.(x+1)     major  x.(x+1).0     max  (x+1).0.0
  General updates (website / server, for everyone): no number of their own. They are counted by the
  feature version, which the server adds 1 to on every deploy by itself.

Usage:
  scripts/release.py "Name" [--android minor|major|max] [--windows minor|major|max] "what's new" "what's new" ...
"""
import argparse, datetime, json, re, sys, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent


def bump(version, level):
    a, b, c = (int(x) for x in version.split("."))
    return {"minor": f"{a}.{b}.{c + 1}", "major": f"{a}.{b + 1}.0", "max": f"{a + 1}.0.0"}[level]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--android", choices=["minor", "major", "max"])
    ap.add_argument("--windows", choices=["minor", "major", "max"])
    ap.add_argument("items", nargs="+")
    a = ap.parse_args()
    entry = {"id": f"{datetime.date.today().isoformat()}-{re.sub(r'[^a-z0-9]+', '-', a.name.lower()).strip('-')}",
             "name": a.name, "date": datetime.date.today().strftime("%-d %B %Y"), "items": a.items}

    if a.android:
        p = ROOT / "android/version.properties"
        s = p.read_text()
        old = re.search(r"(?m)^versionName=(.*)$", s).group(1).strip()
        new = bump(old, a.android)
        s = re.sub(r"(?m)^versionName=.*$", f"versionName={new}", s)
        s = re.sub(r"(?m)^versionCodename=.*$", f"versionCodename={a.name}", s)
        p.write_text(s)
        entry["android"] = new
        print(f"Android {old} -> {new} ({a.android})")

    if a.windows:
        p = ROOT / "desktop/package.json"
        d = json.loads(p.read_text())
        old = d["version"]
        new = bump(old, a.windows)
        d["version"], d["codename"] = new, a.name
        p.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
        lock = ROOT / "desktop/package-lock.json"
        lk = json.loads(lock.read_text())
        lk["version"] = new
        if "" in lk.get("packages", {}):
            lk["packages"][""]["version"] = new
        lock.write_text(json.dumps(lk, indent=2, ensure_ascii=False) + "\n")
        entry["windows"] = new
        print(f"Windows {old} -> {new} ({a.windows})")

    p = ROOT / "public/changelog.json"
    c = json.loads(p.read_text())
    c["releases"].insert(0, entry)
    p.write_text(json.dumps(c, indent=2, ensure_ascii=False) + "\n")
    print("What's New:", entry["name"], "| general update (feature version +1 on deploy)" if not (a.android or a.windows) else "")


if __name__ == "__main__":
    sys.exit(main())

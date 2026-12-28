#!/usr/bin/env python3
"""Move older dated pages to the ai-deep-dives-archive repo, leaving redirects.

GitHub Pages caps a published site at 1 GB, so older days live in a second repo
with the same folders and file names. Two steps, with a live check in between:

    python tools/archive_pages.py copy  --through YYYY-MM-DD --archive ../ai-deep-dives-archive
      (commit and push the archive, wait until its pages open)
    python tools/archive_pages.py redirect --through YYYY-MM-DD --archive ../ai-deep-dives-archive
    python tools/build_processed_list.py
      (commit and push this repo)

`redirect` refuses any page whose archived copy is missing or differs. It records
each moved page in tools/archived-pages.json, which build_processed_list.py reads
so the repeat check keeps covering archived videos. --only PATH limits either
step to one page. PDFs are copied but also stay here, because a PDF address
cannot redirect.
"""
import argparse
import html
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://az9713.github.io/ai-deep-dives/"
ARCHIVE = "https://az9713.github.io/ai-deep-dives-archive/"
RECORD = ROOT / "tools" / "archived-pages.json"
MARK = '<meta name="moved-to-archive"'

STUB = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="moved-to-archive" content="{url}">
<title>{title}</title>
<link rel="canonical" href="{url}">
<script>location.replace({js} + location.search + location.hash);</script>
<noscript><meta http-equiv="refresh" content="0; url={url}"></noscript>
<style>body{{margin:0;background:#0f172a;color:#e2e8f0;font:16px/1.6 system-ui,sans-serif}}main{{max-width:640px;margin:0 auto;padding:48px 16px}}a{{color:#2dd4bf}}</style>
</head>
<body><main><h1>This page has moved</h1><p><a id="go" href="{url}">{title}</a></p></main>
<script>document.getElementById("go").href += location.search + location.hash;</script>
</body>
</html>
"""


def old_files(through, only):
    for p in sorted(ROOT.glob("[0-9][0-9][0-9][0-9]-[0-9][0-9]/*/**/*")):
        rel = p.relative_to(ROOT).as_posix()
        if p.is_file() and rel.split("/")[1] <= through and (not only or rel == only):
            if p.suffix == ".html" and MARK in p.read_text(encoding="utf-8", errors="replace")[:1000]:
                continue
            yield p, rel


def stub(title, url):
    return STUB.format(title=html.escape(title), url=html.escape(url), js=json.dumps(url))


def copy(a):
    n = 0
    for p, rel in old_files(a.through, a.only):
        dst = a.archive / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(p, dst)
        n += 1
    # Archived pages link back to ../../index.html and ../../skydive/.
    (a.archive / "index.html").write_text(stub("AI Deep Dives", SITE), encoding="utf-8")
    (a.archive / "skydive").mkdir(exist_ok=True)
    (a.archive / "skydive/index.html").write_text(stub("Skydive collection", SITE + "skydive/"), encoding="utf-8")
    (a.archive / ".nojekyll").touch()
    print(f"copied {n} files")


def redirect(a):
    files = list(old_files(a.through, a.only))
    bad = [r for p, r in files if not (a.archive / r).is_file() or (a.archive / r).read_bytes() != p.read_bytes()]
    if bad:
        raise SystemExit(f"archived copy missing or different, nothing changed: {bad[:5]}")
    record = json.loads(RECORD.read_text(encoding="utf-8")) if RECORD.exists() else {}
    rows = {r["page"]: r for r in json.loads((ROOT / "processed-videos.json").read_text(encoding="utf-8"))}
    pages = [r for _, r in files if r.endswith(".html")]
    unlisted = [r for r in pages if r not in rows]
    if unlisted:
        raise SystemExit(f"run build_processed_list.py first; not in processed-videos.json: {unlisted[:5]}")
    for p, rel in files:
        if p.suffix == ".html":
            text = p.read_text(encoding="utf-8", errors="replace")
            m = re.search(r"<title>(.*?)</title>", text, re.S)
            row = dict(rows[rel])
            row.pop("page_url", None)
            record[rel] = row
            p.write_text(stub(html.unescape(m.group(1)).strip() if m else p.stem, ARCHIVE + rel), encoding="utf-8")
        elif p.suffix != ".pdf":
            p.unlink()
    RECORD.write_text(json.dumps(record, indent=1, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")
    # Front page and README link straight to the archive.
    path = r"(\d{4}-\d{2}/\d{4}-\d{2}-\d{2}/[^\"'#)\s<>]+\.html)"
    def swap(prefix):
        return lambda m: (prefix(m) + ARCHIVE + m.group(2)) if m.group(2) in record else m.group(0)
    for name, pat in (("index.html", r"(href=\")(?:" + re.escape(SITE) + ")?" + path),
                      ("README.md", r"(\]\()" + re.escape(SITE) + path)):
        f = ROOT / name
        f.write_text(re.sub(pat, swap(lambda m: m.group(1)), f.read_text(encoding="utf-8")), encoding="utf-8")
    print(f"redirected {len(pages)} pages; {len(record)} archived in total")


ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("step", choices=["copy", "redirect"])
ap.add_argument("--through", required=True, help="last day to move, YYYY-MM-DD")
ap.add_argument("--archive", required=True, type=Path, help="local clone of the archive repo")
ap.add_argument("--only", help="limit to this one repo-relative path")
args = ap.parse_args()
{"copy": copy, "redirect": redirect}[args.step](args)

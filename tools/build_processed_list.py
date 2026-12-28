#!/usr/bin/env python3
"""Rebuild processed-videos.html, processed-videos.json and processed-video-ids.txt.

Lists every YouTube video that already has a summary page in this repo, so a
new link can be checked for repeats before anyone starts work on it.

Sources, in order of trust:
  1. index.html cards: title, page link, creator, and the YouTube link(s) in the
     card's meta line.
  2. Every page under YYYY-MM/YYYY-MM-DD/ and the repo root: pages missing from
     index.html are added from their <title> and the YouTube ID they link most;
     cards whose meta line has no YouTube link fall back to the same page scan.

Pages moved to ai-deep-dives-archive are read from tools/archived-pages.json,
because only a redirect is left here (see tools/archive_pages.py).

Run from anywhere, standard library only:
    python tools/build_processed_list.py
Then commit the three generated files with the new summary.
"""
from __future__ import annotations

import collections
import html
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://az9713.github.io/ai-deep-dives/"
ARCHIVE = "https://az9713.github.io/ai-deep-dives-archive/"
_rec = ROOT / "tools" / "archived-pages.json"
ARCHIVED = json.loads(_rec.read_text(encoding="utf-8")) if _rec.exists() else {}
YT_RE = re.compile(
    r"(?:youtube\.com/(?:watch\?(?:[^\"'<>\s]*?&(?:amp;)?)?v=|embed/|shorts/|live/)|youtu\.be/)"
    r"([A-Za-z0-9_-]{11})"
)
DATE_RE = re.compile(r"(\d{4}-\d{2}-\d{2})/")
SKIP = {"index.html", "processed-videos.html"}


def text(s: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def page_date(path: str, fallback: str = "") -> str:
    m = DATE_RE.search(path)
    return m.group(1) if m else fallback


def main_video_id(page: Path) -> str:
    """The YouTube ID a page links most often (its source video)."""
    try:
        ids = YT_RE.findall(page.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        return ""
    return collections.Counter(ids).most_common(1)[0][0] if ids else ""


def page_title(page: Path) -> str:
    m = re.search(r"<title>(.*?)</title>", page.read_text(encoding="utf-8", errors="replace"), re.S)
    return text(m.group(1)) if m else page.stem


def from_index() -> list[dict]:
    src = (ROOT / "index.html").read_text(encoding="utf-8")
    rows, day = [], ""
    # Walk h2 headings and cards in document order.
    for m in re.finditer(r"<h2[^>]*>(.*?)</h2>|<div class=\"card\">(.*?)</div>\s*</div>", src, re.S):
        if m.group(1) is not None:
            day = text(m.group(1))
            continue
        card = m.group(2)
        t = re.search(r'<a class="title" href="([^"]+)">(.*?)</a>', card, re.S)
        if not t:
            continue
        href, title = t.group(1), text(t.group(2))
        rel = href.removeprefix(ARCHIVE).split("#")[0]
        meta_m = re.search(r'<div class="meta">(.*)', card, re.S)
        meta = meta_m.group(1) if meta_m else ""
        creator = text(re.sub(r'<span class="tag">.*?</span>', "", meta.split("<a", 1)[0], flags=re.S))
        creator = creator.strip(" ·\u00b7").strip()
        ids = list(dict.fromkeys(YT_RE.findall(meta)))
        other = [u for u in re.findall(r'href="(https?://[^"]+)"', meta)
                 if not YT_RE.search(u) and not u.startswith(ARCHIVE)]
        if not ids and rel in ARCHIVED:
            ids = ARCHIVED[rel]["video_ids"]
        elif not ids and not href.startswith("http"):
            vid = main_video_id(ROOT / href.split("#")[0])
            ids = [vid] if vid else []
        rows.append({
            "date": page_date(href, day),
            "title": title,
            "creator": creator,
            "video_ids": ids,
            "page": href,
            "source_url": "" if ids else (other[0] if other else ""),
        })
    return rows


def readme_sources() -> dict[str, str]:
    """Page path -> source name from README.md rows, used when a card has no creator."""
    out = {}
    for line in (ROOT / "README.md").read_text(encoding="utf-8").splitlines():
        m = re.match(r"\|\s*\[.*?\]\((?:" + re.escape(SITE) + "|" + re.escape(ARCHIVE) + r")([^)#]+)[^)]*\)\s*\|\s*(.*?)\s*\|\s*$", line)
        if m:
            name = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", m.group(2)).split(" · ")[0].strip()
            if name.lower() not in {"video", "article", "youtube"}:
                out[m.group(1)] = name
    return out


def first_commit_date(rel: str) -> str:
    try:
        out = subprocess.run(["git", "-C", str(ROOT), "log", "--diff-filter=A", "--format=%ad",
                              "--date=short", "--", rel], capture_output=True, text=True).stdout.split()
        return out[-1] if out else ""
    except OSError:
        return ""


def from_pages(known: set[str]) -> list[dict]:
    rows = []
    pages = sorted(ROOT.glob("[0-9][0-9][0-9][0-9]-[0-9][0-9]/*/*.html")) + sorted(ROOT.glob("*.html"))
    for p in pages:
        rel = p.relative_to(ROOT).as_posix()
        if rel in known or p.name in SKIP or rel in ARCHIVED:
            continue
        vid = main_video_id(p)
        rows.append({
            "date": page_date(rel, "") or first_commit_date(rel),
            "title": page_title(p),
            "creator": "",
            "video_ids": [vid] if vid else [],
            "page": rel,
            "not_in_index": True,
        })
    rows += [{**r, "page": ARCHIVE + rel} for rel, r in ARCHIVED.items() if rel not in known]
    return rows


def build() -> list[dict]:
    rows = from_index()
    names = readme_sources()
    for r in rows:
        if not r["creator"]:
            r["creator"] = names.get(r["page"].removeprefix(ARCHIVE).split("#")[0], "")
    rows += from_pages({r["page"].removeprefix(ARCHIVE).split("#")[0] for r in rows})
    # Stable sort: newest date first, keep index order within a day.
    rows.sort(key=lambda r: r["date"] or "0000", reverse=True)
    return rows


CSS = """
body{margin:0;background:#0f172a;color:#e2e8f0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1180px;margin:0 auto;padding:28px 16px 64px}
h1{margin:0 0 4px;font-size:1.7rem}
.lede{color:#94a3b8;margin:0 0 18px}
a{color:#2dd4bf}
#q{width:100%;box-sizing:border-box;padding:10px 12px;font-size:1rem;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0}
#status{margin:8px 0 16px;color:#fb923c;min-height:1.4em;font-weight:600}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #1e293b;vertical-align:top}
th{color:#fb923c;font-weight:600;position:sticky;top:0;background:#0f172a}
td.d{white-space:nowrap;color:#94a3b8}
td.id{font-family:ui-monospace,Consolas,monospace;white-space:nowrap}
td.id a{color:#e2e8f0}
tr.hit{background:#14403a}
.dup{color:#fb923c;font-size:.8rem}
.none{color:#64748b}
"""

JS = r"""
const q=document.getElementById('q'),rows=[...document.querySelectorAll('tbody tr')],st=document.getElementById('status');
function idOf(s){const m=s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/);return m?m[1]:null}
function run(){
  const raw=q.value.trim();
  const ids=[...new Set(raw.split(/\s+/).map(idOf).filter(Boolean))];
  let shown=0;const found=new Set();
  rows.forEach(r=>{
    let ok;
    if(ids.length){ok=ids.some(i=>r.dataset.ids.split(' ').includes(i));if(ok)r.dataset.ids.split(' ').forEach(i=>found.add(i));}
    else ok=!raw||r.textContent.toLowerCase().includes(raw.toLowerCase());
    r.hidden=!ok;r.classList.toggle('hit',ok&&!!raw);if(ok)shown++;
  });
  if(ids.length){const miss=ids.filter(i=>!found.has(i));
    st.textContent=`${ids.length} video(s) pasted: ${ids.length-miss.length} already summarized`+(miss.length?`; new: ${miss.join(', ')}`:'');}
  else st.textContent=raw?`${shown} match(es)`:'';
}
q.addEventListener('input',run);
"""


def render(rows: list[dict]) -> str:
    seen = collections.Counter(v for r in rows for v in r["video_ids"])
    n_videos = len(seen)
    body = []
    for r in rows:
        ids = r["video_ids"]
        idcell = "<br>".join(
            f'<a href="https://www.youtube.com/watch?v={v}">{v}</a>'
            + (f' <span class="dup">(x{seen[v]})</span>' if seen[v] > 1 else "")
            for v in ids
        ) or (f'<a class="none" href="{html.escape(r.get("source_url", ""))}">article / docs</a>'
              if r.get("source_url") else '<span class="none">no YouTube source</span>')
        body.append(
            f'<tr data-ids="{" ".join(ids)}"><td class="d">{html.escape(r["date"])}</td>'
            f'<td class="id">{idcell}</td>'
            f'<td><a href="{html.escape(r["page"])}">{html.escape(r["title"])}</a>'
            + (' <span class="dup">(not on index)</span>' if r.get("not_in_index") else "") + '</td>'
            f'<td>{html.escape(r["creator"])}</td></tr>'
        )
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Processed videos · AI Deep Dives</title>
<style>{CSS}</style>
</head>
<body>
<main>
  <h1>Processed videos</h1>
  <p class="lede">Every YouTube video that already has a summary here: {n_videos} videos on {len(rows)} pages, newest first.
  Paste one or more YouTube links below to check for repeats, or use Ctrl+F with a video ID.
  Machine-readable copies: <a href="processed-video-ids.txt">processed-video-ids.txt</a> (one ID per line) and
  <a href="processed-videos.json">processed-videos.json</a>. Back to the <a href="index.html">index</a>.</p>
  <input id="q" type="search" placeholder="Paste YouTube links (any number) or type a word to filter" autofocus>
  <div id="status"></div>
  <table>
  <thead><tr><th>Added</th><th>Video ID</th><th>Summary</th><th>Creator</th></tr></thead>
  <tbody>
  {chr(10).join(body)}
  </tbody>
  </table>
  <p class="lede" style="margin-top:24px">Generated by <code>tools/build_processed_list.py</code> from index.html and the pages themselves.</p>
</main>
<script>{JS}</script>
</body>
</html>
"""


def main() -> None:
    rows = build()
    (ROOT / "processed-videos.html").write_text(render(rows), encoding="utf-8")
    (ROOT / "processed-videos.json").write_text(
        json.dumps([{**r, "page_url": r["page"] if r["page"].startswith("http") else SITE + r["page"]} for r in rows], indent=1, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    ids = sorted({v for r in rows for v in r["video_ids"]})
    (ROOT / "processed-video-ids.txt").write_text("\n".join(ids) + "\n", encoding="utf-8")
    missing = [r["page"] for r in rows if not r["video_ids"]]
    print(f"{len(rows)} pages, {len(ids)} unique video IDs, {len(missing)} pages without a YouTube source")


if __name__ == "__main__":
    main()

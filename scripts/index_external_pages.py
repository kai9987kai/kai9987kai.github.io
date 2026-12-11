"""Regenerate the static outbound page index from published HTML."""
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SITE = {"kai9987kai.co.uk", "www.kai9987kai.co.uk", "kai9987kai.github.io"}
entries = {}


def record(url, title):
    url = url.strip()
    if url.startswith("//"):
        url = "https:" + url
    parts = urlsplit(url)
    if parts.scheme not in {"http", "https"} or not parts.hostname or parts.hostname in SITE:
        return
    if parts.username or parts.password or any(c in url for c in '{}<>'):
        return
    title = " ".join(title.split())[:160]
    entries.setdefault(url, set()).add(title or parts.hostname)


class Pages(HTMLParser):
    def __init__(self):
        super().__init__()
        self.href = ""
        self.label = []
        self.heading = ""
        self.in_heading = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in {"a", "area"}:
            self.finish()
            self.href = attrs.get("href") or ""
            self.label = [attrs.get("aria-label") or attrs.get("title") or ""]
            if tag == "area":
                self.label.append(attrs.get("alt") or "")
                self.finish()
        elif tag == "img" and self.href:
            self.label.append(attrs.get("alt") or "")
        elif tag == "iframe" and "data-aa" not in attrs:
            record(attrs.get("src") or "", attrs.get("title") or self.heading)
        elif tag in {"h1", "h2", "h3", "h4"}:
            self.in_heading = True
            self.heading = ""

    def handle_data(self, text):
        if self.in_heading:
            self.heading += text
        if self.href:
            self.label.append(text)

    def handle_endtag(self, tag):
        if tag == "a":
            self.finish()
        elif tag in {"h1", "h2", "h3", "h4"}:
            self.in_heading = False

    def finish(self):
        if self.href:
            label = " ".join(self.label).strip()
            record(self.href, self.heading if label.lower() == "subscribe" else label)
        self.href = ""


for path in sorted(ROOT.rglob("*")):
    if path.suffix.lower() not in {".htm", ".html"} or path.name.startswith("~$"):
        continue
    parser = Pages()
    content = path.read_text(errors="replace")
    parser.feed(content)
    parser.close()
    parser.finish()

# These page catalogs also render links from JavaScript records.
for path in [*ROOT.glob("*.html"), ROOT / "biolab/research-hub.js"]:
    content = path.read_text(errors="replace")
    for match in re.finditer(r"""\b(?:url|href)\s*:\s*(['"])(https?://[^'"\s{}]+)\1""", content):
        fields = content[max(0, content.rfind("{", 0, match.start())):match.start()]
        title = re.search(r"""\b(?:title|label|name)\s*:\s*(["'])(.*?)\1""", fields)
        record(match[2], title[2] if title else "")

rows = []
for url, labels in sorted(entries.items()):
    host = urlsplit(url).hostname
    ordered = sorted(labels, key=lambda label: (label == host, label.startswith("http"), len(label), label))
    rows.append({"url": url, "title": ordered[0], "aliases": " ".join(ordered[1:])})
(ROOT / "assets/external-pages.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
print(f"Indexed {len(rows)} external destinations")

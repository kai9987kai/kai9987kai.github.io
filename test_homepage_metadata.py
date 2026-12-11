"""Regression checks for public verification and discovery on the homepage."""

import json
import unittest
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent


class HomepageHead(HTMLParser):
    def __init__(self):
        super().__init__()
        self.finished = False
        self.metadata = []
        self.links = []

    def handle_starttag(self, tag, attributes):
        if self.finished:
            return
        attrs = dict(attributes)
        if tag == "meta":
            self.metadata.append(attrs)
        elif tag == "link":
            self.links.append(attrs)
        elif tag == "body":
            self.finished = True

    def handle_endtag(self, tag):
        if tag == "head":
            self.finished = True


class HomepageMetadataTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.head = HomepageHead()
        cls.head.feed((ROOT / "index.html").read_text(encoding="utf-8"))

    def test_both_public_verification_tags_are_in_the_head(self):
        values = [tag.get("content") for tag in self.head.metadata
                  if tag.get("name") == "business-profile-verification"]
        self.assertCountEqual(values, [
            "C7aqLIK8BfrlG7vRz6CXB__p8Yaofb5nRhluKS4hx4k",
            "EXSHV6Bs_-t5Q-KPNQGgTqQ7OjMIU-36CvhHMaMrJ0c",
        ])

    def test_domain_verification_files(self):
        bing = ElementTree.parse(ROOT / "BingSiteAuth.xml")
        self.assertEqual(bing.findtext("user"), "C1367F44A77AFAF7D1C770991F08C31D")
        files = {
            "764a8546eb5c682e82de32e0a6fbe3d0324183bdb33682743539d52673c02a79.txt":
                "5ecaa36acb7773ca84841aa7c49172736b633c4d5b9a7497f491d6f4d0ec38c5",
            "dc5d04402cec444ab89611a5d8da8215.txt": "dc5d04402cec444ab89611a5d8da8215",
        }
        for filename, value in files.items():
            with self.subTest(filename=filename):
                self.assertEqual((ROOT / filename).read_bytes(), value.encode("ascii"))

    def test_canonical_and_discovery_resources(self):
        canonical = [link["href"] for link in self.head.links if link.get("rel") == "canonical"]
        self.assertEqual(canonical, ["https://" + (ROOT / "CNAME").read_text().strip() + "/"])
        expected = {
            ("manifest", "/manifest.json"),
            ("alternate", "/projects/manifest.json"),
            ("alternate", "/kai9987kai_portfolio_manifest.json"),
            ("sitemap", "/Sitemap.xml"),
            ("service-desc", "/openapi/specification.yaml"),
        }
        links = Counter((link.get("rel"), link.get("href")) for link in self.head.links)
        for rel, href in expected:
            with self.subTest(rel=rel, href=href):
                self.assertEqual(links[rel, href], 1)
                self.assertTrue((ROOT / href.lstrip("/")).is_file())
        manifest = json.loads((ROOT / "manifest.json").read_text())
        self.assertIn(("service-desc", urlsplit(manifest["api"]["url"]).path), expected)


if __name__ == "__main__":
    unittest.main()

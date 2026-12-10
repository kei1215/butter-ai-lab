#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
テトリステンプレ整理WikiからFumenを自動収集するスクリプト。
必要: Python 3.9+ / Node.js / npm
初回実行時に npm パッケージ tetris-fumen をローカル作業フォルダへ導入します。
"""
from __future__ import annotations
import argparse, json, os, re, sys, time, subprocess, hashlib
from pathlib import Path
from html.parser import HTMLParser
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse, parse_qs, unquote

WIKI_HOST = "https://w.atwiki.jp/sasasa123/"
FUMEN_RE = re.compile(r'(?:(?:v|D)(?:110|115)@[A-Za-z0-9+/?._~\-]+)')
PAGE_RE = re.compile(r'/pages/(\d+)\.html')

class ListingParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_wikibody = False
        self.body_depth = 0
        self.heading = ""
        self.in_heading = False
        self.in_anchor = False
        self.anchor_href = ""
        self.anchor_text = []
        self.rows = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "div" and a.get("id") == "wikibody":
            self.in_wikibody = True
            self.body_depth = 1
            return
        if not self.in_wikibody:
            return
        if tag == "div":
            self.body_depth += 1
        if tag in ("h1", "h2", "h3", "h4", "h5"):
            self.in_heading = True
        if tag == "a" and a.get("href"):
            self.in_anchor = True
            self.anchor_href = a["href"]
            self.anchor_text = []
    def handle_endtag(self, tag):
        if not self.in_wikibody:
            return
        if tag in ("h1", "h2", "h3", "h4", "h5"):
            self.in_heading = False
        if tag == "a" and self.in_anchor:
            label = " ".join("".join(self.anchor_text).split())
            href = self.anchor_href
            if label and "/pages/" in href:
                if href.startswith("/"):
                    href = "https://w.atwiki.jp" + href
                self.rows.append({"name": label, "url": href, "section": self.heading})
            self.in_anchor = False
            self.anchor_href = ""
            self.anchor_text = []
        if tag == "div":
            self.body_depth -= 1
            if self.body_depth <= 0:
                self.in_wikibody = False
    def handle_data(self, data):
        if not self.in_wikibody:
            return
        if self.in_heading:
            self.heading += data
        if self.in_anchor:
            self.anchor_text.append(data)

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.title = ""
        self.in_title = False
        self.links = []
        self.text = []
    def handle_starttag(self, tag, attrs):
        if tag == "title": self.in_title = True
        if tag == "a":
            a = dict(attrs)
            if a.get("href"): self.links.append(a["href"])
    def handle_endtag(self, tag):
        if tag == "title": self.in_title = False
    def handle_data(self, data):
        self.text.append(data)
        if self.in_title: self.title += data

def fetch(url, timeout=25):
    req = Request(url, headers={"User-Agent":"Mozilla/5.0 (compatible; TemplateFumenCollector/1.0)"})
    with urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")

def normalize_fumen_candidate(s):
    s = unquote(s).strip()
    s = s.replace("D115@", "v115@").replace("D110@", "v110@")
    m = FUMEN_RE.search(s)
    return m.group(0) if m else None

def candidates_from_page(raw, links):
    found = []
    for href in links:
        if "fumen" in href.lower():
            found.append(href)
    found.extend(FUMEN_RE.findall(raw))
    result, seen = [], set()
    for item in found:
        # URL query may contain the actual fumen code.
        parsed = urlparse(item)
        parts = [item]
        if parsed.query:
            parts += parse_qs(parsed.query, keep_blank_values=True).keys()
            parts += sum(parse_qs(parsed.query, keep_blank_values=True).values(), [])
        for part in parts:
            code = normalize_fumen_candidate(part)
            if code and code not in seen:
                seen.add(code); result.append(code)
    return result

def ensure_decoder(workdir):
    pkg = workdir / "node_modules" / "tetris-fumen"
    if pkg.exists(): return
    if not (shutil_which("node") and shutil_which("npm")):
        raise RuntimeError("Node.js と npm が必要です。https://nodejs.org/ からインストールしてください。")
    subprocess.run(["npm", "install", "--no-audit", "--no-fund", "tetris-fumen"],
                   cwd=workdir, check=True)

def shutil_which(name):
    import shutil
    return shutil.which(name)

NODE_DECODE = r"""
const fs=require('fs');
const {decoder,encoder}=require('tetris-fumen');
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const out=[];
for (const code of input) {
  try {
    const pages=decoder.decode(code);
    if (!pages.length) throw new Error('empty');
    const last=pages[pages.length-1];
    out.push({ok:true, pages:pages.length, code:encoder.encode([last])});
  } catch(e) { out.push({ok:false,error:String(e)}); }
}
process.stdout.write(JSON.stringify(out));
"""

def decode_last_codes(codes, workdir):
    if not codes: return []
    p = subprocess.run(["node", "-e", NODE_DECODE], input=json.dumps(codes),
                       text=True, capture_output=True, cwd=workdir)
    if p.returncode:
        raise RuntimeError("Fumenデコーダーの実行に失敗: " + p.stderr[-1000:])
    return json.loads(p.stdout)

def classify(name, section, page_text):
    s = (name + " " + section + " " + page_text[:5000]).lower()
    mid_words = ("中盤", "地形", "積み込み", "pc後", "パフェ後", "継続", "派生", "2巡目", "二巡目")
    open_words = ("開幕", " opener", "1巡目", "一巡目", "初手", "開幕テンプレ")
    if any(x in s for x in mid_words): return "中盤"
    if any(x in s for x in open_words): return "開幕"
    # Wikiの一覧上で区分が読み取れない場合は安全側で未分類にせず開幕扱いにし、
    # 行末に ? を付けて利用者が確認できるようにする。
    return "開幕?"

def main():
    ap = argparse.ArgumentParser(description="テトリステンプレWikiのFumen自動取得")
    ap.add_argument("--input", default="テンプレ一覧.html", help="アップロードした一覧HTML")
    ap.add_argument("--output", default="tetris_template_fumen.txt")
    ap.add_argument("--workdir", default=".template_fumen_cache")
    ap.add_argument("--delay", type=float, default=0.45, help="ページ取得間隔(秒)")
    ap.add_argument("--limit", type=int, default=0, help="動作確認用。0なら全件")
    ap.add_argument("--resume", action="store_true", help="前回のJSONキャッシュから続行")
    args = ap.parse_args()

    src = Path(args.input).expanduser().resolve()
    if not src.exists():
        sys.exit(f"一覧HTMLがありません: {src}")
    workdir = Path(args.workdir).expanduser().resolve()
    workdir.mkdir(parents=True, exist_ok=True)
    cache_file = workdir / "results.json"
    raw = src.read_text(encoding="utf-8", errors="replace")
    lp = ListingParser(); lp.feed(raw)
    rows, seen = [], set()
    for row in lp.rows:
        m = PAGE_RE.search(row["url"])
        if not m: continue
        url = WIKI_HOST + "pages/" + m.group(1) + ".html"
        if url in seen: continue
        seen.add(url); row["url"] = url; rows.append(row)
    if args.limit: rows = rows[:args.limit]
    cache = {}
    if args.resume and cache_file.exists():
        try: cache = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception: cache = {}

    ensure_decoder(workdir)
    results = []
    total = len(rows)
    for i, row in enumerate(rows, 1):
        url = row["url"]
        if url in cache:
            result = cache[url]
        else:
            result = {"name":row["name"],"url":url,"section":row["section"],
                      "status":"fetch_failed","fumen":None,"pages":0}
            try:
                page_raw = fetch(url)
                pp = PageParser(); pp.feed(page_raw)
                page_text = " ".join(pp.text)
                result["title"] = " ".join(pp.title.split()) or row["name"]
                codes = candidates_from_page(page_raw, pp.links)
                decoded = decode_last_codes(codes, workdir)
                valid = [d for d in decoded if d.get("ok")]
                if valid:
                    chosen = valid[-1]
                    result.update(status="fumen", fumen=chosen["code"], pages=chosen["pages"])
                    result["category"] = classify(row["name"], row["section"], page_text)
                else:
                    result["status"] = "no_fumen"
                    result["category"] = classify(row["name"], row["section"], page_text)
                    result["note"] = "ページ内に有効なFumenコードを確認できず。盤面画像等は自動変換していません。"
            except Exception as e:
                result["error"] = str(e)[:500]
            cache[url] = result
            cache_file.write_text(json.dumps(cache,ensure_ascii=False,indent=2),encoding="utf-8")
            time.sleep(max(0,args.delay))
        results.append(result)
        print(f"[{i}/{total}] {row['name']} : {result['status']}", flush=True)

    lines = [
        "# テトリステンプレ整理Wiki 自動取得結果",
        "# 形式: 名前 | 区分 | fumenコード | 出典URL",
        "# 複数ページのFumenは最終ページだけを1ページFumenとして出力。",
        "# 区分末尾 ? は自動判定の確度が低く、要確認。",
        ""
    ]
    got = [r for r in results if r["status"] == "fumen"]
    nof = [r for r in results if r["status"] == "no_fumen"]
    fail = [r for r in results if r["status"] == "fetch_failed"]
    lines.append("[Fumen取得済み]")
    for r in got:
        lines.append(f'{r["name"]} | {r.get("category","開幕?")} | {r["fumen"]} | {r["url"]}')
    lines += ["", "[Fumenなし・盤面確認が必要]"]
    for r in nof:
        lines.append(f'{r["name"]} | {r.get("category","開幕?")} | {r["url"]}')
    lines += ["", "[取得失敗]"]
    for r in fail:
        lines.append(f'{r["name"]} | {r["url"]} | {r.get("error","unknown")}')
    lines += ["", f"# 取得済み: {len(got)} / Fumenなし: {len(nof)} / 取得失敗: {len(fail)} / 対象: {len(results)}"]
    Path(args.output).expanduser().write_text("\n".join(lines)+"\n",encoding="utf-8")
    print(f"\n出力: {Path(args.output).resolve()}")
    print(f"取得済み {len(got)} / Fumenなし {len(nof)} / 失敗 {len(fail)}")

if __name__ == "__main__":
    import shutil
    main()

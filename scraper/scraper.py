import requests
from bs4 import BeautifulSoup
import json
import time
import os
import sys
import pdfplumber
from io import BytesIO

BASE_URL = "https://new.kenyalaw.org"

COURTS = {
    "KESC":   "Supreme Court",
    "KECA":   "Court of Appeal",
    "KEHC":   "High Court",
    "KEELRC": "Employment & Labour Relations Court",
    "KEELC":  "Environment & Land Court",
    "KEMC":   "Magistrate's Court",
    "KEKC":   "Kadhis Court",
    "SCC":    "Small Claims Court",
}

HEADERS = {
    "User-Agent": "KenyaLegalAI Research Bot - contact@jurion.co.ke"
}

START_YEAR = 1980
END_YEAR   = 2026


def get_case_links(url):
    try:
        resp = requests.get(url, headers=HEADERS, timeout=30)
        if resp.status_code == 404:
            return []
        soup = BeautifulSoup(resp.text, "html.parser")
        links = []
        for a in soup.find_all("a", href=True):
            if "/akn/ke/judgment/" in a["href"]:
                full = BASE_URL + a["href"] if a["href"].startswith("/") else a["href"]
                if full not in links:
                    links.append(full)
        return links
    except Exception as e:
        print(f"  Error fetching {url}: {e}")
        return []


def extract_pdf_text(pdf_url):
    """Extract text from a PDF judgment as fallback"""
    try:
        resp = requests.get(pdf_url, headers=HEADERS, timeout=60)
        if resp.status_code != 200:
            return ""
        with pdfplumber.open(BytesIO(resp.content)) as pdf:
            pages = []
            for page in pdf.pages:
                text = page.extract_text()
                if text:
                    pages.append(text)
            full_text = "\n".join(pages)
            # Clean whitespace
            lines = [line.strip() for line in full_text.splitlines() if line.strip()]
            return "\n".join(lines)
    except Exception as e:
        print(f"  PDF extraction failed: {e}")
        return ""


def scrape_judgment(url):
    for attempt in range(3):
        try:
            resp = requests.get(url, headers=HEADERS, timeout=60)
            break
        except:
            print(f"  Retry {attempt+1}...")
            time.sleep(5)

    soup = BeautifulSoup(resp.text, "html.parser")

    # Title
    title = soup.find("h1")
    title = title.get_text(strip=True) if title else ""

    # Date
    date_tag = soup.find("time")
    date = date_tag.get("datetime", "") if date_tag else ""

    # Extract ONLY judgment text using the correct class
    content = (
        soup.find(class_="document-content__inner") or
        soup.find(class_="content-and-enrichments__inner") or
        soup.find(class_="content-and-enrichments")
    )

    if content:
        # Remove UI elements inside content
        for tag in content.find_all(["nav", "header", "footer", "script", "style"]):
            tag.decompose()
        for tag in content.find_all(class_=["skip-links", "navigation", "d-none"]):
            tag.decompose()
        full_text = content.get_text(separator="\n", strip=True)
    else:
        full_text = ""

    # Clean whitespace
    lines = [line.strip() for line in full_text.splitlines() if line.strip()]
    full_text = "\n".join(lines)

    # If HTML text is too short or PDF-only — fall back to PDF extraction
    if len(full_text) < 200 or "Loading PDF" in full_text or "Do you want to load it?" in full_text:
        # Find PDF download link
        pdf_link = (
            soup.find("a", string=lambda t: t and "PDF" in t) or
            soup.find("a", href=lambda h: h and h.endswith(".pdf"))
        )
        if pdf_link:
            pdf_url = pdf_link.get("href", "")
            if pdf_url.startswith("/"):
                pdf_url = BASE_URL + pdf_url
            if pdf_url:
                print(f"  Falling back to PDF...")
                full_text = extract_pdf_text(pdf_url)

    return {"url": url, "title": title, "date": date, "full_text": full_text}


def scrape_court(court_code, court_name):
    os.makedirs("scraped_data", exist_ok=True)
    output_file = f"scraped_data/{court_code}.jsonl"

    # Track already scraped URLs to avoid duplicates
    already_scraped = set()
    if os.path.exists(output_file):
        with open(output_file, "r") as f:
            for line in f:
                try:
                    data = json.loads(line)
                    already_scraped.add(data["url"])
                except:
                    pass
        print(f"Resuming {court_code} — {len(already_scraped)} already scraped")

    total = len(already_scraped)

    with open(output_file, "a", encoding="utf-8") as f:

        for year in range(END_YEAR, START_YEAR - 1, -1):
            year_total = 0
            page = 1

            while True:
                url = f"{BASE_URL}/judgments/{court_code}/{year}/?page={page}"
                links = get_case_links(url)

                if not links:
                    if page > 1:
                        print(f"  [{court_name}] {year} — {year_total} cases")
                    break

                for link in links:
                    if link in already_scraped:
                        continue
                    try:
                        data = scrape_judgment(link)
                        data["court"] = court_code
                        f.write(json.dumps(data) + "\n")
                        already_scraped.add(link)
                        total += 1
                        year_total += 1
                        print(f"  OK [{total}] {year} — {data['title'][:60]}")
                    except Exception as e:
                        print(f"  FAIL {link}: {e}")
                    time.sleep(3)

                page += 1
                time.sleep(5)

    print(f"\nDONE: {court_name} — {total} total judgments saved to {output_file}")


if __name__ == "__main__":
    if len(sys.argv) > 1:
        code = sys.argv[1].upper()
        if code not in COURTS:
            print(f"Unknown court. Available: {', '.join(COURTS.keys())}")
            sys.exit(1)
        scrape_court(code, COURTS[code])
    else:
        for code, name in COURTS.items():
            scrape_court(code, name)
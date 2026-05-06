import json, time, os, sys
from playwright.sync_api import sync_playwright

BASE_URL   = "https://new.kenyalaw.org"
START_YEAR = 1964
END_YEAR   = 2026

os.makedirs("scraped_data", exist_ok=True)

def scrape_judgment(page, url):
    for attempt in range(3):
        try:
            page.goto(url, timeout=60000)
            page.wait_for_load_state("networkidle")
            page.wait_for_timeout(1000)
            break
        except:
            time.sleep(3)
    
    title = page.eval_on_selector_all("h1", "els => els.map(e => e.innerText)") 
    title = title[0].strip() if title else ""
    
    date = page.eval_on_selector_all("time", "els => els.map(e => e.getAttribute('datetime'))")
    date = date[0] if date else ""

    # Try main content areas
    full_text = ""
    for selector in [".document-content__inner", ".content-and-enrichments__inner", ".content-and-enrichments", ".document-content"]:
        try:
            el = page.query_selector(selector)
            if el:
                full_text = el.inner_text()
                if len(full_text) > 200:
                    break
        except: continue

    citation = ""
    try:
        el = page.query_selector("[class*='citation']")
        if el: citation = el.inner_text().strip()
    except: pass

    court = url.split("/judgment/")[1].split("/")[0].upper() if "/judgment/" in url else "KEHC"
    
    return {
        "url": url, "title": title, "date": date,
        "full_text": full_text.strip(), "judges": [],
        "citation": citation, "court": court
    }

def scrape_court(court_code, year_start, year_end):
    output_file = f"scraped_data/{court_code}_{year_start}_{year_end}.jsonl"
    already_scraped = set()
    if os.path.exists(output_file):
        with open(output_file) as f:
            for line in f:
                try: already_scraped.add(json.loads(line)["url"])
                except: pass
    print(f"Scraping {court_code} {year_start}-{year_end} — {len(already_scraped)} already done")

    total = len(already_scraped)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36")
        list_page = context.new_page()
        detail_page = context.new_page()

        with open(output_file, "a", encoding="utf-8") as f:
            for year in range(year_end, year_start - 1, -1):
                pg = 1
                year_count = 0
                while True:
                    url = f"{BASE_URL}/judgments/{court_code}/{year}/?page={pg}"
                    try:
                        list_page.goto(url, timeout=30000)
                        list_page.wait_for_load_state("networkidle")
                        list_page.wait_for_timeout(1500)
                        links = list_page.eval_on_selector_all(
                            "a[href*='/akn/ke/judgment/']",
                            "els => els.map(e => e.href)"
                        )
                        links = list(set(links))
                        if not links:
                            if pg > 1:
                                print(f"  {court_code} {year} — {year_count} cases")
                            break
                        for link in links:
                            if link in already_scraped: continue
                            try:
                                data = scrape_judgment(detail_page, link)
                                data["url"] = link
                                f.write(json.dumps(data) + "\n")
                                f.flush()
                                already_scraped.add(link)
                                total += 1
                                year_count += 1
                                print(f"  [{total}] {year} p{pg} — {data['title'][:60]}")
                            except Exception as e:
                                print(f"  FAIL {link}: {e}")
                            time.sleep(1)
                        pg += 1
                        time.sleep(2)
                    except Exception as e:
                        print(f"  Error {year} p{pg}: {e}")
                        break

        browser.close()
    print(f"\nDONE {court_code} {year_start}-{year_end} — {total} total")

if __name__ == "__main__":
    court      = sys.argv[1].upper() if len(sys.argv) > 1 else "KEHC"
    year_start = int(sys.argv[2]) if len(sys.argv) > 2 else START_YEAR
    year_end   = int(sys.argv[3]) if len(sys.argv) > 3 else END_YEAR
    scrape_court(court, year_start, year_end)

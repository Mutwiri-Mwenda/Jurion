from playwright.sync_api import sync_playwright
import json, os, time

BASE_URL = "https://new.kenyalaw.org"

TRIBUNALS = [
    "KECMAT", "KEEAT", "KEHAT", "KELEAT", "KEPPDT", "KESDT", "KESCAT",
    "KECMT", "KECT", "KECOPT", "KEIAT", "KEMSET", "KENCCART", "KEST", "KETAT",
    "KEBPRT", "KEET", "KELAT", "KENET", "KERRT",
    "KECOT", "KEIPT",
]

def scrape_judgment(page, url):
    page.goto(url, timeout=30000)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(500)
    title = ""
    try:
        title = page.inner_text("h1").strip()
    except:
        pass
    full_text = ""
    try:
        full_text = page.inner_text("article, .judgment-body, main, .akn-akomaNtoso").strip()
    except:
        full_text = page.inner_text("body").strip()[:5000]
    date = ""
    try:
        date = page.inner_text(".judgment-date, time, .date").strip()
    except:
        pass
    citation = ""
    try:
        citation = page.inner_text(".citation, .akn-FRBRuri").strip()
    except:
        pass
    return {"title": title, "full_text": full_text, "date": date, "citation": citation}

def scrape_tribunal(court_code):
    output_file = f"scraped_data/{court_code}.jsonl"
    already_scraped = set()
    if os.path.exists(output_file):
        with open(output_file) as f:
            for line in f:
                try:
                    already_scraped.add(json.loads(line)["url"])
                except:
                    pass
    print(f"Scraping {court_code} — {len(already_scraped)} already done")
    total = len(already_scraped)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36")
        list_page = context.new_page()
        detail_page = context.new_page()
        with open(output_file, "a", encoding="utf-8") as f:
            pg = 1
            while True:
                url = f"{BASE_URL}/judgments/{court_code}/?page={pg}"
                try:
                    list_page.goto(url, timeout=30000)
                    list_page.wait_for_load_state("networkidle")
                    list_page.wait_for_timeout(800)
                    links = list_page.eval_on_selector_all(
                        "a[href*='/akn/ke/judgment/']",
                        "els => els.map(e => e.href)"
                    )
                    links = list(set(links))
                    if not links:
                        print(f"  {court_code} done — {total} total")
                        break
                    for link in links:
                        if link in already_scraped:
                            continue
                        try:
                            data = scrape_judgment(detail_page, link)
                            data["url"] = link
                            data["court_code"] = court_code
                            f.write(json.dumps(data) + "\n")
                            f.flush()
                            already_scraped.add(link)
                            total += 1
                            print(f"  [{total}] {court_code} p{pg} — {data['title'][:60]}")
                        except Exception as e:
                            print(f"  FAIL {link}: {e}")
                        time.sleep(0.3)
                    pg += 1
                    time.sleep(0.8)
                except Exception as e:
                    print(f"  Error p{pg}: {e}")
                    break
        browser.close()

if __name__ == "__main__":
    import sys
    os.makedirs("scraped_data", exist_ok=True)
    codes = sys.argv[1:] if len(sys.argv) > 1 else TRIBUNALS
    for code in codes:
        scrape_tribunal(code)
    print("ALL DONE")

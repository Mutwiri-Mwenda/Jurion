import json
import os
import glob
import psycopg2
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()

conn = psycopg2.connect(
    host=os.getenv("DB_HOST"),
    port=os.getenv("DB_PORT"),
    dbname=os.getenv("DB_NAME"),
    user=os.getenv("DB_USER"),
    password=os.getenv("DB_PASSWORD")
)
cursor = conn.cursor()

SCRAPED_DATA_DIR = "../scraped_data"

def parse_date(date_str):
    if not date_str:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%B %d, %Y", "%d %B %Y"):
        try:
            return datetime.strptime(date_str[:10], fmt).date()
        except:
            continue
    return None

def load_file(filepath):
    court_code = os.path.basename(filepath).replace(".jsonl", "")
    loaded = 0
    skipped = 0
    errors = 0

    print(f"\nLoading {court_code}...")

    with open(filepath, "r", encoding="utf-8") as f:
        for line_num, line in enumerate(f, 1):
            line = line.strip()
            if not line:
                continue
            try:
                case = json.loads(line)

                url       = case.get("url", "").strip()
                title     = case.get("title", "").strip()
                full_text = case.get("full_text", "").strip()
                date_str  = case.get("date", "")
                court     = case.get("court", court_code).strip()

                # Skip missing URL or title
                if not url or not title:
                    skipped += 1
                    continue

                # Skip PDF-only cases with no readable text
                if not full_text or len(full_text) < 200:
                    skipped += 1
                    continue

                if "Loading PDF" in full_text or "Do you want to load it?" in full_text:
                    skipped += 1
                    continue

                date       = parse_date(date_str)
                word_count = len(full_text.split()) if full_text else 0

                cursor.execute("""
                    INSERT INTO judgments
                        (url, court_code, title, date, full_text, word_count)
                    VALUES
                        (%s, %s, %s, %s, %s, %s)
                    ON CONFLICT (url) DO NOTHING
                """, (url, court, title, date, full_text, word_count))

                if cursor.rowcount > 0:
                    loaded += 1
                else:
                    skipped += 1

                if line_num % 500 == 0:
                    conn.commit()
                    print(f"  {court_code}: {loaded} loaded, {skipped} skipped...")

            except json.JSONDecodeError:
                errors += 1
            except Exception as e:
                errors += 1
                print(f"  Error on line {line_num}: {e}")
                conn.rollback()

    conn.commit()
    print(f"  DONE {court_code}: {loaded} loaded | {skipped} skipped | {errors} errors")
    return loaded

def main():
    files = glob.glob(f"{SCRAPED_DATA_DIR}/*.jsonl")

    if not files:
        print(f"No .jsonl files found in {SCRAPED_DATA_DIR}")
        return

    print(f"Found {len(files)} court files to load:")
    for f in files:
        count = sum(1 for _ in open(f))
        print(f"  {os.path.basename(f)}: {count} cases")

    print("\nStarting load...")
    total = 0
    for filepath in sorted(files):
        total += load_file(filepath)

    cursor.execute("SELECT court_code, COUNT(*) FROM judgments GROUP BY court_code ORDER BY court_code")
    rows = cursor.fetchall()

    print(f"\n{'='*50}")
    print(f"LOAD COMPLETE — {total} total cases loaded")
    print(f"{'='*50}")
    print(f"{'Court':<12} {'Cases':>8}")
    print(f"{'-'*22}")
    for row in rows:
        print(f"{row[0]:<12} {row[1]:>8}")

    cursor.execute("SELECT COUNT(*) FROM judgments")
    grand_total = cursor.fetchone()[0]
    print(f"{'-'*22}")
    print(f"{'TOTAL':<12} {grand_total:>8}")

    cursor.close()
    conn.close()

if __name__ == "__main__":
    main()

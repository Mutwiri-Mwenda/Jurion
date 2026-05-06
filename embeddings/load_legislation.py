import os
import json
import psycopg2
import pdfplumber
import openai
import tiktoken
from dotenv import load_dotenv

load_dotenv()

openai.api_key = os.getenv("OPENAI_API_KEY")

conn = psycopg2.connect(
    host=os.getenv("DB_HOST"), port=os.getenv("DB_PORT"),
    dbname=os.getenv("DB_NAME"), user=os.getenv("DB_USER"),
    password=os.getenv("DB_PASSWORD")
)
cursor = conn.cursor()

# Create legislation tables
cursor.execute("""
CREATE TABLE IF NOT EXISTS legislation (
    id          uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    title       text NOT NULL,
    short_title text,
    doc_type    text NOT NULL DEFAULT 'act',
    year        int,
    chapter     text,
    url         text,
    full_text   text,
    created_at  timestamp NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS legislation_chunks (
    id            uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
    legislation_id uuid NOT NULL REFERENCES legislation(id) ON DELETE CASCADE,
    chunk_text    text NOT NULL,
    chunk_index   int NOT NULL,
    section_title text,
    embedding     vector(1536),
    created_at    timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_leg_chunks_embedding 
    ON legislation_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 50);
""")
conn.commit()
print("Tables ready")

enc = tiktoken.get_encoding("cl100k_base")

def chunk_text(text, max_tokens=400, overlap=50):
    words = text.split()
    chunks = []
    i = 0
    while i < len(words):
        chunk = words[i:i+max_tokens]
        chunks.append(" ".join(chunk))
        i += max_tokens - overlap
    return chunks

def get_embedding(text):
    resp = openai.embeddings.create(
        model="text-embedding-3-small",
        input=text[:8000]
    )
    return resp.data[0].embedding

def load_pdf(filepath, title, short_title, doc_type="act", year=None, chapter=None, url=None):
    print(f"\nLoading: {title}")
    
    # Check if already loaded
    cursor.execute("SELECT id FROM legislation WHERE title = %s", (title,))
    existing = cursor.fetchone()
    if existing:
        print(f"  Already loaded — skipping")
        return

    # Extract text
    with pdfplumber.open(filepath) as pdf:
        pages = []
        for page in pdf.pages:
            t = page.extract_text()
            if t: pages.append(t)
        full_text = "\n".join(pages)
        full_text = full_text.replace("\x00", "")  # remove NUL chars

    # Insert legislation record
    cursor.execute("""
        INSERT INTO legislation (title, short_title, doc_type, year, chapter, url, full_text)
        VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id
    """, (title, short_title, doc_type, year, chapter, url, full_text))
    leg_id = cursor.fetchone()[0]
    conn.commit()
    print(f"  Inserted legislation: {leg_id}")

    # Chunk and embed
    chunks = chunk_text(full_text)
    print(f"  {len(chunks)} chunks to embed...")
    
    for i, chunk in enumerate(chunks):
        if not chunk.strip():
            continue
        embedding = get_embedding(chunk)
        emb_str = "[" + ",".join(str(x) for x in embedding) + "]"
        cursor.execute("""
            INSERT INTO legislation_chunks (legislation_id, chunk_text, chunk_index, embedding)
            VALUES (%s, %s, %s, %s::vector)
        """, (leg_id, chunk, i, emb_str))
        if (i+1) % 10 == 0:
            conn.commit()
            print(f"  {i+1}/{len(chunks)} chunks embedded")
    
    conn.commit()
    print(f"  DONE: {len(chunks)} chunks embedded")

# ── Load documents ──────────────────────────────────────────────────
SCRAPED = "/Users/mac/Desktop/lsk/scraped_data"

DOCUMENTS = [
    {"file": f"{SCRAPED}/constitution.pdf",          "title": "Constitution of Kenya 2010",         "short_title": "Constitution",          "doc_type": "constitution", "year": 2010},
    {"file": f"{SCRAPED}/employment_act.pdf",         "title": "Employment Act 2007",                "short_title": "Employment Act",         "doc_type": "act",          "year": 2007},
    {"file": f"{SCRAPED}/land_act.pdf",               "title": "Land Act 2012",                      "short_title": "Land Act",               "doc_type": "act",          "year": 2012},
    {"file": f"{SCRAPED}/companies_act.pdf",          "title": "Companies Act 2015",                 "short_title": "Companies Act",          "doc_type": "act",          "year": 2015},
    {"file": f"{SCRAPED}/criminal_procedure_code.pdf","title": "Criminal Procedure Code",            "short_title": "CPC",                    "doc_type": "act",          "year": 1930},
    {"file": f"{SCRAPED}/penal_code.pdf",             "title": "Penal Code",                         "short_title": "Penal Code",             "doc_type": "act",          "year": 1930},
    {"file": f"{SCRAPED}/civil_procedure_act.pdf",    "title": "Civil Procedure Act",                "short_title": "Civil Procedure Act",    "doc_type": "act",          "year": 2010},
    {"file": f"{SCRAPED}/evidence_act.pdf",           "title": "Evidence Act",                       "short_title": "Evidence Act",           "doc_type": "act",          "year": 1989},
    {"file": f"{SCRAPED}/land_registration_act.pdf",  "title": "Land Registration Act 2012",         "short_title": "Land Registration Act",  "doc_type": "act",          "year": 2012},
    {"file": f"{SCRAPED}/labour_relations_act.pdf",   "title": "Labour Relations Act 2007",          "short_title": "Labour Relations Act",   "doc_type": "act",          "year": 2007},
]

for doc in DOCUMENTS:
    if os.path.exists(doc["file"]):
        load_pdf(
            doc["file"], doc["title"], doc["short_title"],
            doc.get("doc_type","act"), doc.get("year"), 
            doc.get("chapter"), doc.get("url")
        )
    else:
        print(f"FILE NOT FOUND: {doc['file']}")

cursor.close()
conn.close()
print("\nAll done.")

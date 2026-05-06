import os
import psycopg2
import tiktoken
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

conn = psycopg2.connect(
    host=os.getenv("DB_HOST"),
    port=os.getenv("DB_PORT"),
    dbname=os.getenv("DB_NAME"),
    user=os.getenv("DB_USER"),
    password=os.getenv("DB_PASSWORD")
)
cursor = conn.cursor()

CHUNK_SIZE    = 800     # tokens per chunk
CHUNK_OVERLAP = 100     # overlap between chunks
BATCH_SIZE    = 50      # cases per batch
MAX_TOKENS    = 200000  # safe limit under OpenAI's 300k max
MODEL         = "text-embedding-3-small"

enc = tiktoken.get_encoding("cl100k_base")


def chunk_text(text, chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP):
    if not text:
        return []
    tokens = enc.encode(text)

    # Truncate if over limit
    if len(tokens) > MAX_TOKENS:
        print(f"  Truncating from {len(tokens):,} to {MAX_TOKENS:,} tokens")
        tokens = tokens[:MAX_TOKENS]

    chunks = []
    start  = 0
    while start < len(tokens):
        end          = min(start + chunk_size, len(tokens))
        chunk_tokens = tokens[start:end]
        chunks.append(enc.decode(chunk_tokens))
        if end == len(tokens):
            break
        start += chunk_size - overlap
    return chunks


def embed_texts(texts):
    response = client.embeddings.create(
        model=MODEL,
        input=texts
    )
    return [item.embedding for item in response.data]


def embed_judgment(judgment_id, title, full_text):
    # Combine title + text for better context
    raw      = f"{title}\n\n{full_text}" if full_text else title
    chunks   = chunk_text(raw)

    if not chunks:
        return 0

    # Delete existing chunks if re-embedding
    cursor.execute(
        "DELETE FROM judgment_chunks WHERE judgment_id = %s",
        (str(judgment_id),)
    )

    # Embed in batches of 50 chunks at a time
    all_embeddings = []
    for i in range(0, len(chunks), 50):
        batch      = chunks[i:i+50]
        embeddings = embed_texts(batch)
        all_embeddings.extend(embeddings)

    # Save chunks and embeddings
    for i, (chunk, embedding) in enumerate(zip(chunks, all_embeddings)):
        cursor.execute("""
            INSERT INTO judgment_chunks
                (judgment_id, chunk_index, chunk_text, embedding, token_count)
            VALUES (%s, %s, %s, %s::vector, %s)
        """, (
            str(judgment_id),
            i,
            chunk,
            str(embedding),
            len(enc.encode(chunk))
        ))

    # Mark judgment as embedded
    cursor.execute(
        "UPDATE judgments SET is_embedded = TRUE WHERE id = %s",
        (str(judgment_id),)
    )

    return len(chunks)


def reset_failed():
    """Reset cases that were never embedded due to errors"""
    cursor.execute("""
        UPDATE judgments
        SET is_embedded = FALSE
        WHERE is_embedded = TRUE
        AND id NOT IN (
            SELECT DISTINCT judgment_id FROM judgment_chunks
        )
    """)
    reset_count = cursor.rowcount
    conn.commit()
    if reset_count > 0:
        print(f"Reset {reset_count} failed cases for re-embedding")


def main():
    # First reset any failed cases
    reset_failed()

    # Count pending judgments
    cursor.execute(
        "SELECT COUNT(*) FROM judgments WHERE is_embedded = FALSE"
    )
    total_pending = cursor.fetchone()[0]

    if total_pending == 0:
        print("All judgments already embedded!")
        cursor.execute("SELECT COUNT(*) FROM judgment_chunks")
        total_chunks = cursor.fetchone()[0]
        print(f"Total chunks in database: {total_chunks:,}")
        return

    # Count already done
    cursor.execute(
        "SELECT COUNT(*) FROM judgments WHERE is_embedded = TRUE"
    )
    already_done = cursor.fetchone()[0]

    print(f"{'='*60}")
    print(f"JURION EMBEDDINGS PIPELINE")
    print(f"{'='*60}")
    print(f"Already embedded : {already_done:,}")
    print(f"Pending          : {total_pending:,}")
    print(f"Estimated cost   : ${total_pending * 0.0000005:.4f}")
    print(f"{'='*60}\n")

    processed    = 0
    total_chunks = 0
    errors       = 0

    while True:
        # Fetch next batch
        cursor.execute("""
            SELECT id, title, full_text
            FROM judgments
            WHERE is_embedded = FALSE
            LIMIT %s
        """, (BATCH_SIZE,))

        batch = cursor.fetchall()
        if not batch:
            break

        for judgment_id, title, full_text in batch:
            try:
                chunks = embed_judgment(judgment_id, title, full_text)
                conn.commit()
                processed    += 1
                total_chunks += chunks

                total_done = already_done + processed
                total_all  = already_done + total_pending
                pct        = (total_done / total_all) * 100

                print(
                    f"[{total_done:,}/{total_all:,}] {pct:.1f}% | "
                    f"{chunks} chunks | {title[:55]}"
                )

            except Exception as e:
                errors += 1
                conn.rollback()
                print(f"  ERROR: {title[:50]} — {e}")

    # Final stats
    cursor.execute("SELECT COUNT(*) FROM judgment_chunks")
    total_in_db = cursor.fetchone()[0]

    cursor.execute("""
        SELECT court_code, COUNT(*) 
        FROM judgments 
        WHERE is_embedded = TRUE 
        GROUP BY court_code 
        ORDER BY court_code
    """)
    rows = cursor.fetchall()

    print(f"\n{'='*60}")
    print(f"EMBEDDINGS COMPLETE")
    print(f"{'='*60}")
    print(f"Judgments embedded : {processed:,}")
    print(f"Chunks created     : {total_chunks:,}")
    print(f"Total chunks in DB : {total_in_db:,}")
    print(f"Errors             : {errors}")
    print(f"\nEmbedded by court:")
    for row in rows:
        print(f"  {row[0]:<12} {row[1]:>8,}")

    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
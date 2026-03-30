"""
main.py  (MongoDB-free version)
================================
Replaces motor/MongoDB with a simple local JSON file database.

Storage: backend/db.json  — auto-created on first run.
Format:  { "analyses": [ {...}, {...}, ... ] }

No Docker, no MongoDB, no extra dependencies.
All API routes are identical to the MongoDB version.
"""

import json
import uuid
import logging
import asyncio
from datetime import datetime, timezone
from pathlib import Path
from contextlib import asynccontextmanager

import aiofiles
from fastapi import FastAPI, File, Form, UploadFile, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ml_engine import analyse_resume

# ── Config ──────────────────────────────────────────────────────────────────────
DB_PATH      = Path(__file__).parent / "db.json"
MAX_PDF_SIZE = 10 * 1024 * 1024   # 10 MB

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s  %(levelname)-8s  %(name)s — %(message)s")

_db_lock = asyncio.Lock()   # prevents concurrent writes corrupting the file


# ══════════════════════════════════════════════════════════════════════════════
# JSON file helpers
# ══════════════════════════════════════════════════════════════════════════════

def _init_db():
    if not DB_PATH.exists():
        DB_PATH.write_text(json.dumps({"analyses": []}, indent=2))
        logger.info(f"Created db.json at {DB_PATH}")

async def _read_db() -> dict:
    async with aiofiles.open(DB_PATH, "r", encoding="utf-8") as f:
        return json.loads(await f.read())

async def _write_db(data: dict):
    async with aiofiles.open(DB_PATH, "w", encoding="utf-8") as f:
        await f.write(json.dumps(data, indent=2, ensure_ascii=False))

async def _insert(doc: dict) -> str:
    doc_id = str(uuid.uuid4())
    doc["_id"] = doc_id
    async with _db_lock:
        data = await _read_db()
        data["analyses"].append(doc)
        await _write_db(data)
    return doc_id

async def _list(skip: int, limit: int):
    async with _db_lock:
        data = await _read_db()
    all_items = sorted(data.get("analyses", []),
                       key=lambda x: x.get("created_at", ""), reverse=True)
    total = len(all_items)
    page  = all_items[skip: skip + limit]
    # drop heavy resume_text from list view
    light = [{k: v for k, v in item.items() if k != "resume_text"} for item in page]
    return light, total

async def _get_by_id(doc_id: str):
    async with _db_lock:
        data = await _read_db()
    return next((i for i in data.get("analyses", []) if i.get("_id") == doc_id), None)


# ══════════════════════════════════════════════════════════════════════════════
# Verdict
# ══════════════════════════════════════════════════════════════════════════════

def _verdict(score: float) -> str:
    if score >= 0.75: return "Shortlist"
    if score >= 0.50: return "Review"
    return "Reject"


# ══════════════════════════════════════════════════════════════════════════════
# App
# ══════════════════════════════════════════════════════════════════════════════

@asynccontextmanager
async def lifespan(app: FastAPI):
    _init_db()
    logger.info(f"JSON database ready → {DB_PATH.resolve()}")
    yield

app = FastAPI(title="Resume Screener API", version="1.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all origins for dev/deployment flexibility
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)


# ══════════════════════════════════════════════════════════════════════════════
# Routes
# ══════════════════════════════════════════════════════════════════════════════

@app.get("/api/health")
async def health():
    return {"status": "ok", "storage": "json_file",
            "db_path": str(DB_PATH.resolve()), "db_exists": DB_PATH.exists()}


@app.post("/api/analyse")
async def analyse_endpoint(resume: UploadFile = File(...), jd_text: str = Form(...)):
    if not resume.filename.lower().endswith(".pdf"):
        raise HTTPException(400, "Only PDF files are supported.")
    jd = jd_text.strip()
    if len(jd) < 50:
        raise HTTPException(400, "Job description must be at least 50 characters.")
    pdf = await resume.read()
    if not pdf:
        raise HTTPException(400, "Uploaded file is empty.")
    if len(pdf) > MAX_PDF_SIZE:
        raise HTTPException(413, "File too large (max 10 MB).")

    logger.info(f"Analysing: {resume.filename}")
    try:
        result = analyse_resume(pdf_bytes=pdf, jd_text=jd)
    except ValueError as e:
        raise HTTPException(422, str(e))
    except Exception as e:
        logger.exception("ML pipeline error")
        raise HTTPException(500, f"ML error: {e}")

    v       = _verdict(result["score"])
    ts      = datetime.now(timezone.utc).isoformat()
    doc_id  = await _insert({
        "filename": resume.filename, "jd_text": jd,
        "resume_text": result["resume_text"], "score": result["score"],
        "explanation": result["explanation"], "verdict": v, "created_at": ts,
    })

    return JSONResponse({"id": doc_id, "filename": resume.filename,
                         "score": result["score"],
                         "score_pct": round(result["score"] * 100, 1),
                         "verdict": v, "explanation": result["explanation"],
                         "created_at": ts})


@app.get("/api/history")
async def history(page: int = Query(1, ge=1), limit: int = Query(10, ge=1, le=50)):
    skip = (page - 1) * limit
    results, total = await _list(skip, limit)
    return {"total": total, "page": page, "limit": limit,
            "pages": max(1, (total + limit - 1) // limit), "results": results}


@app.get("/api/history/{doc_id}")
async def get_one(doc_id: str):
    doc = await _get_by_id(doc_id)
    if not doc:
        raise HTTPException(404, "Not found.")
    return doc


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

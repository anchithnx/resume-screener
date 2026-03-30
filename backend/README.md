# ResumeIQ — BERT + LIME Resume Screening System

A production-grade, explainable AI resume screener. Upload a PDF resume,
paste a job description, and get a semantic match score with LIME keyword
importance weights explaining *why* the score is what it is.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      React Frontend (Vite)                  │
│  ┌───────────────┐  ┌──────────────────┐  ┌─────────────┐  │
│  │  Upload Zone  │  │  JD Textarea     │  │  History    │  │
│  │  (drag+drop)  │  │  (min 50 chars)  │  │  Sidebar    │  │
│  └───────────────┘  └──────────────────┘  └─────────────┘  │
│        │                    │                               │
│        └─────────────── POST /api/analyse ─────────────────►│
│                                                             │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  Result Panel                                         │  │
│  │  ┌──────────────┐  ┌────────────────────────────────┐ │  │
│  │  │  Score Gauge │  │  XAIVisualization (Recharts)   │ │  │
│  │  │  (SVG arc)   │  │  Horizontal bar chart          │ │  │
│  │  │  0–100%      │  │  green=match / red=mismatch    │ │  │
│  │  └──────────────┘  └────────────────────────────────┘ │  │
│  └───────────────────────────────────────────────────────┘  │
└──────────────────────────────┬──────────────────────────────┘
                               │ multipart/form-data
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                   FastAPI Backend (Python)                   │
│                                                             │
│  POST /api/analyse                                          │
│    1. Validate file (.pdf ≤ 10MB) + JD (≥ 50 chars)        │
│    2. Call ml_engine.analyse_resume()                       │
│    3. Derive verdict (Shortlist / Review / Reject)          │
│    4. Persist to MongoDB via motor (async)                  │
│    5. Return JSON response                                  │
│                                                             │
│  GET  /api/history   — paginated past analyses              │
│  GET  /api/health    — liveness probe                       │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                  ml_engine.py — ML Pipeline                 │
│                                                             │
│  Step 1 · PDF Text Extraction                               │
│    pdfplumber → extract_text_from_pdf() → clean_text()      │
│                                                             │
│  Step 2 · BERT Embeddings                                   │
│    all-MiniLM-L6-v2 → 384-dim sentence embeddings          │
│    embed_texts([resume, jd]) → cosine_similarity()          │
│                                                             │
│  Step 3 · LIME Explainability                               │
│    LimeTextExplainer.explain_instance()                     │
│    ├── Tokenise resume → word list                          │
│    ├── Generate 500 perturbed texts (random word masking)   │
│    ├── Black-box predictor: embed → cosine sim → [0,1]      │
│    ├── Locality-weighted linear regression (LASSO)          │
│    └── Extract top-10 coefficient weights                   │
└──────────────────────────────┬──────────────────────────────┘
                               │
                               ▼
                  ┌────────────────────────┐
                  │  MongoDB (motor async) │
                  │  Collection: analyses  │
                  │  ─────────────────     │
                  │  filename              │
                  │  jd_text              │
                  │  resume_text          │
                  │  score: float         │
                  │  verdict: str         │
                  │  explanation: [...]   │
                  │  created_at: datetime │
                  └────────────────────────┘
```

---

## LIME Perturbation Logic (Explained)

```
Original resume text:
  "Python developer with 3 years experience in Django REST APIs and AWS..."

LIME generates perturbed versions (500 samples):
  Sample 1: "Python developer with ___  ___  in Django REST APIs and AWS..."
  Sample 2: "___ developer with 3 years experience in ___ REST APIs and ___..."
  Sample 3: "Python ___ with 3 years ___ in Django ___ ___ and AWS..."
  ...

For each sample → BERT embed → cosine sim with JD embedding → score

Surrogate model (LASSO linear regression):
  X = binary matrix [500 × vocab_size]  (1 if word present, 0 if masked)
  y = cosine similarity scores [500]
  β = LASSO coefficients = LIME weights

β["Python"]  = +0.142  → "Python" strongly pushes towards Match
β["intern"]  = -0.089  → "intern" pushes towards Rejection
β["Django"]  = +0.067  → "Django" supports Match moderately
```

---

## Project Structure

```
resume-screener/
├── requirements.txt            # Python backend deps
├── package.json                # Root (or reference frontend/package.json)
│
├── backend/
│   ├── main.py                 # FastAPI app + MongoDB routes
│   ├── ml_engine.py            # BERT + LIME core logic
│   └── .env.example            # Environment variables template
│
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── postcss.config.js
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx                         # Main dashboard
        └── components/
            └── XAIVisualization.jsx        # Recharts LIME bar chart
```

---

## Setup & Run

### Prerequisites
- Python 3.10+
- Node.js 18+
- MongoDB running locally on port 27017 (or update `MONGO_URI` in `.env`)

### Backend

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# Install dependencies
pip install -r ../requirements.txt

# Copy and edit environment variables
cp .env.example .env

# Start FastAPI server (with hot reload)
python main.py
# → Server at http://localhost:8000
# → API docs at http://localhost:8000/docs
```

> **First run**: sentence-transformers will download `all-MiniLM-L6-v2` (~80MB).
> Subsequent runs load from cache in `~/.cache/torch/sentence_transformers/`.

### Frontend

```bash
cd frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
# → App at http://localhost:5173
```

### MongoDB

```bash
# macOS (Homebrew)
brew services start mongodb-community

# Ubuntu/Debian
sudo systemctl start mongod

# Docker (no installation required)
docker run -d -p 27017:27017 --name mongo mongo:7
```

---

## API Reference

### `POST /api/analyse`
**Content-Type:** `multipart/form-data`

| Field     | Type   | Required | Description              |
|-----------|--------|----------|--------------------------|
| `resume`  | File   | ✅        | PDF resume (max 10 MB)   |
| `jd_text` | string | ✅        | Job description (≥50 chars) |

**Response:**
```json
{
  "id":          "665f3a1b2c4d5e6f7a8b9c0d",
  "filename":    "john_doe_resume.pdf",
  "score":       0.7823,
  "score_pct":   78.2,
  "verdict":     "Shortlist",
  "explanation": [
    { "word": "Python",     "weight":  0.14231, "label": "Match"    },
    { "word": "Django",     "weight":  0.09812, "label": "Match"    },
    { "word": "intern",     "weight": -0.07654, "label": "Mismatch" },
    ...
  ],
  "created_at":  "2024-06-04T12:30:00.000Z"
}
```

### `GET /api/history?page=1&limit=10`
Returns paginated past analyses (newest first).
Heavy fields (`resume_text`) excluded from list view.

### `GET /api/health`
Returns `{ "status": "ok", "mongo": "connected" }`.

---

## Verdict Thresholds

| Score       | Verdict    | Meaning                          |
|-------------|------------|----------------------------------|
| ≥ 75%       | Shortlist  | Strong semantic match with JD    |
| 50% – 74%   | Review     | Partial match — human review     |
| < 50%       | Reject     | Insufficient alignment           |

Thresholds are easily tunable in `backend/main.py → _score_to_verdict()`.

---

## Performance Notes

- **Embedding**: ~50ms per text on CPU (MiniLM is fast by design)
- **LIME (500 samples)**: ~30–60s on CPU (500 × ~50ms embedding calls)
  - Reduce `LIME_NUM_SAMPLES` to 100–200 for faster (less stable) explanations
  - Use GPU if available — `sentence-transformers` auto-detects CUDA
- **MongoDB**: async I/O via `motor` — zero blocking on the event loop

---

## Extending the System

- **Swap embedding model**: Replace `"all-MiniLM-L6-v2"` with any HuggingFace model
- **Add global explanations**: Use SHAP `DeepExplainer` for population-level analysis
- **Multi-resume batch**: Add `POST /api/batch` endpoint with background task queue
- **Authentication**: Add FastAPI `Depends(oauth2_scheme)` + JWT tokens
- **Deployment**: Dockerise with `FROM python:3.11-slim` + `FROM node:18-alpine`

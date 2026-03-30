"""
ml_engine.py
============
Core ML pipeline for resume screening.

Architecture:
  1. PDF Text Extraction  — pdfplumber
  2. BERT Embeddings      — sentence-transformers (all-MiniLM-L6-v2)
  3. Cosine Similarity    — scikit-learn
  4. LIME Explanation     — lime.lime_text.LimeTextExplainer

LIME Perturbation Logic (explained):
  LIME works by treating the model as a black box. Given the resume text:
    a) It creates N perturbed versions by randomly masking out words
       (replacing them with a blank string "" or "[MASK]").
    b) Each perturbed resume is embedded by the same BERT model.
    c) Similarity to the JD embedding is recalculated for each perturbed text.
    d) A local linear regression model is fit on:
         X = binary presence/absence matrix of words
         y = similarity scores from the black-box
    e) The linear weights of this surrogate model ARE the "importance" scores.
       A word with a large positive weight means: when present, similarity goes up.
       A word with a large negative weight means: when present, similarity goes down.
"""

import re
import logging
import numpy as np
import pdfplumber
from io import BytesIO
from typing import List, Tuple, Dict, Any

from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity
from lime.lime_text import LimeTextExplainer

# ── Logger ──────────────────────────────────────────────────────────────────────
logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

# ── Load Model Once at Import Time ──────────────────────────────────────────────
# all-MiniLM-L6-v2: compact (80MB), fast, 384-dim sentence embeddings.
# It maps sentences to a dense vector space optimised for semantic similarity.
logger.info("Loading SentenceTransformer model (all-MiniLM-L6-v2)...")
_MODEL = SentenceTransformer("all-MiniLM-L6-v2")
logger.info("Model loaded successfully.")

# ── Constants ───────────────────────────────────────────────────────────────────
LIME_NUM_SAMPLES = 500   # Perturbed samples for LIME. Higher → more stable but slower.
LIME_NUM_FEATURES = 10   # Top-N keywords to surface in the explanation.
LIME_CLASS_NAMES = ["No Match", "Match"]


# ══════════════════════════════════════════════════════════════════════════════
# 1. PDF TEXT EXTRACTION
# ══════════════════════════════════════════════════════════════════════════════

def extract_text_from_pdf(pdf_bytes: bytes) -> str:
    """
    Extract all text from a PDF byte stream using pdfplumber.

    pdfplumber is preferred over PyMuPDF/pdfminer because it preserves
    tabular layout (work history tables, skill grids) reasonably well
    and provides direct character-level access for future OCR fallback.

    Args:
        pdf_bytes: Raw bytes of the uploaded PDF file.

    Returns:
        Cleaned, concatenated plain text from all pages.

    Raises:
        ValueError: If the PDF contains no extractable text (scanned image PDF).
    """
    text_parts: List[str] = []

    with pdfplumber.open(BytesIO(pdf_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            raw = page.extract_text()
            if raw:
                text_parts.append(raw)
            else:
                logger.warning(f"Page {page_num} yielded no text (possible image-only page).")

    if not text_parts:
        raise ValueError(
            "Could not extract text from the PDF. "
            "This may be a scanned image PDF. Please upload a text-based PDF."
        )

    full_text = "\n".join(text_parts)
    return _clean_text(full_text)


def _clean_text(text: str) -> str:
    """
    Normalise extracted text:
      - Collapse excessive whitespace / newlines
      - Remove non-ASCII noise characters (artifacts from PDF fonts)
      - Strip leading/trailing whitespace
    """
    # Replace non-breaking spaces and other unicode whitespace variants
    text = text.replace("\xa0", " ").replace("\u200b", "")
    # Collapse runs of whitespace (preserve single newlines for readability)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    # Remove control characters
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    return text.strip()


# ══════════════════════════════════════════════════════════════════════════════
# 2. BERT EMBEDDING + COSINE SIMILARITY
# ══════════════════════════════════════════════════════════════════════════════

def embed_texts(texts: List[str]) -> np.ndarray:
    """
    Encode a list of texts into 384-dimensional BERT embeddings.

    The model normalises the vectors (unit length), making cosine similarity
    equivalent to a dot product — this is slightly faster at inference.

    Args:
        texts: List of strings to embed.

    Returns:
        numpy array of shape (len(texts), 384).
    """
    return _MODEL.encode(texts, convert_to_numpy=True, show_progress_bar=False)


def compute_similarity(resume_text: str, jd_text: str) -> float:
    """
    Compute semantic similarity between a resume and a job description.

    Returns a float in [0.0, 1.0] where 1.0 = perfect semantic match.

    The sentence-transformer embedding captures semantic meaning, so
    "Python developer" and "software engineer (Python)" would score high
    even though surface word overlap is low.
    """
    embeddings = embed_texts([resume_text, jd_text])
    resume_emb = embeddings[0].reshape(1, -1)
    jd_emb     = embeddings[1].reshape(1, -1)

    score = cosine_similarity(resume_emb, jd_emb)[0][0]
    # Clamp to [0, 1] — cosine can theoretically go slightly negative for
    # very dissimilar short texts after normalisation quirks.
    return float(np.clip(score, 0.0, 1.0))


# ══════════════════════════════════════════════════════════════════════════════
# 3. LIME EXPLAINABILITY
# ══════════════════════════════════════════════════════════════════════════════

def explain_with_lime(
    resume_text: str,
    jd_text: str,
    num_features: int = LIME_NUM_FEATURES,
    num_samples: int = LIME_NUM_SAMPLES,
) -> List[Dict[str, Any]]:
    """
    Use LIME to identify which words in the resume most influenced the
    similarity score against the job description.

    ── How the Perturbation Loop Works ─────────────────────────────────────────
    LIME internally does the following:

      Step 1 – Tokenise: Split resume text into words (tokens).

      Step 2 – Perturb: Generate `num_samples` variations of the resume by
               randomly setting a subset of word positions to empty string "".
               Each variation is represented as a binary vector:
                 x_i[j] = 1 if word j is PRESENT in variation i, else 0

      Step 3 – Black-box scoring: Pass all perturbed texts through our
               predictor function, which:
                 a) Embeds each perturbed text with BERT
                 b) Computes cosine similarity to the JD embedding
                 c) Returns [[1-score, score], ...] — 2-class probabilities
                    for "No Match" and "Match"

      Step 4 – Locality weighting: Weight each perturbed sample by its
               cosine distance to the original resume (closer = more weight).
               This makes LIME *local* — it explains THIS specific input,
               not the global model behaviour.

      Step 5 – Surrogate fit: Fit a LASSO linear regression on:
                 X = binary word-presence matrix (num_samples × vocab_size)
                 y = similarity scores from Step 3
               with feature selection limited to `num_features` words.

      Step 6 – Extract coefficients: The linear weights ARE the importances.
               Positive weight → word pushes similarity UP (towards "Match")
               Negative weight → word pushes similarity DOWN (towards "No Match")

    Args:
        resume_text:  Extracted text of the resume.
        jd_text:      Job description text.
        num_features: Number of top influential keywords to return.
        num_samples:  Number of perturbed samples (tradeoff: speed vs stability).

    Returns:
        List of dicts: [{"word": str, "weight": float, "label": str}, ...]
        Sorted by absolute weight descending.
    """

    # Pre-compute JD embedding once — shared across all perturbed samples
    jd_embedding: np.ndarray = embed_texts([jd_text])[0].reshape(1, -1)

    # ── Predictor (Black-Box) ──────────────────────────────────────────────────
    # LIME requires a function: List[str] → np.ndarray of shape (N, num_classes)
    # We formulate this as a 2-class problem: "No Match" (col 0) and "Match" (col 1)
    def _predictor(perturbed_texts: List[str]) -> np.ndarray:
        """
        For each perturbed resume text, compute semantic similarity to JD.

        This is the "black box" that LIME probes. It must be:
          - Callable with a list of texts
          - Return a 2D array of shape (len(texts), num_classes)

        We batch the embedding call for efficiency (GPU/CPU parallelism).
        """
        if not perturbed_texts:
            return np.empty((0, 2))

        # Batch embed all perturbed texts in one forward pass
        # Empty / very short texts (all words masked) are handled gracefully
        # by sentence-transformers — they return a near-zero vector.
        perturbed_embeddings: np.ndarray = embed_texts(perturbed_texts)

        # Compute cosine similarity of each perturbed resume to the JD
        # Shape: (N, 1) → flatten to (N,)
        similarities: np.ndarray = cosine_similarity(
            perturbed_embeddings, jd_embedding
        ).flatten()

        # Clip to [0, 1] for valid probability interpretation
        similarities = np.clip(similarities, 0.0, 1.0)

        # Stack into (N, 2): column 0 = P(No Match), column 1 = P(Match)
        return np.column_stack([1.0 - similarities, similarities])

    # ── LIME Explainer Setup ───────────────────────────────────────────────────
    explainer = LimeTextExplainer(
        class_names=LIME_CLASS_NAMES,
        # bow=True uses bag-of-words tokenisation (default).
        # For resume text this is appropriate — word order matters less
        # than the presence of domain keywords (Python, React, etc.)
        bow=True,
        # split_expression splits text into tokens for perturbation.
        # Default regex handles most resume formats correctly.
        split_expression=r"\s+",
        random_state=42,          # Reproducible explanations
    )

    logger.info(
        f"Running LIME with {num_samples} samples, extracting {num_features} features..."
    )

    # ── Generate Explanation ───────────────────────────────────────────────────
    # explain_instance runs the full perturbation loop described above.
    # labels=(1,) means we explain the "Match" class — positive weights = match-promoting words.
    explanation = explainer.explain_instance(
        text_instance=resume_text,
        classifier_fn=_predictor,
        num_features=num_features,
        num_samples=num_samples,
        labels=(1,),             # Explain class index 1 = "Match"
    )

    # ── Extract and Format Results ─────────────────────────────────────────────
    # explanation.as_list(label=1) returns: List[Tuple[str, float]]
    #   e.g. [("Python", 0.15), ("intern", -0.08), ...]
    raw_weights: List[Tuple[str, float]] = explanation.as_list(label=1)

    results: List[Dict[str, Any]] = []
    for word, weight in raw_weights:
        results.append({
            "word": word,
            "weight": round(float(weight), 6),
            # Label for chart colouring: positive weight = supports match
            "label": "Match" if weight > 0 else "Mismatch",
        })

    # Sort by absolute importance (largest influence first)
    results.sort(key=lambda x: abs(x["weight"]), reverse=True)

    logger.info(f"LIME explanation complete. Top word: {results[0]['word'] if results else 'N/A'}")
    return results


# ══════════════════════════════════════════════════════════════════════════════
# 4. HIGH-LEVEL PIPELINE ENTRY POINT
# ══════════════════════════════════════════════════════════════════════════════

def analyse_resume(
    pdf_bytes: bytes,
    jd_text: str,
) -> Dict[str, Any]:
    """
    End-to-end pipeline: PDF → score + LIME explanation.

    Called by the FastAPI route handler.

    Args:
        pdf_bytes: Raw bytes of the uploaded PDF file.
        jd_text:   Job description as plain text.

    Returns:
        {
          "resume_text": str,         # Extracted resume text
          "score": float,             # Cosine similarity [0, 1]
          "explanation": List[dict],  # LIME keyword weights
        }
    """
    logger.info("Step 1/3: Extracting text from PDF...")
    resume_text = extract_text_from_pdf(pdf_bytes)
    logger.info(f"Extracted {len(resume_text)} characters from PDF.")

    logger.info("Step 2/3: Computing BERT cosine similarity...")
    score = compute_similarity(resume_text, jd_text)
    logger.info(f"Similarity score: {score:.4f}")

    logger.info("Step 3/3: Running LIME explainability...")
    explanation = explain_with_lime(resume_text, jd_text)

    return {
        "resume_text": resume_text,
        "score": score,
        "explanation": explanation,
    }

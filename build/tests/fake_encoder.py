import hashlib
import math

import numpy as np

from olbuild.parse import normalize_label

DIM = 384
SCIFI_DESCRIPTION = "Science fiction about the future, space and technology"
WEIGHT_MAIN = 0.9
WEIGHT_SIDE = math.sqrt(1 - WEIGHT_MAIN**2)


def _unit(vector: np.ndarray) -> np.ndarray:
    return vector / np.linalg.norm(vector)


def _hashed(text: str) -> np.ndarray:
    seed = int.from_bytes(hashlib.sha256(text.encode("utf-8")).digest()[:8], "big")
    return _unit(np.random.default_rng(seed).standard_normal(DIM))


def _axis(index: int) -> np.ndarray:
    vector = np.zeros(DIM)
    vector[index] = 1.0
    return vector


def _fixed() -> dict[str, np.ndarray]:
    return {
        normalize_label(SCIFI_DESCRIPTION): _axis(0),
        "science fiction": WEIGHT_MAIN * _axis(0) + WEIGHT_SIDE * _axis(1),
        "space opera": WEIGHT_MAIN * _axis(0) + WEIGHT_SIDE * _axis(2),
    }


FIXED = _fixed()


def fake_encode(texts: list[str], prefix: str) -> np.ndarray:
    rows = []
    for text in texts:
        key = normalize_label(text)
        rows.append(FIXED[key] if key in FIXED else _hashed(prefix + key))
    return np.array(rows, dtype=np.float64).reshape(len(texts), DIM)

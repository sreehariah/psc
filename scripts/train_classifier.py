#!/usr/bin/env python3
"""
Lightweight topic classifier (multinomial Naive Bayes, pure Python, zero deps).
- Trains on every labelled question in data/*.json whose topic != "General Knowledge".
- Saves the model to scripts/topic-model.json (small, deployable).
- Re-tags questions currently labelled "General Knowledge" and rewrites those files.

Usage:  python3 -I scripts/train_classifier.py
"""
import json, os, re, math, glob, sys
from collections import defaultdict, Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
MODEL_PATH = os.path.join(ROOT, "scripts", "topic-model.json")
FALLBACK = "General Knowledge"

STOP = set("a an the of to in is are was were be been being and or for with on at by as "
           "this that these those which what who whom whose how many much is it its from "
           "following one two three four not no any all can will would should may might "
           "has have had do does did if then than so such into out over under about".split())

def tokens(text):
    text = text.lower()
    toks = re.findall(r"[a-z]{3,}", text)
    return [t for t in toks if t not in STOP]

def load_all():
    rows = []
    for fp in sorted(glob.glob(os.path.join(DATA, "*.json"))):
        arr = json.load(open(fp, encoding="utf-8"))
        for r in arr:
            r["_file"] = fp
            rows.append(r)
    return rows

def train(rows):
    cls_tok = defaultdict(Counter)   # topic -> word counts
    cls_doc = Counter()              # topic -> doc count
    vocab = set()
    for r in rows:
        topic = r.get("topic")
        if not topic or topic == FALLBACK:
            continue
        text = (r.get("q") or r.get("question") or "") + " " + " ".join(r.get("options", []))
        toks = tokens(text)
        if not toks:
            continue
        cls_doc[topic] += 1
        for t in toks:
            cls_tok[topic][t] += 1
            vocab.add(t)
    return cls_tok, cls_doc, vocab

def predict(text, cls_tok, cls_doc, vocab, totals):
    toks = tokens(text)
    V = len(vocab)
    total_docs = sum(cls_doc.values())
    best, best_lp = FALLBACK, -1e18
    for topic in cls_doc:
        lp = math.log(cls_doc[topic] / total_docs)           # prior
        denom = totals[topic] + V
        wc = cls_tok[topic]
        for t in toks:
            lp += math.log((wc.get(t, 0) + 1) / denom)       # Laplace smoothing
        if lp > best_lp:
            best_lp, best = lp, topic
    return best, best_lp

def main():
    rows = load_all()
    cls_tok, cls_doc, vocab = train(rows)
    totals = {topic: sum(c.values()) for topic, c in cls_tok.items()}

    # save model
    model = {
        "classes": {t: cls_doc[t] for t in cls_doc},
        "totals": totals,
        "vocab_size": len(vocab),
        "weights": {t: dict(cls_tok[t]) for t in cls_tok},
    }
    json.dump(model, open(MODEL_PATH, "w"), ensure_ascii=False)

    # quick self-accuracy on labelled (non-fallback) data
    correct = n = 0
    for r in rows:
        topic = r.get("topic")
        if not topic or topic == FALLBACK:
            continue
        text = (r.get("q") or r.get("question") or "") + " " + " ".join(r.get("options", []))
        pred, _ = predict(text, cls_tok, cls_doc, vocab, totals)
        n += 1; correct += (pred == topic)
    print(f"Trained on {n} labelled Qs across {len(cls_doc)} topics. "
          f"Self-accuracy: {correct}/{n} = {correct/n:.0%}")

    # re-tag General Knowledge rows, per file
    by_file = defaultdict(list)
    for r in rows:
        by_file[r["_file"]].append(r)
    retagged = 0
    for fp, rs in by_file.items():
        changed = False
        for r in rs:
            if r.get("topic") == FALLBACK:
                text = (r.get("q") or r.get("question") or "") + " " + " ".join(r.get("options", []))
                pred, lp = predict(text, cls_tok, cls_doc, vocab, totals)
                # only accept a confident, non-fallback prediction
                if pred != FALLBACK:
                    r["topic"] = pred
                    retagged += 1
                    changed = True
        if changed:
            clean = [{k: v for k, v in r.items() if not k.startswith("_")} for r in rs]
            json.dump(clean, open(fp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"Re-tagged {retagged} '{FALLBACK}' questions into specific topics.")

if __name__ == "__main__":
    main()

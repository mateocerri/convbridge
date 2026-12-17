"""Lee una base de opencode 2.x desde dentro de WSL.

Desde Windows, SQLite no puede abrir en solo lectura una base WAL sobre \\wsl.localhost
(no hay mapeo de memoria para -shm). Dentro de WSL sí. Este script corre allí y devuelve
JSON por stdout. Sigue la misma lógica que src/sources/opencode.ts (layout v2).

Uso:
  python3 opencode_wsl.py sessions <db>     lista de sesiones
  python3 opencode_wsl.py turns <db>        stdin: {"<sesion>": afterSeq, ...}
"""
import json
import re
import sqlite3
import sys

NOISE = ("<system-reminder>", "<command-", "<local-command-")


def clean(s):
    # Igual que clean() en src/text.ts.
    s = re.sub(r"[ \t]+\n", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def is_noise(text):
    return text.lstrip().startswith(NOISE)


def extract_v2(role, data):
    if role == "user":
        text = data.get("text")
        return clean(text if isinstance(text, str) else "")
    parts = []
    blocks = data.get("content") if isinstance(data.get("content"), list) else []
    for b in blocks:
        if b.get("type") == "text" and isinstance(b.get("text"), str):
            parts.append(b["text"])
        elif b.get("type") == "tool" and isinstance(b.get("name"), str):
            parts.append(f"[tool: {b['name']}]")
    return clean("\n".join(parts))


def connect(db):
    # mode=ro: nunca escribe en la base de opencode.
    return sqlite3.connect(f"file:{db}?mode=ro", uri=True)


def require_v2(con):
    tables = {r[0] for r in con.execute("select name from sqlite_master where type = 'table'")}
    if "session_v2" not in tables or "session_message" not in tables:
        sys.exit("SCHEMA_MISMATCH: no opencode 2.x session_v2/session_message tables")


def sessions(db):
    con = connect(db)
    require_v2(con)
    rows = con.execute("select id, directory, title, time_created, time_updated from session_v2").fetchall()
    return [
        {"id": r[0], "cwd": r[1], "title": r[2], "started": r[3], "updated": r[4]}
        for r in rows
    ]


def turns(db, after_by_session):
    con = connect(db)
    require_v2(con)
    out = {}
    for sid, after in after_by_session.items():
        rows = con.execute(
            "select seq, type, time_created, data from session_message "
            "where session_id = ? and seq > ? order by seq",
            (sid, after),
        ).fetchall()
        items, last = [], after
        for seq, typ, ts, data in rows:
            last = max(last, seq)
            if typ not in ("user", "assistant"):
                continue
            text = extract_v2(typ, json.loads(data))
            if not text or is_noise(text):
                continue
            items.append({"seq": seq, "role": typ, "ts": ts, "text": text})
        out[sid] = {"turns": items, "lastSeq": last}
    return out


def main(argv):
    if len(argv) < 3:
        sys.exit("uso: opencode_wsl.py sessions|turns <db>")
    mode, db = argv[1], argv[2]
    if mode == "sessions":
        result = sessions(db)
    elif mode == "turns":
        result = turns(db, json.load(sys.stdin))
    else:
        sys.exit(f"modo desconocido: {mode}")
    sys.stdout.write(json.dumps(result))


if __name__ == "__main__":
    main(sys.argv)

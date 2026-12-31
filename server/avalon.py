"""Open only the application role. The operator's local module owns TLS and credentials."""
from __future__ import annotations

from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import sys



def connect():
    source = Path.home() / ".local/share/homeops-db/homeops_db.py"
    spec = spec_from_file_location("homeops_db", source)
    client = module_from_spec(spec)
    spec.loader.exec_module(client)
    db = client.connect("pg")
    try:
        db.autocommit = True
        if not db.pgconn.ssl_in_use or db.info.dbname != "ja_learning" or db.info.user != "ja_app":
            raise RuntimeError("Unexpected HomeOps identity")
        db.execute("SET search_path TO pg_catalog, public")
        db.execute("SET lock_timeout TO '8s'")
        db.execute("SET statement_timeout TO '15s'")
        db.execute("SET idle_in_transaction_session_timeout TO '25s'")
        if db.execute("SELECT current_user, has_schema_privilege('public','CREATE')").fetchone() != ("ja_app", False):
            raise RuntimeError("Unexpected privileges")
        return db
    except Exception:
        db.close()
        raise


def operation(db, item):
    from psycopg.rows import dict_row

    kind = item["op"]
    if kind == "begin":
        if item["readOnly"]:
            db.execute("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
        else:
            db.execute("BEGIN")
            # Serializes short read/modify/write plans across local app processes.
            # Neither synthesis nor outgoing network calls take place in this lock.
            db.execute("SELECT pg_advisory_xact_lock(17892, 1)")
        return None
    if kind == "commit":
        db.execute("COMMIT")
        return None
    if kind == "rollback":
        db.execute("ROLLBACK")
        return None
    if kind not in ("get", "run", "all"):
        raise ValueError("Unknown internal operation")
    with db.cursor(row_factory=dict_row) as cur:
        # The JS service supplies fixed statements. Values always travel separately.
        cur.execute(item["sql"].replace("?", "%s"), item["params"])
        if kind == "run":
            return {"changes": cur.rowcount}
        return cur.fetchone() if kind == "get" else cur.fetchall()


def worker():
    # Private stdio from the local Node server. No sockets, HTTP handlers or SQL
    # supplied by a browser. Never log the messages or database diagnostics.
    with connect() as db:
        for line in sys.stdin.buffer:
            try:
                value = operation(db, json.loads(line))
                reply = json.dumps({"ok": True, "value": value}, separators=(",", ":"))
            except Exception:
                reply = '{"ok":false}'
            print(reply, flush=True)


if __name__ == "__main__":
    try:
        worker()
    except Exception:
        sys.exit(1)

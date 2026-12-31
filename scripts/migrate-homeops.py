"""Apply the repository's PG migrations through the configured local operator CLI."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

CLIENT = Path.home() / ".local/bin/homeops-db"
SQL_DIR = Path(__file__).resolve().parents[1] / "server" / "migrations"


def execute(sql: str, *, migrate: bool) -> dict:
    role = "ja_migrate" if migrate else "ja_app"
    command = [str(CLIENT), "pg", *(["--migrate"] if migrate else []), "--sql"]
    # The local helper owns its credentials. Never relay driver diagnostics, SQL
    # or parameter data to the console.
    result = subprocess.run(command, input=sql.encode(), capture_output=True, timeout=60)
    if result.returncode:
        raise RuntimeError("数据库操作失败，请检查连接、权限和迁移版本。")
    info = json.loads(result.stdout)
    if (info.get("role") != role or info.get("database") != "ja_learning"
            or not info.get("tls", "").startswith("TLS")):
        raise RuntimeError("数据库、账号或 TLS 状态不符。")
    return info


def versions():
    for path in sorted(SQL_DIR.glob("*.sql")):
        if not re.fullmatch(r"[0-9]{3}_[a-z_]+\.sql", path.name):
            raise ValueError("迁移文件名不合规。")
        raw = path.read_text(encoding="utf-8")
        yield path.stem, hashlib.sha256(raw.encode()).hexdigest(), raw


def migration_sql(files):
    # A single server-side transaction, including the ledger and grants.
    blocks = ["""
    DO $hiyori_migration$
    DECLARE prior text;
    BEGIN
      IF current_database() <> 'ja_learning' OR current_user <> 'ja_migrate'
         OR NOT EXISTS (SELECT 1 FROM pg_stat_ssl WHERE pid=pg_backend_pid() AND ssl)
      THEN RAISE EXCEPTION 'Wrong target'; END IF;
      PERFORM set_config('lock_timeout','8s',true);
      PERFORM set_config('search_path','pg_catalog,public',true);
      PERFORM pg_advisory_xact_lock(17892,1);
      IF to_regclass('public.hiyori_migrations') IS NULL THEN
        CREATE TABLE public.hiyori_migrations (
          name text PRIMARY KEY,
          checksum text NOT NULL,
          applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
        );
        REVOKE ALL ON public.hiyori_migrations FROM PUBLIC, ja_app;
        GRANT SELECT ON public.hiyori_migrations TO ja_app;
      END IF;
    """]
    for name, checksum, sql in files:
        blocks.append(f"""
        SELECT m.checksum INTO prior FROM public.hiyori_migrations m WHERE name='{name}';
        IF NOT FOUND THEN
          {sql}
          INSERT INTO public.hiyori_migrations(name,checksum) VALUES('{name}','{checksum}');
        ELSIF prior <> '{checksum}' THEN
          RAISE EXCEPTION 'An applied migration changed';
        END IF;
        """)
    blocks.append("END $hiyori_migration$;")
    return "\n".join(blocks)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="使用迁移账号执行待处理的迁移")
    args = parser.parse_args()
    files = list(versions())
    if not files:
        raise RuntimeError("未找到迁移。")
    if args.apply:
        execute(migration_sql(files), migrate=True)
    status = execute("""
    SELECT has_schema_privilege(current_user,'public','CREATE'),
           has_table_privilege(current_user,'public.hiyori_migrations','INSERT,UPDATE,DELETE')
    """, migrate=False)
    if status["rows"] != [[False, False]]:
        raise RuntimeError("运行账号不应具有建表或修改迁移记录的权限。")
    seen = execute("SELECT name,checksum FROM public.hiyori_migrations ORDER BY name", migrate=False)
    if seen["rows"] != [[name, checksum] for name, checksum, _ in files]:
        raise RuntimeError("迁移记录与本版不匹配。")
    print(json.dumps({"database": status["database"], "runtime": status["role"],
                      "version": status["version"], "tls": status["tls"],
                      "migrations": [name for name, _, _ in files]}))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError, RuntimeError) as exc:
        print(str(exc) if isinstance(exc, RuntimeError) else "无法核对迁移，请检查本机 HomeOps 客户端。", file=sys.stderr)
        sys.exit(1)

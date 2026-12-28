from __future__ import annotations

import json
import sqlite3
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional

from .config import DB_PATH
from .models import Job, JobSlice, JobStatus, Watcher, WatcherStatus


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Storage:
    """SQLite persistence for TWAP/Rebalance jobs, slice logs, and limit watchers."""

    def __init__(self, db_path: Path = DB_PATH) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS jobs (
                    id TEXT PRIMARY KEY,
                    number INTEGER NOT NULL DEFAULT 0,
                    type TEXT NOT NULL,
                    action TEXT NOT NULL,
                    netuids_json TEXT NOT NULL,
                    network TEXT NOT NULL,
                    wallet_key TEXT NOT NULL DEFAULT 'sandbox',
                    status TEXT NOT NULL,
                    amount_tao REAL NOT NULL,
                    total_slices INTEGER NOT NULL,
                    interval_blocks INTEGER NOT NULL,
                    max_slippage_pct REAL NOT NULL,
                    auto_pause INTEGER NOT NULL DEFAULT 1,
                    dry_run INTEGER NOT NULL DEFAULT 1,
                    pause_reason TEXT,
                    plan_json TEXT,
                    in_flight INTEGER NOT NULL DEFAULT 0,
                    validator_hotkey TEXT NOT NULL DEFAULT '',
                    validator_name TEXT NOT NULL DEFAULT '',
                    price_limit REAL,
                    expires_at_block INTEGER,
                    on_expiry TEXT NOT NULL DEFAULT 'stop',
                    waiting_for_price INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS job_slices (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
                    slice_num INTEGER NOT NULL,
                    block INTEGER NOT NULL,
                    amount_tao REAL NOT NULL,
                    fill_price REAL NOT NULL,
                    slippage_pct REAL NOT NULL,
                    tx_hash TEXT,
                    from_netuid INTEGER,
                    to_netuid INTEGER
                );

                CREATE TABLE IF NOT EXISTS watchers (
                    id TEXT PRIMARY KEY,
                    number INTEGER NOT NULL DEFAULT 0,
                    network TEXT NOT NULL,
                    wallet_key TEXT NOT NULL DEFAULT 'sandbox',
                    kind TEXT NOT NULL,
                    netuid INTEGER NOT NULL,
                    target_price REAL NOT NULL,
                    amount_tao REAL NOT NULL,
                    max_slippage_pct REAL NOT NULL,
                    execution_mode TEXT NOT NULL DEFAULT 'twap',
                    status TEXT NOT NULL,
                    dry_run INTEGER NOT NULL DEFAULT 1,
                    validator_hotkey TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS kv_state (
                    key TEXT PRIMARY KEY,
                    value_json TEXT NOT NULL
                );
                """
            )
            job_cols = {r["name"] for r in conn.execute("PRAGMA table_info(jobs)").fetchall()}
            if "wallet_key" not in job_cols:
                conn.execute("ALTER TABLE jobs ADD COLUMN wallet_key TEXT NOT NULL DEFAULT 'sandbox'")

            cols = {r["name"] for r in conn.execute("PRAGMA table_info(watchers)").fetchall()}
            if "execution_mode" not in cols:
                conn.execute("ALTER TABLE watchers ADD COLUMN execution_mode TEXT NOT NULL DEFAULT 'twap'")
            if "wallet_key" not in cols:
                conn.execute("ALTER TABLE watchers ADD COLUMN wallet_key TEXT NOT NULL DEFAULT 'sandbox'")

            if "in_flight" not in job_cols:
                conn.execute("ALTER TABLE jobs ADD COLUMN in_flight INTEGER NOT NULL DEFAULT 0")
            for column, kind in (
                ("price_limit", "REAL"),
                ("expires_at_block", "INTEGER"),
                ("on_expiry", "TEXT NOT NULL DEFAULT 'stop'"),
                ("waiting_for_price", "INTEGER NOT NULL DEFAULT 0"),
            ):
                if column not in job_cols:
                    conn.execute(f"ALTER TABLE jobs ADD COLUMN {column} {kind}")
            for table, columns, column in (
                ("jobs", job_cols, "validator_hotkey"),
                ("jobs", job_cols, "validator_name"),
                ("watchers", cols, "validator_hotkey"),
            ):
                if column not in columns:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} TEXT NOT NULL DEFAULT ''")
            for table, columns in (("jobs", job_cols), ("watchers", cols)):
                if "number" not in columns:
                    conn.execute(f"ALTER TABLE {table} ADD COLUMN number INTEGER NOT NULL DEFAULT 0")
                    self._number_existing(conn, table)

    @staticmethod
    def _number_existing(conn: sqlite3.Connection, table: str) -> None:
        """Count each wallet's older rows from 1, in the order they were made."""
        counts: dict[str, int] = {}
        for row in conn.execute(f"SELECT id, wallet_key FROM {table} ORDER BY created_at, id").fetchall():
            counts[row["wallet_key"]] = counts.get(row["wallet_key"], 0) + 1
            conn.execute(f"UPDATE {table} SET number = ? WHERE id = ?", (counts[row["wallet_key"]], row["id"]))

    @staticmethod
    def _next_number(conn: sqlite3.Connection, table: str, wallet_key: str) -> int:
        """The wallet's next number. Kept as a counter so deleting the newest row cannot reuse its number."""
        conn.execute("BEGIN IMMEDIATE")  # The CLI and daemon share this file.
        key = f"last_number:{table}:{wallet_key}"
        saved = conn.execute("SELECT value_json FROM kv_state WHERE key = ?", (key,)).fetchone()
        highest = conn.execute(f"SELECT MAX(number) AS n FROM {table} WHERE wallet_key = ?", (wallet_key,)).fetchone()["n"]
        number = max(int(json.loads(saved["value_json"])) if saved else 0, highest or 0) + 1
        conn.execute("INSERT OR REPLACE INTO kv_state (key, value_json) VALUES (?, ?)", (key, json.dumps(number)))
        return number

    def clear_all(self, wallet_key: Optional[str] = None) -> None:
        with self._connect() as conn:
            if wallet_key:
                conn.execute("DELETE FROM job_slices WHERE job_id IN (SELECT id FROM jobs WHERE wallet_key = ?)", (wallet_key,))
                conn.execute("DELETE FROM jobs WHERE wallet_key = ?", (wallet_key,))
                conn.execute("DELETE FROM watchers WHERE wallet_key = ?", (wallet_key,))
                for table in ("jobs", "watchers"):  # An emptied wallet counts from 1 again.
                    conn.execute("DELETE FROM kv_state WHERE key = ?", (f"last_number:{table}:{wallet_key}",))
            else:
                conn.execute("DELETE FROM job_slices")
                conn.execute("DELETE FROM jobs")
                conn.execute("DELETE FROM watchers")

    def active_wallet_keys(self) -> list[str]:
        """Every wallet with a job to run or a price to watch."""
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT wallet_key FROM jobs WHERE status = 'running' "
                "UNION SELECT wallet_key FROM watchers WHERE status = 'watching'"
            ).fetchall()
            return [r["wallet_key"] for r in rows]

    def owns(self, table: Literal["jobs", "watchers"], row_id: str, wallet_key: str) -> bool:
        with self._connect() as conn:
            row = conn.execute(f"SELECT 1 FROM {table} WHERE id = ? AND wallet_key = ?", (row_id, wallet_key)).fetchone()
            return row is not None

    def get_state(self, key: str) -> Optional[dict]:
        with self._connect() as conn:
            row = conn.execute("SELECT value_json FROM kv_state WHERE key = ?", (key,)).fetchone()
            return json.loads(row["value_json"]) if row else None

    def set_state(self, key: str, value: dict) -> None:
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO kv_state (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
                (key, json.dumps(value)),
            )

    def reserve_allowance(self, key: str, amount: float, limit: float, window: float) -> tuple[Optional[str], float]:
        """
        Count an amount against a limit that covers the last `window` seconds. Returns an ID for release_allowance
        and what is then left, or None and what is left now if it does not fit.
        """
        now = time.time()
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")  # Two assistants must not both be given the last of it.
            row = conn.execute("SELECT value_json FROM kv_state WHERE key = ?", (key,)).fetchone()
            used = {k: v for k, v in (json.loads(row["value_json"]) if row else {}).items() if v[0] > now - window}
            left = limit - sum(v[1] for v in used.values())
            if amount > left + 1e-9:
                return None, round(max(0.0, left), 4)
            entry = uuid.uuid4().hex
            used[entry] = [now, amount]
            conn.execute(
                "INSERT INTO kv_state (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
                (key, json.dumps(used)),
            )
        return entry, round(max(0.0, left - amount), 4)

    def release_allowance(self, key: str, entry: str) -> None:
        """Give back an amount that was not traded after all."""
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT value_json FROM kv_state WHERE key = ?", (key,)).fetchone()
            used = json.loads(row["value_json"]) if row else {}
            used.pop(entry, None)
            conn.execute("UPDATE kv_state SET value_json = ? WHERE key = ?", (json.dumps(used), key))

    def _next_id(self, table: str, prefix: str, first: int) -> str:
        """Hand out IDs from a counter that never goes back, so deleting rows cannot cause a clash."""
        key = f"next_id:{table}"
        with self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")  # The CLI and daemon share this file.
            row = conn.execute("SELECT value_json FROM kv_state WHERE key = ?", (key,)).fetchone()
            highest = conn.execute(f"SELECT MAX(CAST(SUBSTR(id, 3) AS INTEGER)) AS n FROM {table}").fetchone()["n"]
            number = max(first, int(json.loads(row["value_json"])) if row else 0, (highest or 0) + 1)
            conn.execute(
                "INSERT INTO kv_state (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
                (key, json.dumps(number + 1)),
            )
        return f"{prefix}-{number}"

    # ---------- Jobs ----------

    def next_job_id(self) -> str:
        return self._next_id("jobs", "J", 2050)

    def create_job(self, job: Job, plan_meta: Optional[dict] = None, wallet_key: str = "sandbox") -> Job:
        with self._connect() as conn:
            job.number = self._next_number(conn, "jobs", wallet_key)
            conn.execute(
                """
                INSERT INTO jobs (
                    id, number, type, action, netuids_json, network, wallet_key, status,
                    amount_tao, total_slices, interval_blocks, max_slippage_pct,
                    auto_pause, dry_run, pause_reason, plan_json, validator_hotkey, validator_name,
                    price_limit, expires_at_block, on_expiry, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    job.id,
                    job.number,
                    job.type,
                    job.action,
                    json.dumps(job.netuids),
                    job.network,
                    wallet_key,
                    job.status,
                    job.amountTao,
                    job.totalSlices,
                    job.intervalBlocks,
                    job.maxSlippagePct,
                    1 if job.autoPause else 0,
                    1 if job.dryRun else 0,
                    job.pauseReason,
                    json.dumps(plan_meta) if plan_meta else None,
                    job.validatorHotkey,
                    job.validatorName,
                    job.priceLimit,
                    job.expiresAtBlock,
                    job.onExpiry,
                    job.createdAt,
                ),
            )
            for s in job.log:
                self._insert_slice(conn, job.id, s)
        return job

    @staticmethod
    def _insert_slice(conn: sqlite3.Connection, job_id: str, s: JobSlice) -> None:
        conn.execute(
            """
            INSERT INTO job_slices (
                job_id, slice_num, block, amount_tao, fill_price, slippage_pct, tx_hash, from_netuid, to_netuid
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                job_id,
                s.slice,
                s.block,
                s.amountTao,
                s.fillPrice,
                s.slippagePct,
                s.hash,
                s.fromNetuid,
                s.toNetuid,
            ),
        )

    def append_slice(self, job_id: str, s: JobSlice) -> None:
        with self._connect() as conn:
            self._insert_slice(conn, job_id, s)
            conn.execute("UPDATE jobs SET in_flight = 0, waiting_for_price = 0 WHERE id = ?", (job_id,))

    def set_in_flight(self, job_id: str, slice_number: int) -> None:
        """Note which slice is being sent, or 0 for none, so a crash mid-send is noticed on restart."""
        with self._connect() as conn:
            conn.execute("UPDATE jobs SET in_flight = ? WHERE id = ?", (slice_number, job_id))

    def set_waiting(self, job_id: str) -> None:
        """Note that the next slice is held back by the price limit. Cleared when one is sent or the status changes."""
        with self._connect() as conn:
            conn.execute("UPDATE jobs SET waiting_for_price = 1 WHERE id = ? AND status = 'running'", (job_id,))

    def prune_finished_jobs(self, wallet_key: str, keep: int) -> None:
        with self._connect() as conn:
            old = conn.execute(
                "SELECT id FROM jobs WHERE wallet_key = ? AND status NOT IN ('running', 'paused') "
                "ORDER BY number DESC LIMIT -1 OFFSET ?",
                (wallet_key, keep),
            ).fetchall()
            for row in old:
                conn.execute("DELETE FROM job_slices WHERE job_id = ?", (row["id"],))
                conn.execute("DELETE FROM jobs WHERE id = ?", (row["id"],))

    def update_job_status(self, job_id: str, status: JobStatus, pause_reason: Optional[str] = None) -> Optional[Job]:
        with self._connect() as conn:
            conn.execute(
                "UPDATE jobs SET status = ?, pause_reason = ?, waiting_for_price = 0 WHERE id = ?",
                (status, pause_reason, job_id),
            )
        return self.get_job(job_id)

    def get_job_plan_meta(self, job_id: str) -> Optional[dict]:
        with self._connect() as conn:
            row = conn.execute("SELECT plan_json FROM jobs WHERE id = ?", (job_id,)).fetchone()
            if row and row["plan_json"]:
                return json.loads(row["plan_json"])
        return None

    def get_job(self, job_id: str) -> Optional[Job]:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
            if not row:
                return None
            return self._row_to_job(conn, row)

    def list_jobs(
        self,
        status: Optional[str] = None,
        network: Optional[str] = None,
        wallet_key: Optional[str] = None,
    ) -> list[Job]:
        clauses: list[str] = []
        params: list[object] = []
        if status and status != "all":
            clauses.append("status = ?")
            params.append(status)
        if network:
            clauses.append("network = ?")
            params.append(network)
        if wallet_key:
            clauses.append("wallet_key = ?")
            params.append(wallet_key)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as conn:
            rows = conn.execute(f"SELECT * FROM jobs {where} ORDER BY created_at DESC", params).fetchall()
            return [self._row_to_job(conn, r) for r in rows]

    @staticmethod
    def _row_to_job(conn: sqlite3.Connection, row: sqlite3.Row) -> Job:
        slice_rows = conn.execute(
            "SELECT * FROM job_slices WHERE job_id = ? ORDER BY slice_num ASC", (row["id"],)
        ).fetchall()
        # Sandbox slices saved by older versions carry a made-up hash, so only a real wallet's is shown.
        real = row["wallet_key"].startswith("local:")
        slices = [
            JobSlice(
                slice=sr["slice_num"],
                block=sr["block"],
                amountTao=sr["amount_tao"],
                fillPrice=sr["fill_price"],
                slippagePct=sr["slippage_pct"],
                hash=sr["tx_hash"] if real else None,
                fromNetuid=sr["from_netuid"],
                toNetuid=sr["to_netuid"],
            )
            for sr in slice_rows
        ]
        return Job(
            id=row["id"],
            number=row["number"],
            walletKey=row["wallet_key"],
            inFlight=row["in_flight"],
            type=row["type"],
            action=row["action"],
            netuids=json.loads(row["netuids_json"]),
            network=row["network"],
            status=row["status"],
            amountTao=row["amount_tao"],
            totalSlices=row["total_slices"],
            intervalBlocks=row["interval_blocks"],
            maxSlippagePct=row["max_slippage_pct"],
            autoPause=bool(row["auto_pause"]),
            dryRun=bool(row["dry_run"]),
            pauseReason=row["pause_reason"],
            createdAt=row["created_at"],
            validatorHotkey=row["validator_hotkey"],
            validatorName=row["validator_name"],
            priceLimit=row["price_limit"],
            expiresAtBlock=row["expires_at_block"],
            onExpiry=row["on_expiry"],
            waitingForPrice=bool(row["waiting_for_price"]),
            log=slices,
        )

    # ---------- Watchers ----------

    def next_watcher_id(self) -> str:
        return self._next_id("watchers", "W", 120)

    def create_watcher(self, watcher: Watcher, wallet_key: str = "sandbox") -> Watcher:
        with self._connect() as conn:
            watcher.number = self._next_number(conn, "watchers", wallet_key)
            conn.execute(
                """
                INSERT INTO watchers (
                    id, number, network, wallet_key, kind, netuid, target_price, amount_tao,
                    max_slippage_pct, execution_mode, status, dry_run, validator_hotkey, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    watcher.id,
                    watcher.number,
                    watcher.network,
                    wallet_key,
                    watcher.kind,
                    watcher.netuid,
                    watcher.targetPrice,
                    watcher.amountTao,
                    watcher.maxSlippagePct,
                    watcher.executionMode,
                    watcher.status,
                    1 if watcher.dryRun else 0,
                    watcher.hotkeySs58 or "",
                    watcher.createdAt,
                ),
            )
        return watcher

    def list_watchers(
        self,
        network: Optional[str] = None,
        wallet_key: Optional[str] = None,
    ) -> list[Watcher]:
        clauses: list[str] = []
        params: list[object] = []
        if network:
            clauses.append("network = ?")
            params.append(network)
        if wallet_key:
            clauses.append("wallet_key = ?")
            params.append(wallet_key)
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._connect() as conn:
            rows = conn.execute(f"SELECT * FROM watchers {where} ORDER BY created_at DESC", params).fetchall()
            return [self._row_to_watcher(r) for r in rows]

    def update_watcher_status(self, watcher_id: str, status: WatcherStatus) -> Optional[Watcher]:
        with self._connect() as conn:
            conn.execute("UPDATE watchers SET status = ? WHERE id = ?", (status, watcher_id))
            row = conn.execute("SELECT * FROM watchers WHERE id = ?", (watcher_id,)).fetchone()
            return self._row_to_watcher(row) if row else None

    def delete_watcher(self, watcher_id: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM watchers WHERE id = ?", (watcher_id,))
            return cur.rowcount > 0

    @staticmethod
    def _row_to_watcher(row: sqlite3.Row) -> Watcher:
        return Watcher(
            id=row["id"],
            number=row["number"],
            network=row["network"],
            kind=row["kind"],
            netuid=row["netuid"],
            targetPrice=row["target_price"],
            amountTao=row["amount_tao"],
            maxSlippagePct=row["max_slippage_pct"],
            executionMode=row["execution_mode"] if "execution_mode" in row.keys() else "twap",
            status=row["status"],
            dryRun=bool(row["dry_run"]),
            createdAt=row["created_at"],
            hotkeySs58=row["validator_hotkey"] or None,
        )

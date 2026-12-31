"""Encode the same verified PCM while the single HomeOps worker moves on.

Only the most recent tape and one local encoding can be in flight. The
encoder has no database connection. An interrupted run is recoverable by
master.py from the committed sentence cache, including a partial dialogue.
"""

import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parent))
import master
import worker


class Producer:
    def __init__(self, pool, tmp):
        self.pool = pool
        self.tmp = tmp
        self.pending = None
        self.tape = None
        self.encoded = 0
        self.deferred = 0

    def finish(self):
        if self.pending:
            try:
                self.pending.result()
                self.encoded += 1
            except (OSError, RuntimeError, ValueError) as exc:
                self.deferred += 1
                worker.report(deferred=True, id=self.pending_id, issue=type(exc).__name__)
            self.pending = None

    def process(self, tape, rec, raw):
        info, audio = master.render(tape, rec, None, self.tmp, raw)
        previous = master.cached_pair(rec[0])
        if previous:
            master.check((info, audio) == previous, "reproducibility")
        else:
            master.remember(rec[0], info, audio)

    def __call__(self, tape, part, models, captured):
        if self.tape is not tape:
            self.tape = tape
            self.raw = {}
            self.ready = {}
        self.raw.update(captured)
        keys, _ = worker.aivis.recipe(part, models[part["voice"]])
        self.ready[worker.unit(part)] = list(enumerate(keys))
        if part is not tape["parts"][-1]:
            return
        self.finish()
        if len(self.ready) != len(tape["parts"]):
            # A previous session already committed part of this exchange.
            self.deferred += 1
            return
        rec = master.recipe(tape, models, self.ready, {k: v[1] for k, v in self.raw.items()})
        self.pending_id = master.signature(tape["key"].encode())
        self.pending = self.pool.submit(self.process, tape, rec, self.raw)


def main():
    os.umask(0o077)
    worker.WORK.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=worker.WORK) as scratch, ThreadPoolExecutor(1) as pool:
        producer = Producer(pool, Path(scratch))
        status = worker.main(producer)
        producer.finish()
        worker.report(encoded=producer.encoded, deferred=producer.deferred, workerStatus=status)
        return status or int(producer.deferred > 0)


if __name__ == "__main__":
    sys.exit(main())

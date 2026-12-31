// A read-only check. No migration account, course text, sound output or external calls.
import { openDatabase } from '../server/runtime.mjs'
import { discoverSpeech } from '../server/speech.mjs'
import { speechLibrary } from '../server/speech-library.mjs'
import { queryPlan } from '../server/sql.mjs'

const db = await openDatabase('homeops')
try {
  const health = await queryPlan(
    db,
    function* () {
      return yield db
        .prepare(
          `SELECT current_user AS role, current_database() AS db,
       (SELECT version FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS tls,
       (SELECT count(*) FROM speech_cache) AS cached,
       (SELECT count(*) FROM speech_clips) AS segments`,
        )
        .get()
    },
    { readOnly: true },
  )
  const library = speechLibrary()
  const models = await discoverSpeech()
  console.log(
    JSON.stringify({
      database: health,
      voices: models,
      courseClips: library.size,
      stations: new Set([...library.values()].map((v) => v.day)).size,
    }),
  )
} finally {
  await db.close()
}

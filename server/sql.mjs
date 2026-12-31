// A plan yields prepared operations, with the next step depending on the
// previous result. SQLite resolves them synchronously. PostgreSQL executes
// them on a single private connection, with the same commit boundary.
export function queryPlan(db, steps, { readOnly = false } = {}) {
  if (db.dialect === 'postgres') return db.transaction(steps, readOnly)
  db.exec(readOnly ? 'BEGIN' : 'BEGIN IMMEDIATE')
  try {
    const plan = steps()
    let step = plan.next()
    while (!step.done) step = plan.next(step.value)
    db.exec('COMMIT')
    return step.value
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

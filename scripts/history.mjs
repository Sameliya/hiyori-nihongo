// Retain the original UI snapshots as an opt-in historical suite for the
// matching legacy release. They use selectors from that generation of the UI.
import { spawnSync } from 'node:child_process'
const result = spawnSync(
  process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', '--project=role-*', ...process.argv.slice(2)],
  { env: { ...process.env, HIYORI_LEGACY: '1' }, windowsHide: true, stdio: 'inherit' },
)
process.exitCode = result.status ?? 1

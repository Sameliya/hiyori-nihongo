// Retired command name. There is intentionally no wall-clock listening loop.
process.argv.splice(2)
await import('./timing.mjs')

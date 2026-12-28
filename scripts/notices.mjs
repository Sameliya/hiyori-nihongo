import { readFileSync, writeFileSync } from 'node:fs'
const header = '第三方运行库许可'
const body = readFileSync('public/credits.txt', 'utf8').split(header)[0].trimEnd()
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const entries = Object.entries(packages)
  .filter(([name, meta]) => name && !meta.dev)
  .map(([name, meta]) => {
    const license = readFileSync(name + '/LICENSE', 'utf8')
      .replaceAll('\r', '')
      .trim()
    return name.replace('node_modules/', '') + ' ' + meta.version + ' · ' + meta.license + '\n' + license
  })
writeFileSync('public/credits.txt', body + '\n\n' + header + '\n\n' + entries.join('\n\n') + '\n')

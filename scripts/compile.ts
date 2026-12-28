import { mkdirSync, writeFileSync } from 'node:fs'
import { readSources } from './parse'
const { courses, papers } = readSources()
mkdirSync('.scratch', { recursive: true })
writeFileSync('.scratch/source.json', JSON.stringify({ courses, papers }))
console.log('Parsed', courses.length, 'courses,', Object.values(papers).flat().length, 'exam items')

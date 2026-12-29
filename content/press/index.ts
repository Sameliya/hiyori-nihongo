import type { Issue } from './types'
import { notes as harbor } from './harbor'
import { notes as street } from './street'
import { notes as festival } from './festival'
import { notes as canal } from './canal'
import { notes as winter } from './winter'
import { notes as theatre } from './theatre'
import { notes as city } from './city'
import { notes as arrival } from './arrival'

export const papers: Issue[] = [harbor, street, festival, canal, winter, theatre, city, arrival].flatMap(
  (block, i) => {
    if (block.length !== 15) throw Error('每个课段须有 15 条校样')
    return Array.from({ length: 5 }, (_, j) => ({
      day: 61 + i * 5 + j,
      notes: block.slice(j * 3, j * 3 + 3),
    }))
  },
)

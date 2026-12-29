import { followups as ax } from './A-language'
import { followups as bx } from './B-language'
import { followups as cx } from './C-language'
import { pointers as ay } from './A-clues'
import { pointers as by } from './B-clues'
import { pointers as cy } from './C-clues'
export const coaching = {
  N1: [...ax, ...ay],
  N1B: [...bx, ...by],
  N1C: [...cx, ...cy],
}

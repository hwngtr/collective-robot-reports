import { figures01 } from './01'
import { figures02 } from './02'
import { figures03 } from './03'
import { figures04 } from './04'
import { formulaFigures } from './formulas'
import type { FigureSpec } from './types'

const allFigures: ReadonlyArray<FigureSpec> = [
  ...figures01,
  ...figures02,
  ...figures03,
  ...figures04,
  ...formulaFigures,
]

/* Every figure the articles can embed, keyed by the id used in
   Block.Figure({ figureId }). A missing id renders an empty plate, so a
   content port can land before its figure does. */
export const figures: Readonly<Record<string, FigureSpec>> = Object.fromEntries(
  allFigures.map((figure) => [figure.id, figure]),
)

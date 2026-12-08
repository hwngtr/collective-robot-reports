import { Array, Option, pipe } from 'effect'

import { kinematicsArticle } from './01-kinematics'
import { localisationArticle } from './02-localisation'
import { swarmDynamicsArticle } from './03-swarm-dynamics'
import { adaptiveAggregationArticle } from './04-adaptive-aggregation'
import type { Article } from './types'

export { Article, Block, Section } from './types'
export type { Block as BlockType, Section as SectionType } from './types'

export const allArticles: ReadonlyArray<Article> = [
  kinematicsArticle,
  localisationArticle,
  swarmDynamicsArticle,
  adaptiveAggregationArticle,
]

export const findArticle = (slug: string): Option.Option<Article> =>
  pipe(
    allArticles,
    Array.findFirst((article) => article.slug === slug),
  )

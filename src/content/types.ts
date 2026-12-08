import { Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'

export const Block = defineTaggedUnion({
  Paragraph: { text: Schema.String },
  Heading: { level: Schema.Int, text: Schema.String },
  Math: { tex: Schema.String, display: Schema.Boolean },
  List: { ordered: Schema.Boolean, items: Schema.Array(Schema.String) },
  Callout: {
    tone: Schema.Literals(['Note', 'Caution']),
    title: Schema.String,
    text: Schema.String,
  },
  Figure: {
    figureId: Schema.String,
    caption: Schema.String,
    description: Schema.String,
  },
  /* A formula and the curve it describes, side by side: the equation is the
     caption, the plot is the proof. `figureId` names a compact figure with no
     controls, registered like any other. */
  FormulaPlot: {
    tex: Schema.String,
    figureId: Schema.String,
    caption: Schema.String,
  },
})

export type Block = typeof Block.Type

export const Section = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  blocks: Schema.Array(Block),
})

export type Section = typeof Section.Type

export const Article = Schema.Struct({
  slug: Schema.String,
  title: Schema.String,
  subtitle: Schema.String,
  abstract: Schema.String,
  readMinutes: Schema.Int,
  sections: Schema.Array(Section),
})

export type Article = typeof Article.Type

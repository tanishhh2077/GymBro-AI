// The coach's chat answers are plain text, but a model may still write a little
// Markdown: **bold**, "- " or "* " bullets, "#" headings. This turns that subset
// into lines and bold spans that components render as React text nodes. It never
// builds HTML, so nothing the model writes can reach the page as markup.

export type TextSpan = { text: string; bold: boolean }
export type TextLine = { bullet: boolean; spans: TextSpan[] }

const BULLET = /^\s*[-*•]\s+/
const HEADING = /^\s*#{1,6}\s+/

export function spansOf(line: string): TextSpan[] {
  const spans: TextSpan[] = []
  const parts = line.split(/\*\*(.+?)\*\*/)
  parts.forEach((text, i) => {
    if (text) spans.push({ text, bold: i % 2 === 1 })
  })
  return spans
}

export function parseCoachText(text: string): TextLine[] {
  return text.split('\n').map((raw) => {
    if (HEADING.test(raw)) return { bullet: false, spans: [{ text: raw.replace(HEADING, ''), bold: true }] }
    const bullet = BULLET.test(raw)
    return { bullet, spans: spansOf(bullet ? raw.replace(BULLET, '') : raw) }
  })
}

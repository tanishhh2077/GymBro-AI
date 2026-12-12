import { parseCoachText } from '../lib/coachText'

// A coach answer: paragraphs, bullets and bold, from the model's light Markdown.
// Empty lines keep their space, as with white-space: pre-wrap.
export function CoachText({ text, className = '' }: { text: string; className?: string }) {
  const lines = parseCoachText(text)
  return (
    <div className={`flex flex-col [overflow-wrap:anywhere] ${className}`}>
      {lines.map((line, i) =>
        line.spans.length === 0 ? (
          <div key={i} className="h-[0.7em]" aria-hidden />
        ) : (
          <p key={i} className={`whitespace-pre-wrap ${line.bullet ? 'relative pl-4' : ''}`}>
            {line.bullet && <span className="absolute left-1" aria-hidden>•</span>}
            {line.spans.map((span, j) => (span.bold ? <strong key={j}>{span.text}</strong> : span.text))}
          </p>
        ),
      )}
    </div>
  )
}

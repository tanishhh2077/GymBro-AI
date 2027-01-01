import type { ReactNode } from 'react';

/** How a number is worked out, for the person who asks. What someone needs in order to read the number stays outside. */
export function ReadMore({ title, children }: { title: string; children: ReactNode }) {
  return <details className="page-more"><summary>{title}</summary>{children}</details>;
}

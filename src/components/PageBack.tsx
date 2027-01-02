import { ChevronLeftIcon } from '@radix-ui/react-icons';

/** The way back at the top of a page. Android's back gesture presses it too (mobile/nativeBackButton.ts). */
export function PageBack({ onClick, children = 'Back to Home' }: { onClick: () => void; children?: string }) {
  return <button type="button" className="page-back" data-app-back onClick={onClick}><ChevronLeftIcon aria-hidden="true" />{children}</button>;
}

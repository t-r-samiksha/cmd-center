const POPOVER_WIDTH = 280;
const POPOVER_HEIGHT_ESTIMATE = 210;
const MARGIN = 10;

export function getCalendarPopoverPosition(anchor: DOMRect) {
  let left = anchor.left;
  let top = anchor.bottom + 6;

  if (top + POPOVER_HEIGHT_ESTIMATE > window.innerHeight - MARGIN) {
    top = anchor.top - POPOVER_HEIGHT_ESTIMATE - 6;
  }

  left = Math.max(MARGIN, Math.min(left, window.innerWidth - POPOVER_WIDTH - MARGIN));
  top = Math.max(MARGIN, Math.min(top, window.innerHeight - POPOVER_HEIGHT_ESTIMATE - MARGIN));

  return { left, top, width: POPOVER_WIDTH };
}

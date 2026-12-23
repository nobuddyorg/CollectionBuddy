import { useEffect, type RefObject } from 'react';

/** Gives focus back after a control that held it unmounted: to the open tool's panel, else Edit, else the viewer itself. */
export function useViewerFocus({
  stage,
  viewerRef,
  editToggleRef,
}: {
  /** What the viewer shows; a change may have unmounted the focused control. */
  stage: string;
  viewerRef: RefObject<HTMLElement | null>;
  editToggleRef: RefObject<HTMLButtonElement | null>;
}) {
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    // Lost focus is on the body, or on the viewer once a tap landed there; on a control it was put on purpose.
    const holder = document.activeElement;
    if (holder !== document.body && holder !== viewer) return;
    viewer.focus();
    const toolPanel = viewer.querySelector<HTMLElement>('[data-tool-panel]');
    // A disabled Edit takes no focus, which leaves it on the viewer.
    (toolPanel ?? editToggleRef.current)?.focus();
  }, [stage, viewerRef, editToggleRef]);
}

"use client";

import { useEffect } from "react";

const DEFAULT_MESSAGE =
  "Ada perubahan yang belum disimpan. Yakin ingin meninggalkan form ini?";

/**
 * Protects long data-entry forms against accidental tab close, refresh, or
 * internal link navigation when the user has unsaved edits.
 */
export function useUnsavedChangesWarning(
  dirty: boolean,
  message = DEFAULT_MESSAGE,
) {
  useEffect(() => {
    if (!dirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    const handleLinkClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest("a");
      if (!link || link.target === "_blank" || !link.href) return;

      let destination: URL;
      try {
        destination = new URL(link.href, window.location.href);
      } catch {
        return;
      }
      if (destination.origin !== window.location.origin) return;
      if (
        destination.pathname === window.location.pathname &&
        destination.search === window.location.search
      ) {
        return;
      }

      if (window.confirm(message)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleLinkClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleLinkClick, true);
    };
  }, [dirty, message]);
}

export function confirmDiscardUnsavedChanges(
  dirty: boolean,
  message = DEFAULT_MESSAGE,
): boolean {
  if (!dirty) return true;
  return window.confirm(message);
}

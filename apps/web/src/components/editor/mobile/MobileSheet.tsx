import { useRef, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@openreel/ui";

// The bottom-sheet frame of OpenReel upstream's phone sheets (MobileCaptionSheet /
// MobileExportSheet, 38c7e26c), shared: grabber, title, « OK », scrollable body.
export function MobileSheet({ open, onOpenChange, title, children }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={contentRef} hideCloseButton aria-describedby={undefined} className="mobile-editor-sheet"
        // No keyboard popping up on open: focus the sheet, not its first field.
        onOpenAutoFocus={(event) => { event.preventDefault(); contentRef.current?.focus({ preventScroll: true }); }}>
        <div className="mobile-sheet-grabber" aria-hidden><span /></div>
        <div className="mobile-sheet-heading">
          <DialogTitle>{title}</DialogTitle>
          <button type="button" onClick={() => onOpenChange(false)} aria-label={`Fermer ${title.toLowerCase()}`}>OK</button>
        </div>
        <div className="mobile-sheet-scroll">{children}</div>
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useState } from "react";
import { ToolcraftText as Text } from "@openreel/ui";

export function supportsBrowserEditing(): boolean {
  try {
    return typeof Blob !== "undefined" && typeof File !== "undefined" &&
      typeof URL.createObjectURL === "function" &&
      Boolean(document.createElement("canvas").getContext("2d"));
  } catch {
    return false;
  }
}

/** Phone or tablet browser (iPadOS may send a desktop Mac UA, so touch points count too). */
export function isMobileBrowser(
  device: Pick<Navigator, "userAgent" | "maxTouchPoints"> & { userAgentData?: { mobile?: boolean } } = navigator,
): boolean {
  return device.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini|Silk\//i.test(device.userAgent) ||
    (/Macintosh/i.test(device.userAgent) && device.maxTouchPoints > 1);
}

/** Gate browsers missing the APIs the editor needs. Phones and tablets are allowed (phone layout). */
export function MobileBlocker() {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    setBlocked(!supportsBrowserEditing());
  }, []);
  if (!blocked) return null;
  return (
    <div role="alert" className="fixed inset-0 z-[9999] bg-background flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <Text type="body" weight="bold" display="block">
          Votre navigateur doit être mis à jour
        </Text>
        <Text type="supporting" display="block">
          Le studio a besoin d'un navigateur récent. Ouvrez cette page avec Chrome, Edge ou Safari à jour.
        </Text>
      </div>
    </div>
  );
}

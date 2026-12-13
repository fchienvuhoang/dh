import { useEffect, useEffectEvent } from "react";

type Layer = { zIndex: number; close: () => void };
const layers: Layer[] = [];

function handleEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.isComposing) return;
  const top = layers.reduce((a, b) => b.zIndex >= a.zIndex ? b : a);
  event.preventDefault();
  top.close();
}

export function useModalEscape(onClose: () => void, zIndex: number, open = true) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (!open) return;
    const layer = { zIndex, close: () => close() };
    layers.push(layer);
    if (layers.length === 1) document.addEventListener("keydown", handleEscape);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (!layers.length) document.removeEventListener("keydown", handleEscape);
    };
  }, [open, zIndex]);
}

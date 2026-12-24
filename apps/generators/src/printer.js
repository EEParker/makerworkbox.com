// Warn when a bin's footprint is larger than the shared printer's bed.
export function bedWarning(element) {
  let size;
  function show() {
    const p = window.currentPrinter?.();
    const fits = !p || !size || !size.every(Number.isFinite) ||
      (size[0] <= p.width && size[1] <= p.depth) || (size[1] <= p.width && size[0] <= p.depth);
    element.hidden = fits;
    element.textContent = fits ? '' :
      `Too large for ${p.name}: ${size.map((n) => +n.toFixed(1)).join(' × ')} mm on a ${p.width} × ${p.depth} mm bed.`;
  }
  window.addEventListener('printerchange', show);
  return (width, depth) => {
    size = [width, depth];
    show();
  };
}

// The dashboard provides makeLabels. The button stays hidden when a tool is opened directly.
export function labelButton(button, request) {
  const send = window.frameElement && parent.makeLabels;
  button.onclick = () => send(request());
  return (visible) => { button.hidden = !visible || !send; };
}

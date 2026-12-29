export function readContrast(element: Element) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  function luminance(color: string) {
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
    const linear = [red, green, blue].map(channel => channel / 255).map(channel => (
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    ));
    return { value: linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722, alpha };
  }
  const foreground = luminance(getComputedStyle(element).color);
  for (let surface: Element | null = element; surface; surface = surface.parentElement) {
    const background = luminance(getComputedStyle(surface).backgroundColor);
    if (background.alpha !== 255) continue;
    const lighter = Math.max(foreground.value, background.value);
    const darker = Math.min(foreground.value, background.value);
    return (lighter + 0.05) / (darker + 0.05);
  }
  throw new Error("Expected an opaque surface behind the text");
}

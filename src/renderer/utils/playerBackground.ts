import type { ArtworkPalette } from './color';
/** Full-surface gradients, without blurred raster edges or independent tiles. */
export function playerBackground(palette: ArtworkPalette): string {
  return `radial-gradient(ellipse at 20% 25%, color-mix(in srgb, ${palette.primary} 18%, transparent), transparent 75%), radial-gradient(ellipse at 85% 65%, color-mix(in srgb, ${palette.secondary} 14%, transparent), transparent 80%), #0b0c11`;
}

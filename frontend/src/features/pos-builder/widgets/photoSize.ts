import type { PhotoSize } from './ProductGrid';

const SCALE: Readonly<Record<PhotoSize, number>> = { small: 0.7, medium: 1, large: 1.45 };

/** A photo's size in px, from the one its style was drawn for. */
export const photoPx = (medium: number, size: PhotoSize = 'medium') => Math.round(medium * SCALE[size]);

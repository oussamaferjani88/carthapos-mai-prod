import { createContext, useContext } from 'react';

import type { ProductImage } from './salesData';

/**
 * Photos for the editor's sample products, by name, so that a model made of photos is seen
 * as it will be with the shop's own. The editor provides them; the till has none of this
 * and shows only the photos of its Produits page.
 */
export const SampleImagesContext = createContext<Readonly<Record<string, string>> | null>(null);

export function useSampleImages(): (name: string) => ProductImage | null {
  const photos = useContext(SampleImagesContext);
  return (name) => {
    const src = photos?.[name];
    return src ? { src, fit: 'cover' } : null;
  };
}

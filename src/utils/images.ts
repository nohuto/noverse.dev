import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';

const sources = import.meta.glob<{ default: ImageMetadata }>(
  '../image-sources/**/*.{png,webp}',
  { eager: true },
);

function sourceImage(path: string): ImageMetadata {
  const source = sources[`../image-sources${path}`];
  if (!source)
    throw new Error(`Missing image source: src/image-sources${path}`);
  return source.default;
}

export async function imageWidths(
  path: string,
  widths: number[],
  format: 'webp' | 'avif' = 'webp',
) {
  const source = sourceImage(path);
  const { srcSet } = await getImage({
    src: source,
    widths,
    format,
    quality: format === 'avif' ? 60 : 80,
  });
  return {
    source,
    src: srcSet.values.at(-1)!.url,
    srcset: srcSet.attribute,
  };
}

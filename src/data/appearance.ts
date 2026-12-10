const TYPEFACE_KEY = 'typeface';
const CODE_FONT_KEY = 'code-font';
export const TEXT_SIZE_KEY = 'text-size';
export const typefaces = [
  ['redhat', 'Red Hat Text'],
  ['juliamono', 'JuliaMono'],
] as const;
export const codeFonts = [
  ['jetbrains', 'JetBrains Mono'],
  ['juliamono', 'JuliaMono'],
] as const;
export const textSizes = [90, 100, 110, 125, 150] as const;
export const appearanceSettings = [
  { key: TYPEFACE_KEY, data: 'typeface', values: typefaces.map(([v]) => v) },
  { key: CODE_FONT_KEY, data: 'codeFont', values: codeFonts.map(([v]) => v) },
  { key: TEXT_SIZE_KEY, data: 'textSize', values: textSizes.map(String) },
] as const;

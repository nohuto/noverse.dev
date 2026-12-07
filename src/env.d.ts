/// <reference types="@astrojs/starlight" />

declare module 'virtual:starlight/pagefind-config' {
  export const pagefindUserConfig: Record<string, unknown>;
}

declare module '@pagefind/default-ui' {
  export class PagefindUI {
    constructor(options: Record<string, unknown>);
  }
}

declare namespace astroHTML.JSX {
  interface VideoHTMLAttributes {
    loading?: 'eager' | 'lazy' | undefined | null;
  }
}

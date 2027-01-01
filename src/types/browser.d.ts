declare global {
  interface Window {
    Diff: {
      createTwoFilesPatch(...args: unknown[]): string;
      diffLines(
        left: string,
        right: string,
        options: { maxEditLength: number },
      ): { count: number; added?: boolean; removed?: boolean }[] | undefined;
    };
    Diff2HtmlUI: new (
      target: HTMLElement,
      patch: string,
      options: Record<string, unknown>,
      highlight: unknown,
    ) => { draw(): void };
    hljs: unknown;
  }
}

export {};

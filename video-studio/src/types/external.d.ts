declare module '*/js/vendor/qr-encode.js' {
  export function createQrMatrix(text: string): boolean[][];
  export function renderQrSvg(text: string, pxSize?: number, margin?: number): string;
}

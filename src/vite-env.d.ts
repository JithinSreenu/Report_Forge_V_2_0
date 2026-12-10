/// <reference types="vite/client" />

declare module '*.gz?url' {
  const src: string;
  export default src;
}

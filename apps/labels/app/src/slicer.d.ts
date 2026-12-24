export function openSlicer(choices: { title: string; name: string; get: (signal: AbortSignal) => Promise<Blob> }[]): void

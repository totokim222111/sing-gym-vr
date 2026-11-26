/** Separated stems handed to the generator. Mono, all four the same length and sample rate. */
export type StemName = 'drums' | 'bass' | 'other' | 'vocals';
export const STEM_ORDER: readonly StemName[] = ['drums', 'bass', 'other', 'vocals'];
export type StemPcm = { sampleRate: number } & Record<StemName, Float32Array>;

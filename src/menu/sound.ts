export class MenuTap {
  private buffer?: AudioBuffer;
  constructor(private context?: AudioContext) {}

  use(context:AudioContext){this.context=context;}

  unlock() {
    if (this.context?.state === 'suspended') void this.context.resume().catch(() => {});
  }

  play() {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    if (!this.buffer) {
      const buffer = context.createBuffer(1, Math.round(context.sampleRate * .075), context.sampleRate);
      const samples = buffer.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < samples.length; i++) {
        previous += .25 * (Math.random() * 2 - 1 - previous);
        samples[i] = previous * .27 * Math.min(1, i / 35) * Math.exp(-8 * i / samples.length);
      }
      this.buffer = buffer;
    }
    const source = context.createBufferSource();
    source.buffer = this.buffer;
    source.connect(context.destination);
    source.onended = () => source.disconnect();
    source.start();
  }
}

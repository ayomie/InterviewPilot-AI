// AudioWorklet: downmixes input to mono and posts ~100 ms Float32 batches to the
// main thread, where they are converted to 16 kHz Int16 PCM (see audio/capture.ts).
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.batchSize = Math.round((options.processorOptions && options.processorOptions.batchSeconds || 0.1) * sampleRate)
    this.buffer = new Float32Array(this.batchSize)
    this.offset = 0
  }
  process(inputs) {
    const input = inputs[0]
    if (!input || input.length === 0) return true
    const frames = input[0].length
    for (let i = 0; i < frames; i++) {
      let s = 0
      for (let c = 0; c < input.length; c++) s += input[c][i]
      this.buffer[this.offset++] = s / input.length
      if (this.offset === this.batchSize) {
        this.port.postMessage(this.buffer, [this.buffer.buffer])
        this.buffer = new Float32Array(this.batchSize)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('pcm-capture', PcmCaptureProcessor)

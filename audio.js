class TheaterAudio {
  constructor() {
    this.voices = new Set();
    this.buffers = new Map();
    this.previewAudio = new Audio();
    this.previewRun = 0;
  }

  initialize() {
    if (!this.context) {
      const context = this.context = new AudioContext({ sampleRate: 44100, latencyHint: "interactive" });
      this.nodes = Object.fromEntries(buses.map(bus => [bus, context.createGain()]));
      for (const bus of buses.slice(0, 3)) this.nodes[bus].connect(this.nodes.Master);
      this.nodes.Master.connect(context.destination);
    }
  }

  async unlock() {
    this.initialize();
    if (this.context.state !== "running") await this.context.resume();
  }

  mix(mixer) {
    if (!this.nodes) return;
    const time = this.context.currentTime;
    for (const bus of buses) {
      this.nodes[bus].gain.setTargetAtTime(mixer[bus].mute ? 0 : mixer[bus].volume, time, .01);
    }
  }

  async decode(blob, loop) {
    const buffer = await this.context.decodeAudioData(await blob.arrayBuffer());
    let loopEnd = buffer.duration;
    if (loop) {
      const overlap = Math.min(Math.round(.075 * buffer.sampleRate), Math.floor(buffer.length / 3));
      const end = buffer.length - overlap;
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let i = 0; i < overlap; i++) {
          const mix = i / overlap;
          samples[i] = samples[end + i] * (1 - mix) + samples[i] * mix;
        }
      }
      loopEnd = end / buffer.sampleRate;
    }
    return { buffer, loopEnd };
  }

  playing(bus) {
    return [...this.voices].filter(voice => bus === "Master" || voice.bus === bus);
  }

  start(resource, level, seconds) {
    const { buffer, loopEnd } = this.buffers.get(resource.id);
    const context = this.context;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const now = context.currentTime;
    source.buffer = buffer;
    source.loop = resource.bus === "AMB";
    source.loopEnd = loopEnd;
    source.connect(gain).connect(this.nodes[resource.bus]);
    const voice = { resource: resource.id, label: resource.label, bus: resource.bus, source,
      gain, start: now, envelope: { from: seconds ? 0 : level, to: level, at: now, end: now + seconds } };
    gain.gain.setValueAtTime(voice.envelope.from, now);
    if (seconds) gain.gain.linearRampToValueAtTime(level, now + seconds);
    source.onended = () => {
      this.voices.delete(voice);
      source.disconnect();
      gain.disconnect();
    };
    source.start(now);
    this.voices.add(voice);
  }

  end(voice, seconds = 0) {
    const now = this.context.currentTime;
    const { gain, source, envelope } = voice;
    if (seconds && voice.stopping) return;
    if (!seconds) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(0, now);
      source.stop(now);
      this.voices.delete(voice);
      return;
    }
    const ratio = envelope.end === envelope.at ? 1 : Math.min(1, (now - envelope.at) / (envelope.end - envelope.at));
    const level = envelope.from + (envelope.to - envelope.from) * ratio;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(level, now);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    source.stop(now + seconds);
    voice.envelope = { from: level, to: 0, at: now, end: now + seconds };
    voice.stopping = true;
  }

  stop(bus = "Master", seconds = 0) {
    for (const voice of this.playing(bus)) this.end(voice, seconds);
    if (bus === "Master") this.stopPreview();
  }

  stopPreview() {
    this.previewRun++;
    this.previewAudio.pause();
    this.previewAudio.removeAttribute("src");
    if (this.previewURL) URL.revokeObjectURL(this.previewURL);
    this.previewURL = "";
  }

  async preview(version, device) {
    this.stopPreview();
    const run = this.previewRun;
    const blob = await readVersion(version);
    if (run !== this.previewRun) return;
    if (this.previewAudio.setSinkId) await this.previewAudio.setSinkId(device || "");
    if (run !== this.previewRun) return;
    this.previewURL = URL.createObjectURL(blob);
    this.previewAudio.src = this.previewURL;
    await this.previewAudio.play();
  }
}

function fmtTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}

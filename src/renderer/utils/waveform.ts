export function downsampleWaveform(samples: number[], barCount: number): number[] {
  if (!samples || samples.length === 0 || barCount <= 0) {
    return Array.from({ length: Math.max(0, barCount) }, () => 0.25);
  }
  const maxVal = Math.max(...samples, 1);
  const result: number[] = [];
  const step = samples.length / barCount;

  for (let i = 0; i < barCount; i++) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end && j < samples.length; j++) {
      sum += samples[j];
      count++;
    }
    const normalized = count > 0 ? sum / count / maxVal : 0.2;
    result.push(Math.max(0.08, Math.min(1, normalized)));
  }
  return result;
}

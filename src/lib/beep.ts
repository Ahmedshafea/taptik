/**
 * The alert a cashier hears when an order arrives. Kept in one place so the
 * button in the settings page plays the same sound the orders screen plays:
 * a merchant who tests one thing must not get a different beep in service.
 */
export function playOrderBeep(): boolean {
  try {
    const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return false;
    const ctx = new AudioCtor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.frequency.setValueAtTime(1180, ctx.currentTime + 0.18);
    osc.stop(ctx.currentTime + 0.36);
    return true;
  } catch {
    return false;
  }
}

"""Mix the 70-second Afterlight pilot from speech clips and procedural foley."""

import argparse
import wave
from pathlib import Path

import numpy as np


RATE = 48_000
DURATION = 70
BEATS = (
    (0.64, 4.86), (5.34, 9.62), (10.62, 13.12), (13.37, 16.55),
    (17.57, 23.44), (24.64, 29.26), (30.58, 36.90), (39.58, 43.34),
    (43.37, 49.44), (50.59, 57.48), (60.61, 63.42), (63.60, 67.54),
)


def filtered_noise(rng, duration, low, high):
    samples = rng.normal(size=round(duration * RATE))
    spectrum = np.fft.rfft(samples)
    frequencies = np.fft.rfftfreq(len(samples), 1 / RATE)
    band = np.minimum(frequencies / low, 1) ** 2 / (1 + (frequencies / high) ** 4)
    result = np.fft.irfft(spectrum * band, n=len(samples))
    return result / max(np.std(result), .0001)


def fade(signal, seconds=.012):
    size = min(round(RATE * seconds), len(signal) // 2)
    if size:
        edge = np.linspace(0, 1, size)
        signal[:size] *= edge
        signal[-size:] *= edge[::-1]
    return signal


def read_voice(path, maximum_seconds):
    with wave.open(str(path)) as source:
        source_rate = source.getframerate()
        if source.getnchannels() != 1 or source.getsampwidth() != 2:
            raise ValueError(f"Expected mono PCM16 in {path.name}")
        samples = np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(float)
    active = np.flatnonzero(np.abs(samples) > 55)
    if not len(active):
        raise ValueError(f"No speech detected in {path.name}")
    margin = int(source_rate * .028)
    samples = samples[max(0, active[0] - margin):active[-1] + margin + 1]
    original_seconds = len(samples) / source_rate
    if original_seconds > maximum_seconds * 1.28:
        raise ValueError(f"{path.name} ran {original_seconds:.2f}s for a {maximum_seconds:.2f}s cue")
    duration = min(original_seconds, maximum_seconds)
    audio = np.interp(np.linspace(0, len(samples) - 1, round(duration * RATE)), np.arange(len(samples)), samples)
    return fade(audio / max(abs(audio).max(), 1)), original_seconds, duration


def documentary_score(time):
    """Overlapping sustained chords with a quiet, felt-key figure."""
    score = np.zeros((len(time), 2))
    chords = (
        (3.0, 22.2, (38, 45, 53, 60)),
        (15.0, 32.0, (34, 45, 53, 60)),
        (25.2, 42.0, (31, 43, 50, 58)),
        (35.6, 54.5, (38, 45, 57, 64)),
        (47.5, 65.3, (38, 45, 53, 64)),
    )
    for start, end, notes in chords:
        envelope = np.sin(np.pi * np.clip((time - start) / (end - start), 0, 1)) ** 1.75
        for index, note in enumerate(notes):
            hz = 440 * 2 ** ((note - 69) / 12)
            phase = 2 * np.pi * hz * time
            drift = .31 * np.sin(2 * np.pi * (.14 + index * .036) * time + note)
            tone = np.sin(phase + drift) + .19 * np.sin(phase * 2 - drift)
            weight = envelope * (.018 if index == 0 else .0096) * (.89 + .11 * np.sin(time * .46 + index))
            score[:, 0] += weight * (tone + .13 * np.sin(phase + time * .41))
            score[:, 1] += weight * (tone + .13 * np.sin(phase - time * .39))

    for start, note, duration, pan in (
        (8.6, 57, 8.2, -.19), (18.1, 62, 7.1, .21),
        (26.4, 60, 6.8, -.25), (35.8, 57, 7.5, .13),
        (42.6, 64, 7.9, .20), (51.8, 62, 9.6, -.17), (59.5, 57, 8.7, .1),
    ):
        offset = round(start * RATE)
        t = np.arange(round(duration * RATE)) / RATE
        hz = 440 * 2 ** ((note - 69) / 12)
        phase = 2 * np.pi * hz * t
        key = (np.sin(phase) + .27 * np.sin(phase * 2.004) + .09 * np.sin(phase * 3.013))
        envelope = (1 - np.exp(-t * 16)) * np.exp(-t * .62) * (1 - np.exp((t - duration) * 2.2))
        score[offset:offset + len(t)] += (.019 * key * envelope)[:, None] * np.array([1 - pan, 1 + pan])

    space = np.interp(time, [0, 9, 15.8, 21.7, 29, 38, 45, 51, 58, 65, 70],
                      [.17, .42, .61, .86, .67, .91, 1, .72, .42, .17, 0])
    return score * space[:, None]


def mix(clips, output, include_narration=True):
    rng = np.random.default_rng(626)
    time = np.arange(DURATION * RATE) / RATE
    coast = np.interp(time, [0, .13, 22.4, 25.1, 49.3, 51.3, 69.1, 70], [0, 1, 1, .02, .02, .87, .91, 0])
    surf = filtered_noise(rng, DURATION, 92, 680)
    fine_surf = filtered_noise(rng, DURATION, 380, 1240)
    waves = .47 + .38 * np.sin(time * 1.27 + np.sin(time * .33)) ** 2
    shore = (.012 * surf + .004 * fine_surf) * waves * coast
    stereo = np.column_stack((shore + .0028 * fine_surf * coast, shore - .0028 * fine_surf * coast))

    score = documentary_score(time)

    def foley(at, duration, low_frequency, high_frequency, level, pan):
        signal = filtered_noise(rng, duration, low_frequency, high_frequency)
        envelope = np.sin(np.linspace(0, np.pi, len(signal))) ** 2
        start = round(at * RATE)
        stereo[start:start + len(signal)] += (signal * envelope * level)[:, None] * np.array([1 - pan, 1 + pan])

    foley(5.74, .34, 480, 2700, .016, .18)
    foley(13.19, .037, 520, 3300, .065, .23)
    foley(13.214, .059, 185, 1200, .026, .14)
    for at in [51.34, 51.62, 52.05, 52.61, 53.02, 53.67, 54.18, 54.87]:
        foley(at, .22, 690, 3090, .009, .13)

    if include_narration:
        duck = np.ones(len(time))
        for index, (start, end) in enumerate(BEATS):
            speech, original, actual = read_voice(clips / f"voice-{index:02}.wav", end - start - .04)
            first = round(start * RATE)
            stereo[first:first + len(speech)] += speech[:, None] * .46
            dip = np.interp(time, [start - .14, start + .08, start + actual, start + actual + .38],
                            [1, .48, .48, 1])
            np.minimum(duck, dip, out=duck)
            print(f"VO {index + 1:02} at {start:5.2f}s, {actual:.2f}s ({original:.2f}s source)")
        score *= duck[:, None]
    else:
        stereo *= .56
    stereo += score

    peak = np.max(np.abs(stereo))
    if peak and include_narration:
        stereo *= .82 / peak
    elif peak:
        stereo *= .055 / np.sqrt(np.mean(stereo ** 2))
        magnitude = np.abs(stereo)
        stereo = np.sign(stereo) * (np.minimum(magnitude, .30) +
                                  .28 * np.tanh(np.maximum(0, magnitude - .30) / .28))
    peak_db = 20 * np.log10(np.max(np.abs(stereo)))
    rms_db = 20 * np.log10(np.sqrt(np.mean(stereo ** 2)))
    with wave.open(str(output), "wb") as destination:
        destination.setnchannels(2)
        destination.setsampwidth(2)
        destination.setframerate(RATE)
        destination.writeframes(np.round(stereo * 32767).astype("<i2").tobytes())
    print(f"70.00s stereo WAV, peak {peak_db:.1f} dBFS, RMS {rms_db:.1f} dBFS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("clip_directory", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--no-narration", action="store_true")
    args = parser.parse_args()
    mix(args.clip_directory, args.output, not args.no_narration)

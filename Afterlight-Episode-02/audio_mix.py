"""Music, surf and workbench foley for the Episode 2 review cut."""
from pathlib import Path
import sys
import wave

import numpy as np

FOLDER = Path(__file__).resolve().parent
sys.path.insert(0, str(FOLDER.parent / "Afterlight-Pilot"))
from audio_mix import RATE, documentary_score, filtered_noise


def mix():
    rng = np.random.default_rng(2313)
    t = np.arange(70 * RATE) / RATE
    music = documentary_score(t)
    t = t[:66 * RATE]
    music = music[:len(t)]
    coast = np.interp(t, [0, .35, 7.2, 8.5, 54.3, 55.7, 64.8, 66], [0, 1, 1, 0, 0, .93, .93, 0])
    ocean = filtered_noise(rng, 66, 87, 690) * (.50 + .43 * np.sin(t * 1.02 + np.sin(t * .31)) ** 2)
    breeze = filtered_noise(rng, 66, 335, 1230)
    sea = .018 * ocean * coast
    stereo = np.column_stack((sea + .003*coast*breeze, sea - .003*coast*breeze))
    space = np.interp(t, [0, .35, 13, 17, 28, 35, 49, 55, 64.6, 66],
                      [0, 1, .72, 1.22, 1.29, 1.48, .97, .73, .42, 0])
    stereo += music * space[:, None]

    def foley(start, duration, low, high, peak, pan):
        i = round(start * RATE)
        sound = filtered_noise(rng, duration, low, high)
        env = np.sin(np.linspace(0, np.pi, len(sound))) ** 2
        stereo[i:i+len(sound)] += (sound * env * peak)[:, None] * np.array([1-pan, 1+pan])

    foley(5.54, .35, 340, 1770, .010, -.16)
    foley(14.64, .044, 565, 2900, .039, .28)
    foley(17.43, .17, 170, 1420, .010, -.15)
    foley(55.16, .64, 590, 2460, .009, .12)
    drive = .055 / np.sqrt(np.mean(stereo ** 2))
    stereo *= min(drive, .56 / np.max(abs(stereo)))
    p = FOLDER / ".render-cache" / "moon-mix.wav"
    p.parent.mkdir(exist_ok=True)
    with wave.open(str(p), "wb") as w:
        w.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        w.writeframes(np.round(stereo * 32767).astype("<i2").tobytes())
    print(f"66 seconds, peak {20*np.log10(np.max(abs(stereo))):.1f} dBFS")


if __name__ == "__main__":
    mix()

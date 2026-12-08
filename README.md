# Stickman Videos

Code-rendered stickman films and the tools used to make them. **Afterlight** is the project's short-form astronomy series.

| Episode | Video | Production files |
| --- | --- | --- |
| 1. The Sunrise Is Eight Minutes Old | [Sawyer cut](Afterlight-Pilot/Afterlight-Episode-01-Sawyer.mp4) | [Pilot source](Afterlight-Pilot/) and [series treatment](Afterlight-Series-Treatment.md) |
| 2. Who Took a Bite Out of the Moon? | [Captioned review cut](Afterlight-Episode-02/Afterlight-Episode-02-Moon-Phases.mp4) | [Episode source](Afterlight-Episode-02/) and [narration script](Afterlight-Episode-02/Afterlight-Episode-02-Narration.txt) |

Episode 1 narration was generated with elevenlabs.io.

## Get the project

```sh
git clone --recurse-submodules https://github.com/Yoko-Haren/animation.git
cd animation
```

For an existing clone, run `git submodule update --init --recursive`. The submodules retain the upstream projects at the revisions used in this workspace.

- [Free Stickman 2D Video Animation & Production Skills](https://github.com/i-amraj/free_stick_man_video_skill)
- [Stickman Video Director](https://github.com/kaomei/stickman-video-director)
- [Project-local stickman tools](tools/skills/stickman/SKILL.md)

## Render Episode 2

With Python and NumPy, Node.js, Chromium, and FFmpeg installed, run these commands in PowerShell from the repository root. Set the Chrome path to match your installation.

```powershell
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$ffmpeg = (Get-Command ffmpeg).Source
python Afterlight-Episode-02/audio_mix.py
node Afterlight-Episode-02/render.cjs video $chrome $ffmpeg
```

The renderer writes the episode MP4 beside its source. If the checked-in video is already present, move it out of that folder before rebuilding.

param(
    [Parameter(Mandatory=$true)]
    [string] $Python,
    [string] $Voice = 'Microsoft Zira Desktop'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$cache = Join-Path $PSScriptRoot '.render-cache'
New-Item -ItemType Directory -Force -Path $cache | Out-Null
$lines = @(
    'The light from this sunrise left the sun about eight minutes ago.'
    'We can measure how long light takes to travel.'
    'I click a flashlight.'
    'The light seems to reach the post instantly.'
    'Moonlight takes about one point three seconds to reach us from the moon.'
    'The sunlight reaching Earth has a much longer trip.'
    'From the sun to Earth, it takes about eight minutes and twenty seconds.'
    'Now look at the Andromeda galaxy.'
    'That light has been traveling for roughly two and a half million years.'
    'Each image shows what a place looked like when its light left.'
    'I came to watch the sunrise.'
    'I ended up looking eight minutes into the past.'
)
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $synth.SelectVoice($Voice)
    $synth.Rate = -1
    for ($i = 0; $i -lt $lines.Count; $i++) {
        $clip = Join-Path $cache ('voice-{0:00}.wav' -f $i)
        $synth.SetOutputToWaveFile($clip)
        $synth.Speak($lines[$i])
        $synth.SetOutputToNull()
    }
} finally {
    $synth.Dispose()
}

& $Python -B (Join-Path $PSScriptRoot 'audio_mix.py') $cache (Join-Path $cache 'audio.wav')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

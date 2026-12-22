# Local Windows speech fixture. Generates audio offline without a microphone.
param([switch]$Sustained, [switch]$Severe)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
New-Item .lab -ItemType Directory -Force | Out-Null
$wave = Join-Path (Resolve-Path .lab) "speech-$([guid]::NewGuid()).wav"
$previous = $env:AVATAR_TEST_WAV
try {
    $voice = [System.Speech.Synthesis.SpeechSynthesizer]::new()
    try {
        $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(
            48000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
            [System.Speech.AudioFormat.AudioChannel]::Mono)
        $voice.SetOutputToWaveFile($wave, $format)
        $voice.Speak('The meeting begins at three. Please check the sound from both ends of the room. When the signal gets weak, keep speaking clearly. One, two, three, four, five. A quiet pause can help us hear each word.')
    } finally {
        $voice.Dispose()
    }
    $env:AVATAR_TEST_WAV = $wave
    $options = @('--release', '--audio')
    if ($Sustained) { $options += '--sustained' }
    if ($Severe) { $options += '--severe' }
    node tests/turn.mjs @options
    if ($LASTEXITCODE) { throw 'Synthetic speech trial failed' }
} finally {
    $env:AVATAR_TEST_WAV = $previous
    if (Test-Path -LiteralPath $wave) { Remove-Item -LiteralPath $wave }
}

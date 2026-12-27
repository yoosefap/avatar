param([Parameter(Mandatory)][int]$ServerId)

$ErrorActionPreference = 'Stop'
$clock = [Diagnostics.Stopwatch]::StartNew()
while ($null -ne [Console]::ReadLine()) {
    $process = Get-Process -Id $ServerId
    $sample = @{
        ms = $clock.ElapsedMilliseconds
        cpu = $process.TotalProcessorTime.TotalMilliseconds
        private = $process.PrivateMemorySize64
        rss = $process.WorkingSet64
        handles = $process.HandleCount
        threads = $process.Threads.Count
    }
    [Console]::WriteLine(($sample | ConvertTo-Json -Compress))
}

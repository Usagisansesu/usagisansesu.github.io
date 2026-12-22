# Run once from the repository. Never replace a task of the same name.
$ErrorActionPreference = 'Stop'
$name = 'Usagi-28-Jobs-Daily'
$node = (Get-Command node.exe).Source
$script = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'update-jobs.mjs')).Path
$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $script + '"') -WorkingDirectory (Split-Path $PSScriptRoot)
$trigger = New-ScheduledTaskTrigger -Daily -At '08:10'
$options = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -RestartCount 2 -RestartInterval (New-TimeSpan -Minutes 30)
$account = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $options -Principal $principal -Description 'Read public Japanese graduate recruiting pages and refresh jobs/feed.js locally.'
Get-ScheduledTaskInfo -TaskName $name | Select-Object TaskName,NextRunTime

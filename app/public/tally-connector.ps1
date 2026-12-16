<#
  LBE Tally Connector (Sirah Digital)

  Links Tally on this PC to the LBE CRM so the CRM can sync invoices, bills, receipts and payments.
  - It only makes outgoing HTTPS calls to the CRM. Nothing on this PC is opened to the internet.
  - It only talks to Tally on this same PC (127.0.0.1). It cannot reach anything else.
  - Read-only (the default for Tally to CRM): it refuses anything that would change your Tally books.
  - The key below is unique to this PC. To stop it, press "Remove connector" on the CRM's Tally page
    or run this file again with -Uninstall.
  - It runs with no window (so nobody closes it by mistake), and Windows starts it again within
    5 minutes if anything stops it.

  Install:   right-click this file, choose "Run with PowerShell".
             (or: powershell -ExecutionPolicy Bypass -File LBE-Tally-Connector.ps1)
  Remove:    powershell -ExecutionPolicy Bypass -File LBE-Tally-Connector.ps1 -Uninstall
  Log file:  %LOCALAPPDATA%\LBE-Tally-Connector\connector.log
#>
param([switch]$Run, [switch]$Uninstall)

$CrmUrl    = '__CRM_URL__'
$Key       = '__CONNECTOR_KEY__'
$TallyPort = 9000
# 1 = read-only: this connector refuses anything that would write to Tally (set when Tally to CRM only is chosen)
$ReadOnly  = '__READ_ONLY__' -ne '0'
$Version   = '1.1'
$TaskName  = 'LBE Tally Connector'
$AppDir    = Join-Path $env:LOCALAPPDATA 'LBE-Tally-Connector'
$Installed = Join-Path $AppDir 'LBE-Tally-Connector.ps1'
$LogFile   = Join-Path $AppDir 'connector.log'
$TallyUrl  = "http://127.0.0.1:$TallyPort"

function Write-Log([string]$Message) {
  try {
    if (-not (Test-Path $AppDir)) { New-Item -ItemType Directory -Force -Path $AppDir | Out-Null }
    if ((Test-Path $LogFile) -and ((Get-Item $LogFile).Length -gt 1MB)) { Move-Item -Force $LogFile "$LogFile.old" }
    Add-Content -Path $LogFile -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $Message)
  } catch { }
}

function Stop-Running {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*LBE-Tally-Connector.ps1*-Run*' -and $_.ProcessId -ne $PID } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

function Test-Tally {
  try {
    $r = Invoke-WebRequest -Uri $TallyUrl -UseBasicParsing -TimeoutSec 5
    return ($r.Content -match 'Server is Running')
  } catch { return $false }
}

# ------------------------------------------------------------------ remove
if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Stop-Running
  Write-Host 'The LBE Tally Connector was removed from this PC.' -ForegroundColor Green
  exit 0
}

# ------------------------------------------------------------------ install (default when you run the file)
if (-not $Run) {
  if ($Key -like '__*') { Write-Host 'This file has no connector key. Download it again from the CRM (Tally sync page).' -ForegroundColor Red; Read-Host 'Press Enter to close'; exit 1 }
  # pasted into a PowerShell window instead of run as a file: nothing to copy, so the installed task would point at nothing
  if (-not $PSCommandPath) {
    Write-Host 'Please do not paste this script into PowerShell. Run the downloaded file instead:' -ForegroundColor Red
    Write-Host '  Right-click LBE-Tally-Connector.ps1 > Run with PowerShell' -ForegroundColor Yellow
    Write-Host '  or in PowerShell:  powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\Downloads\LBE-Tally-Connector.ps1"' -ForegroundColor Yellow
    Read-Host 'Press Enter to close'
    exit 1
  }
  Write-Host 'Installing the LBE Tally Connector...' -ForegroundColor Cyan
  New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
  if ($PSCommandPath -ne $Installed) { Copy-Item -Path $PSCommandPath -Destination $Installed -Force }
  Unblock-File -Path $Installed -ErrorAction SilentlyContinue
  Stop-Running

  $ps       = Join-Path $PSHOME 'powershell.exe'
  $argLine  = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $Installed + '" -Run'
  # Windows 11 opens PowerShell in Windows Terminal, which ignores -WindowStyle Hidden: version 1.0 showed up as an
  # empty window, and closing it stopped the connector. conhost --headless (Windows 10 1809 and later) has no window.
  $conhost  = Join-Path $env:SystemRoot 'System32\conhost.exe'
  if ((Test-Path $conhost) -and [Environment]::OSVersion.Version.Build -ge 17763) {
    $action = New-ScheduledTaskAction -Execute $conhost -Argument ('--headless "' + $ps + '" ' + $argLine)
  } else {
    $action = New-ScheduledTaskAction -Execute $ps -Argument $argLine
  }
  $atLogOn  = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  # keep-alive: every 5 minutes Windows starts it again if it is not running (a running copy is left alone)
  $keepAlive = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5)
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
                -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($atLogOn, $keepAlive) -Settings $settings `
    -Description 'Links Tally on this PC to the LBE CRM (outgoing HTTPS only).' -Force | Out-Null
  Start-ScheduledTask -TaskName $TaskName

  Write-Host ''
  Write-Host 'Installed. It runs with no window, starts whenever this user logs in, and restarts itself within 5 minutes if it stops.' -ForegroundColor Green
  if (Test-Tally) { Write-Host 'Tally answers on this PC: OK' -ForegroundColor Green }
  else {
    Write-Host 'Tally is not answering on port 9000 yet.' -ForegroundColor Yellow
    Write-Host 'In TallyPrime: F1 Help > Settings > Connectivity > set "TallyPrime acts as" to Both, port 9000. Restart Tally and open the company.' -ForegroundColor Yellow
  }
  Write-Host 'Now open the CRM, Money > Tally sync. Within a few seconds the connector shows as Online.'
  Write-Host ('Log file: ' + $LogFile)
  Read-Host 'Press Enter to close'
  exit 0
}

# ------------------------------------------------------------------ run (started by the scheduled task)
Add-Type -AssemblyName System.Net.Http
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$utf8 = New-Object System.Text.UTF8Encoding($false)

$crm = New-Object System.Net.Http.HttpClient
$crm.Timeout = [TimeSpan]::FromSeconds(45)
$crm.DefaultRequestHeaders.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $Key)
$crm.DefaultRequestHeaders.Add('X-Connector-Version', $Version)
$crm.DefaultRequestHeaders.Add('X-Connector-Host', $env:COMPUTERNAME)
$crm.DefaultRequestHeaders.Add('User-Agent', 'LBE-Tally-Connector/' + $Version)

$tally = New-Object System.Net.Http.HttpClient
$tally.Timeout = [TimeSpan]::FromSeconds(30)

# A JSON string written by hand. ConvertTo-Json in Windows PowerShell 5.1 writes every < and > as < and >,
# which doubles Tally's XML and reaches the CRM host's 4.5 MB request limit twice as fast.
function ConvertTo-JsonText($Text) {
  if ($null -eq $Text) { return 'null' }
  $s = ([string]$Text).Replace('\', '\\').Replace('"', '\"').Replace("`r", '\r').Replace("`n", '\n').Replace("`t", '\t')
  if ($s -match '[\x00-\x1f]') { $s = [regex]::Replace($s, '[\x00-\x1f]', { param($m) '\u{0:x4}' -f [int][char]$m.Value }) }
  return '"' + $s + '"'
}

# Posts Tally's answer back. The CRM's response may carry the next message of a running sync.
function Send-Reply($Id, [bool]$Ok, [int]$Status, $Body, $ErrorText) {
  $okText  = if ($Ok) { 'true' } else { 'false' }
  $payload = '{"id":' + [int]$Id + ',"ok":' + $okText + ',"status":' + $Status + ',"body":' + (ConvertTo-JsonText $Body) + ',"error":' + (ConvertTo-JsonText $ErrorText) + '}'
  $content = New-Object System.Net.Http.StringContent($payload, $utf8, 'application/json')
  $r = $crm.PostAsync($CrmUrl + '/api/tally-agent/reply', $content).GetAwaiter().GetResult()
  $text = $r.Content.ReadAsStringAsync().GetAwaiter().GetResult()
  if ([int]$r.StatusCode -ne 200) {
    $why = ($text -replace '\s+', ' ')
    if ($why.Length -gt 200) { $why = $why.Substring(0, 200) }
    Write-Log ("The CRM did not accept Tally's answer to message " + $Id + " (HTTP " + [int]$r.StatusCode + ", " + $payload.Length + " characters sent): " + $why)
    return $null
  }
  return ($text | ConvertFrom-Json)
}

# Hands one message to Tally on this PC and returns the CRM's response to the answer.
function Invoke-Job($Job) {
  if ($ReadOnly -and ([string]$Job.xml -match '<TALLYREQUEST>\s*Import')) {
    Write-Log 'Refused a request that would write to Tally (this connector is read-only).'
    return (Send-Reply $Job.id $false 0 $null 'This connector is read-only: it never writes to Tally.')
  }
  try {
    $content = New-Object System.Net.Http.StringContent([string]$Job.xml, $utf8, 'text/xml')
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $tr = $tally.PostAsync($TallyUrl, $content).GetAwaiter().GetResult()
    $body = $tr.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $secs = [Math]::Round($sw.Elapsed.TotalSeconds, 1)
    if ($secs -ge 10 -or $body.Length -ge 1000000) { Write-Log ("Tally took " + $secs + " s to answer message " + $Job.id + " (" + $body.Length + " characters)") }
    return (Send-Reply $Job.id $true ([int]$tr.StatusCode) $body $null)
  } catch {
    $why = $_.Exception.GetBaseException().Message
    Write-Log ("Tally did not answer: " + $why)
    return (Send-Reply $Job.id $false 0 $null ("Tally did not answer on this PC (port " + $TallyPort + "). Check that Tally is open with the company loaded. " + $why))
  }
}

Write-Log ("Connector " + $Version + " started on " + $env:COMPUTERNAME + ", CRM " + $CrmUrl)
$wait = 0
$fails = 0
while ($true) {
  if ($wait -gt 0) { Start-Sleep -Seconds $wait }
  try {
    $resp = $crm.GetAsync($CrmUrl + '/api/tally-agent/poll').GetAwaiter().GetResult()
    $text = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $code = [int]$resp.StatusCode
    if ($code -eq 401) { Write-Log 'The CRM refused this connector key. Set up the connector again from the Tally page.'; $wait = 300; continue }
    if ($code -ne 200) { $fails++; $wait = [Math]::Min(60, 5 * $fails); Write-Log ("The CRM answered HTTP " + $code); continue }
    $fails = 0
    $msg = $text | ConvertFrom-Json
    if ($msg.action -eq 'job') {
      $next = $msg
      while ($next -and $next.action -eq 'job') { $next = Invoke-Job $next }
      $wait = 0
    } else {
      $wait = [int]$msg.wait
    }
  } catch {
    $fails++
    $wait = [Math]::Min(60, 5 * $fails)
    Write-Log ("Cannot reach the CRM: " + $_.Exception.GetBaseException().Message)
  }
}

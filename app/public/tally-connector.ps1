<#
  LBE Tally Connector (Sirah Digital)

  Links Tally on this PC to the LBE CRM so the CRM can sync invoices, bills, receipts and payments.
  - It only makes outgoing HTTPS calls to the CRM. Nothing on this PC is opened to the internet.
  - It only talks to Tally on this same PC (127.0.0.1). It cannot reach anything else.
  - Read-only (the default for Tally to CRM): it refuses anything that would change your Tally books.
    From version 1.2 it follows the sync direction set in the CRM, so changing it there needs no new file.
  - The key below is unique to this PC. To stop it, press "Remove connector" on the CRM's Tally page
    or run this file again with -Uninstall.
  - It runs with no window (so nobody closes it by mistake), and Windows starts it again within
    a minute if anything stops it.
  - Version 1.2: it tells the CRM how Tally is doing even when Tally is closed, starts Tally if it stops
    answering (at most once every 10 minutes), takes the buttons under "Connector controls" on the CRM's
    Tally page (Check now, Start Tally, Restart connector, Update connector, sync direction) and updates
    itself when the CRM has a newer version.

  Install:   right-click this file, choose "Run with PowerShell".
             (or: powershell -ExecutionPolicy Bypass -File LBE-Tally-Connector.ps1)
  Repair:    run the repair file from the CRM's Tally page the same way. It keeps the same key.
  Remove:    powershell -ExecutionPolicy Bypass -File LBE-Tally-Connector.ps1 -Uninstall
  Log file:  %LOCALAPPDATA%\LBE-Tally-Connector\connector.log
#>
param([switch]$Run, [switch]$Uninstall)

$CrmUrl    = '__CRM_URL__'
$Key       = '__CONNECTOR_KEY__'
$PortText  = '__TALLY_PORT__'
$TallyPort = 9000
if ($PortText -match '^\d{2,5}$') { $TallyPort = [int]$PortText }
# 1 = read-only: this connector refuses anything that would write to Tally (set when Tally to CRM only is chosen).
# From 1.2 the CRM's answer to each check-in carries the current setting, which replaces this one.
$ReadOnly  = '__READ_ONLY__' -ne '0'
$Version   = '1.2'
$TaskName  = 'LBE Tally Connector'
$AppDir    = Join-Path $env:LOCALAPPDATA 'LBE-Tally-Connector'
$Installed = Join-Path $AppDir 'LBE-Tally-Connector.ps1'
$LogFile   = Join-Path $AppDir 'connector.log'
$AckFile   = Join-Path $AppDir 'pending-answers.txt'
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

# ------------------------------------------------------------------ install or repair (default when you run the file)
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
  # keep-alive: every minute Windows starts it again if it is not running (a running copy is left alone), so
  # "Restart connector" from the CRM, an update or a crash is back within a minute
  $keepAlive = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
                -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger @($atLogOn, $keepAlive) -Settings $settings `
    -Description 'Links Tally on this PC to the LBE CRM (outgoing HTTPS only).' -Force | Out-Null
  Start-ScheduledTask -TaskName $TaskName

  Write-Host ''
  Write-Host 'Installed. It runs with no window, starts whenever this user logs in, and restarts itself within a minute if it stops.' -ForegroundColor Green
  if (Test-Tally) { Write-Host ('Tally answers on this PC: OK') -ForegroundColor Green }
  else {
    Write-Host ('Tally is not answering on port ' + $TallyPort + ' yet. The connector starts Tally by itself if it can find it.') -ForegroundColor Yellow
    Write-Host ('In TallyPrime: F1 Help > Settings > Connectivity > set "TallyPrime acts as" to Both, port ' + $TallyPort + '. Restart Tally and open the company.') -ForegroundColor Yellow
  }
  Write-Host 'Now open the CRM, Money > Tally sync. Within a few seconds the connector shows as Online.'
  Write-Host ('Log file: ' + $LogFile)
  Read-Host 'Press Enter to close'
  exit 0
}

# ------------------------------------------------------------------ run (started by the scheduled task)
$ErrorActionPreference = 'Continue'

# one copy at a time; a copy that is closing (restart or update) gets a few seconds to finish
$mutex = New-Object System.Threading.Mutex($false, 'Local\LBE-Tally-Connector-Run')
$owned = $false
try { $owned = $mutex.WaitOne(15000) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { exit 0 }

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

$script:ReadOnly       = $ReadOnly
$script:TallyExe       = ''
$script:TallyUp        = $null
$script:TallyCheckedAt = [datetime]::MinValue
$script:Company        = $null
$script:CompanyAt      = [datetime]::MinValue
$script:LastTallyStart = [datetime]::MinValue
$script:LastUpdateTry  = [datetime]::MinValue
$script:LastError      = $null
$script:UseGet         = $false
$script:ExeFound       = $null
$script:ExeFoundAt     = [datetime]::MinValue
$script:Answers        = New-Object System.Collections.ArrayList
$StartedAt             = Get-Date

# A JSON string written by hand. ConvertTo-Json in Windows PowerShell 5.1 writes every < and > as \u003c and \u003e,
# which doubles Tally's XML and reaches the CRM host's 4.5 MB request limit twice as fast.
function ConvertTo-JsonText($Text) {
  if ($null -eq $Text) { return 'null' }
  $s = ([string]$Text).Replace('\', '\\').Replace('"', '\"').Replace("`r", '\r').Replace("`n", '\n').Replace("`t", '\t')
  if ($s -match '[\x00-\x1f]') { $s = [regex]::Replace($s, '[\x00-\x1f]', { param($m) '\u{0:x4}' -f [int][char]$m.Value }) }
  return '"' + $s + '"'
}
function ConvertTo-JsonFlag($Value) {
  if ($null -eq $Value) { return 'null' }
  if ($Value) { return 'true' } else { return 'false' }
}

function Set-LastError([string]$Text) {
  $script:LastError = (Get-Date -Format 'dd MMM HH:mm') + ' ' + $Text
  Write-Log $Text
}

# ------------------------------------------------------------------ Tally on this PC

function Test-TallyRunning { return [bool](Get-Process -Name 'tally' -ErrorAction SilentlyContinue) }

# The company open in Tally, with a small read-only request (an Export, never an Import).
function Get-TallyCompany {
  $xml = '<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>LBE Open Companies</ID></HEADER>' +
         '<BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE>' +
         '<COLLECTION NAME="LBE Open Companies" ISMODIFY="No"><TYPE>Company</TYPE><FETCH>NAME</FETCH></COLLECTION>' +
         '</TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>'
  try {
    $content = New-Object System.Net.Http.StringContent($xml, $utf8, 'text/xml')
    $body = $tally.PostAsync($TallyUrl, $content).GetAwaiter().GetResult().Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $names = @([regex]::Matches($body, '<COMPANY NAME="([^"]+)"') | ForEach-Object { $_.Groups[1].Value })
    if (-not $names.Count) { $names = @([regex]::Matches($body, '<NAME[^>]*>([^<]+)</NAME>') | ForEach-Object { $_.Groups[1].Value }) }
    $names = @($names | ForEach-Object { $_.Replace('&amp;', '&').Replace('&apos;', "'").Replace('&quot;', '"').Trim() } | Where-Object { $_ } | Select-Object -Unique)
    if ($names.Count) { return ($names -join ', ') }
    return ''
  } catch { return $null }
}

# Refreshes what the CRM is told about Tally (at most every 30 seconds; the company every 2 minutes).
function Update-TallyState([bool]$Now) {
  if (-not $Now -and ((Get-Date) - $script:TallyCheckedAt).TotalSeconds -lt 30) { return }
  $script:TallyCheckedAt = Get-Date
  $script:TallyUp = Test-Tally
  if (-not $script:TallyUp) { $script:Company = $null; return }
  if ($Now -or ((Get-Date) - $script:CompanyAt).TotalMinutes -ge 2) {
    $script:CompanyAt = Get-Date
    $script:Company = Get-TallyCompany
  }
}

# Where tally.exe is: the path set in the CRM, else the Windows list of installed programs, else the usual folders.
function Find-TallyExe {
  if ($script:TallyExe -and (Test-Path -LiteralPath $script:TallyExe)) { return $script:TallyExe }
  $keys = @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
            'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
            'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')
  foreach ($app in @(Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '*Tally*' })) {
    $places = @()
    if ($app.InstallLocation) { $places += (Join-Path ([string]$app.InstallLocation).Trim('"') 'tally.exe') }
    if ($app.DisplayIcon) { $places += (([string]$app.DisplayIcon) -replace ',\s*-?\d+$', '').Trim('"') }
    foreach ($p in $places) { if ($p -like '*tally.exe' -and (Test-Path -LiteralPath $p)) { return $p } }
  }
  foreach ($p in @("$env:ProgramFiles\TallyPrime\tally.exe", "${env:ProgramFiles(x86)}\TallyPrime\tally.exe", 'C:\TallyPrime\tally.exe', 'C:\Tally.ERP9\tally.exe')) {
    if ($p -and (Test-Path -LiteralPath $p)) { return $p }
  }
  return $null
}

# Starts Tally when it is not running. Returns what happened, in words for the CRM.
function Start-Tally([string]$Why) {
  if (Test-TallyRunning) { return 'Tally is already running on this PC.' }
  $exe = Find-TallyExe
  if (-not $exe) { return 'Tally was not found on this PC. Enter the path of tally.exe under Connector controls on the CRM.' }
  try {
    $script:LastTallyStart = Get-Date
    Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) | Out-Null
    Write-Log ('Started Tally (' + $Why + '): ' + $exe)
    return ('Started Tally: ' + $exe + '. Open the company if Tally does not open it by itself.')
  } catch {
    $why = $_.Exception.GetBaseException().Message
    Set-LastError ('Could not start Tally: ' + $why)
    return ('Could not start Tally: ' + $why)
  }
}

# Tally stopped answering and is not running: start it, at most once every 10 minutes.
function Watch-Tally {
  if ($script:TallyUp -ne $false) { return }
  if (((Get-Date) - $script:LastTallyStart).TotalMinutes -lt 10) { return }
  if (Test-TallyRunning) { return }
  [void](Start-Tally 'it was not running')
}

# ------------------------------------------------------------------ talking to the CRM

function Get-StatusJson {
  $up = [int]((Get-Date) - $StartedAt).TotalMinutes
  # looking through the installed programs is slow: once every 10 minutes is enough for the report
  if (((Get-Date) - $script:ExeFoundAt).TotalMinutes -ge 10) { $script:ExeFound = Find-TallyExe; $script:ExeFoundAt = Get-Date }
  $exe = $script:ExeFound
  $lastStart = $null
  if ($script:LastTallyStart -gt [datetime]::MinValue) { $lastStart = $script:LastTallyStart.ToString('yyyy-MM-ddTHH:mm:ss') }
  return '{"version":' + (ConvertTo-JsonText $Version) +
    ',"tallyReachable":' + (ConvertTo-JsonFlag $script:TallyUp) +
    ',"tallyRunning":' + (ConvertTo-JsonFlag (Test-TallyRunning)) +
    ',"tallyPort":' + $TallyPort +
    ',"company":' + (ConvertTo-JsonText $script:Company) +
    ',"readOnly":' + (ConvertTo-JsonFlag $script:ReadOnly) +
    ',"lastError":' + (ConvertTo-JsonText $script:LastError) +
    ',"windowsUser":' + (ConvertTo-JsonText $env:USERNAME) +
    ',"pc":' + (ConvertTo-JsonText $env:COMPUTERNAME) +
    ',"uptimeMinutes":' + $up +
    ',"tallyExe":' + (ConvertTo-JsonText $exe) +
    ',"lastTallyStart":' + (ConvertTo-JsonText $lastStart) + '}'
}

# Answers to commands wait in memory, and on disk across a restart, until the CRM has them.
function Add-Answer([string]$Id, [bool]$Ok, [string]$Text) {
  [void]$script:Answers.Add('{"id":' + (ConvertTo-JsonText $Id) + ',"ok":' + (ConvertTo-JsonFlag $Ok) + ',"result":' + (ConvertTo-JsonText $Text) + '}')
  Write-Log ('Command ' + $Id + ': ' + $Text)
}
function Save-Answers { try { Set-Content -Path $AckFile -Value @($script:Answers) -Encoding UTF8 } catch { } }
function Read-Answers {
  try {
    if (Test-Path $AckFile) {
      foreach ($line in @(Get-Content -Path $AckFile)) { if ($line -like '{*}') { [void]$script:Answers.Add($line) } }
      Remove-Item -Force $AckFile
    }
  } catch { }
}

# One check-in. 1.2 sends a status report and answers with POST; a CRM that only knows GET gets GET.
function Invoke-Poll {
  if ($script:UseGet) { return $crm.GetAsync($CrmUrl + '/api/tally-agent/poll').GetAwaiter().GetResult() }
  $sent = $script:Answers.Count
  $payload = '{"status":' + (Get-StatusJson) + ',"acks":[' + (@($script:Answers) -join ',') + ']}'
  $content = New-Object System.Net.Http.StringContent($payload, $utf8, 'application/json')
  $resp = $crm.PostAsync($CrmUrl + '/api/tally-agent/poll', $content).GetAwaiter().GetResult()
  if ([int]$resp.StatusCode -eq 405) { $script:UseGet = $true; Write-Log 'The CRM takes check-ins the old way (GET).'; return $crm.GetAsync($CrmUrl + '/api/tally-agent/poll').GetAwaiter().GetResult() }
  if ([int]$resp.StatusCode -eq 200 -and $sent) { $script:Answers.RemoveRange(0, [Math]::Min($sent, $script:Answers.Count)) }
  return $resp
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
  if ($script:ReadOnly -and ([string]$Job.xml -match '<TALLYREQUEST>\s*Import')) {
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
    $script:TallyUp = $true
    return (Send-Reply $Job.id $true ([int]$tr.StatusCode) $body $null)
  } catch {
    $why = $_.Exception.GetBaseException().Message
    $script:TallyUp = $false
    Set-LastError ("Tally did not answer: " + $why)
    return (Send-Reply $Job.id $false 0 $null ("Tally did not answer on this PC (port " + $TallyPort + "). Check that Tally is open with the company loaded. " + $why))
  }
}

# Settings that come with every check-in from a 1.2 CRM (an older CRM sends none, and the file's values stay).
function Use-CrmSettings($Msg) {
  if ($null -ne $Msg.readOnly) {
    $ro = [bool]$Msg.readOnly
    if ($ro -ne $script:ReadOnly) {
      $script:ReadOnly = $ro
      if ($ro) { Write-Log 'The CRM set this connector to read-only (Tally to CRM).' } else { Write-Log 'The CRM set this connector to 2-way.' }
    }
  }
  if ($null -ne $Msg.tallyExe -and [string]$Msg.tallyExe -ne $script:TallyExe) { $script:TallyExe = [string]$Msg.tallyExe; $script:ExeFoundAt = [datetime]::MinValue }
}

function Test-Newer([string]$A, [string]$B) {
  try { return ([version]$A) -gt ([version]$B) } catch { return $false }
}

# ------------------------------------------------------------------ restart and update

# Closes this copy; a helper asks Windows to start the task again in a few seconds (the 1 minute keep-alive is the backup).
function Restart-Connector([string]$Why) {
  Save-Answers
  Write-Log ('Restarting: ' + $Why)
  try {
    $ps = Join-Path $PSHOME 'powershell.exe'
    $cmd = "Start-Sleep -Seconds 4; Start-ScheduledTask -TaskName '" + $TaskName + "'"
    $conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
    if ((Test-Path $conhost) -and [Environment]::OSVersion.Version.Build -ge 17763) {
      Start-Process -FilePath $conhost -ArgumentList ('--headless "' + $ps + '" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "' + $cmd + '"') -WindowStyle Hidden
    } else {
      Start-Process -FilePath $ps -ArgumentList ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "' + $cmd + '"') -WindowStyle Hidden
    }
  } catch { Write-Log ('Could not ask Windows to start the connector again (it starts within a minute anyway): ' + $_.Exception.GetBaseException().Message) }
  try { $mutex.ReleaseMutex() } catch { }
  exit 0
}

# Downloads the newest connector from the CRM (with this connector's key), checks it and puts it in place.
# Returns $true when a new file was put in place (the caller restarts), and the words for the CRM in $script:UpdateText.
function Update-Connector([bool]$Forced) {
  $script:LastUpdateTry = Get-Date
  try {
    $r = $crm.GetAsync($CrmUrl + '/api/tally-agent/script?port=' + $TallyPort).GetAwaiter().GetResult()
    $text = $r.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    if ([int]$r.StatusCode -ne 200) { $script:UpdateText = 'The CRM did not send the new connector (HTTP ' + [int]$r.StatusCode + ').'; Set-LastError $script:UpdateText; return $false }
    $found = [regex]::Match($text, "(?m)^\`$Version\s*=\s*'([0-9.]+)'")
    if (-not $found.Success) { $script:UpdateText = 'The file from the CRM is not a connector file. Nothing was changed.'; Set-LastError $script:UpdateText; return $false }
    $newVersion = $found.Groups[1].Value
    if (-not $Forced -and -not (Test-Newer $newVersion $Version)) { $script:UpdateText = 'Already the newest version (' + $Version + ').'; return $false }
    if ($text.IndexOf($Key) -lt 0) { $script:UpdateText = 'The file from the CRM has a different key. Nothing was changed.'; Set-LastError $script:UpdateText; return $false }
    # keep this connector's own CRM address
    $text = [regex]::Replace($text, "(?m)^\`$CrmUrl\s*=\s*'[^']*'", { param($m) "`$CrmUrl    = '" + $CrmUrl + "'" })
    $errors = $null
    [void][System.Management.Automation.PSParser]::Tokenize($text, [ref]$errors)
    if ($errors -and $errors.Count) { $script:UpdateText = 'The file from the CRM did not read cleanly. Nothing was changed.'; Set-LastError $script:UpdateText; return $false }
    $tmp = $Installed + '.new'
    [IO.File]::WriteAllText($tmp, $text, $utf8)
    if (Test-Path $Installed) { Copy-Item -Force $Installed ($Installed + '.old') }
    Move-Item -Force $tmp $Installed
    $script:UpdateText = 'Updated from ' + $Version + ' to ' + $newVersion + '. Restarting.'
    Write-Log $script:UpdateText
    return $true
  } catch {
    $script:UpdateText = 'Could not update: ' + $_.Exception.GetBaseException().Message
    Set-LastError $script:UpdateText
    return $false
  }
}

# Older installs started again only every 5 minutes; move them to every minute (best effort, the user owns the task).
function Update-KeepAlive {
  try {
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction Stop
    $changed = $false
    foreach ($t in $task.Triggers) {
      if ($t.Repetition -and $t.Repetition.Interval -and $t.Repetition.Interval -ne 'PT1M') { $t.Repetition.Interval = 'PT1M'; $changed = $true }
    }
    if ($changed) { Set-ScheduledTask -InputObject $task -ErrorAction Stop | Out-Null; Write-Log 'Windows now starts the connector again within a minute if it stops.' }
  } catch { }
}

# ------------------------------------------------------------------ commands from the CRM's Connector controls

function Get-CheckText {
  Update-TallyState $true
  $mode = 'read-only (Tally to CRM)'
  if (-not $script:ReadOnly) { $mode = '2-way' }
  $t = 'Connector ' + $Version + ' on ' + $env:COMPUTERNAME + ' (' + $env:USERNAME + '), ' + $mode + '. '
  if ($script:TallyUp) {
    $t += 'Tally answers on port ' + $TallyPort + '. '
    if ($script:Company) { $t += 'Company open: ' + $script:Company + '.' } else { $t += 'No company is open in Tally.' }
  } elseif (Test-TallyRunning) {
    $t += 'Tally is open but does not answer on port ' + $TallyPort + '. In TallyPrime: F1 Help > Settings > Connectivity, set "TallyPrime acts as" to Both, port ' + $TallyPort + '.'
  } else {
    $t += 'Tally is not running.'
  }
  return $t
}

function Invoke-ConnectorCommand($Cmd) {
  $id = [string]$Cmd.id
  switch ([string]$Cmd.type) {
    'check' { Add-Answer $id $true (Get-CheckText) }
    'start_tally' {
      $text = Start-Tally 'asked from the CRM'
      Add-Answer $id (-not ($text -like 'Could not*' -or $text -like 'Tally was not found*')) $text
      $script:TallyCheckedAt = [datetime]::MinValue
    }
    'restart' { Add-Answer $id $true 'Restarting. Back within a minute.'; Restart-Connector 'asked from the CRM' }
    'update' {
      if (Update-Connector $true) { Add-Answer $id $true $script:UpdateText; Restart-Connector 'updated' }
      else { Add-Answer $id ($script:UpdateText -like 'Already*') $script:UpdateText }
    }
    'apply_direction' {
      if ($script:ReadOnly) { Add-Answer $id $true 'This connector is now read-only: it refuses anything that would write to Tally.' }
      else { Add-Answer $id $true 'This connector is now 2-way: the CRM can send records to Tally.' }
    }
    default { Add-Answer $id $false ('This connector (' + $Version + ') does not know the command ' + [string]$Cmd.type + '. Use Update connector.') }
  }
}

# ------------------------------------------------------------------ main loop: never ends on an error

Write-Log ("Connector " + $Version + " started on " + $env:COMPUTERNAME + ", CRM " + $CrmUrl)
Read-Answers
Update-KeepAlive
$wait = 0
$fails = 0
while ($true) {
  try {
    if ($wait -gt 0) { Start-Sleep -Seconds $wait }
    Update-TallyState $false
    Watch-Tally
    $resp = Invoke-Poll
    $text = $resp.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $code = [int]$resp.StatusCode
    if ($code -eq 401) { Set-LastError 'The CRM refused this connector key. Set up the connector again from the Tally page.'; $wait = 300; continue }
    if ($code -ne 200) { $fails++; $wait = [Math]::Min(60, 5 * $fails); Set-LastError ("The CRM answered HTTP " + $code); continue }
    $fails = 0
    $msg = $text | ConvertFrom-Json
    Use-CrmSettings $msg
    if ($msg.commands) { foreach ($c in @($msg.commands)) { Invoke-ConnectorCommand $c } }
    if ($msg.action -eq 'job') {
      $next = $msg
      while ($next -and $next.action -eq 'job') { $next = Invoke-Job $next }
      $wait = 0
    } else {
      $wait = [int]$msg.wait
      if ($script:Answers.Count) { $wait = 0 }
      # a newer connector on the CRM: update, at most once an hour if it does not work
      if ($msg.latestVersion -and (Test-Newer ([string]$msg.latestVersion) $Version) -and ((Get-Date) - $script:LastUpdateTry).TotalMinutes -ge 60) {
        if (Update-Connector $false) { Restart-Connector 'updated' }
      }
    }
  } catch {
    $fails++
    $wait = [Math]::Min(60, 5 * $fails)
    try { Set-LastError ("Cannot reach the CRM: " + $_.Exception.GetBaseException().Message) } catch { }
  }
}

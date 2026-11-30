# Gives Calm TV on a TV your Home Assistant address and a long-lived access token, so it connects
# without typing a password on Home Assistant's sign-in page with the remote.
#
# Create the token in Home Assistant: your profile -> Security -> Long-lived access tokens.
# Use one token per TV, so you can delete it in Home Assistant when the TV goes.
#
# The token is asked for hidden, checked with Home Assistant, and sent straight to the app over adb
# (HaSetupReceiver, which only the adb shell may call). It's never saved on this computer or in the
# project.
#
#   powershell -ExecutionPolicy Bypass -File scripts\ha-token.ps1 -Device 192.168.1.30:5555 -Url http://192.168.1.20:8123
#   ... -Forget    forgets the token on the TV (back to the sign-in page)

param(
    [Parameter(Mandatory = $true)][string]$Device,
    [string]$Url = "",
    [switch]$Forget
)

$ErrorActionPreference = "Stop"
$receiver = "io.github.neocarlos.hacalmtv/.HaSetupReceiver"
$activity = "io.github.neocarlos.hacalmtv/.MainActivity"

adb connect $Device | Out-Null

if ($Forget) {
    $out = adb -s $Device shell am broadcast -n $receiver --es token '""'
    if (($out -join "`n") -match 'data="OK"') { Write-Host "Token on the TV forgotten." } else { $out; exit 1 }
    exit 0
}

if (-not $Url) { Write-Host "Give -Url, e.g. -Url http://192.168.1.20:8123"; exit 1 }
$Url = $Url.TrimEnd('/')

$secure = Read-Host "Long-lived access token (Home Assistant: profile -> Security)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }

if (-not $token) { Write-Host "No token given."; exit 1 }
# A token is a JWT: letters, digits, dot, dash and underscore. Anything else would break the adb command.
if ($token -notmatch '^[A-Za-z0-9._-]+$') { Write-Host "That doesn't look like a token."; exit 1 }

try {
    Invoke-RestMethod -Uri "$Url/api/" -Headers @{ Authorization = "Bearer $token" } -TimeoutSec 5 | Out-Null
    Write-Host "Home Assistant accepts the token."
} catch {
    Write-Host "Home Assistant didn't accept the token: $($_.Exception.Message)"
    exit 1
}

try {
    $out = adb -s $Device shell am broadcast -n $receiver --es url "$Url" --es token "$token"
} finally {
    $token = $null
}

if (($out -join "`n") -notmatch 'data="OK"') {
    Write-Host "The TV didn't take it:"
    $out | Where-Object { $_ -notmatch 'token' } | ForEach-Object { Write-Host "  $_" }
    exit 1
}

# Restarts Calm TV so the page starts over with the address and token. (Handing haUrl to the
# running app isn't enough on Fire OS: it doesn't always reach the open page.)
adb -s $Device shell am force-stop io.github.neocarlos.hacalmtv | Out-Null
adb -s $Device shell am start -n $activity | Out-Null
Write-Host "Done: Calm TV on the TV connects with the token now."

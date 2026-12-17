# The one-time code of SimplySign (RFC 6238), from the full otpauth text that Certum gives:
#   otpauth://totp/<label>?secret=<Base32>&algorithm=SHA256&digits=6&period=30
# The text names its own algorithm, so this file guesses none. Functions only: login.ps1 loads this file.
# No message here holds a part of the text.

function ConvertFrom-Base32([string]$Text) {
  $letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  $bytes = New-Object 'System.Collections.Generic.List[byte]'
  $bits = 0
  $value = 0
  foreach ($letter in ($Text.ToUpperInvariant() -replace '[\s=-]', '').ToCharArray()) {
    $at = $letters.IndexOf($letter)
    if ($at -lt 0) { throw 'simplysign: the secret of the otpauth text is not Base32.' }
    $value = (($value -shl 5) -bor $at) -band 0xFFF
    $bits += 5
    if ($bits -ge 8) {
      $bits -= 8
      $bytes.Add([byte](($value -shr $bits) -band 0xFF))
    }
  }
  return , $bytes.ToArray()
}

function Read-OtpAuth([string]$Text) {
  if ($Text.Trim() -notmatch '^otpauth://totp/[^?]*\?(.+)$') { throw 'simplysign: the secret is not a full otpauth text (otpauth://totp/...).' }
  $fields = @{}
  foreach ($pair in $Matches[1].Split('&')) {
    $name, $value = $pair.Split('=', 2)
    $fields[$name.ToLowerInvariant()] = [Uri]::UnescapeDataString([string]$value)
  }
  foreach ($name in 'secret', 'algorithm') {
    if ([string]::IsNullOrWhiteSpace($fields[$name])) { throw "simplysign: the otpauth text has no $name." }
  }
  $algorithm = $fields['algorithm'].ToUpperInvariant() -replace '-', ''
  if ('SHA1', 'SHA256', 'SHA512' -notcontains $algorithm) { throw 'simplysign: the algorithm of the otpauth text is not SHA1, SHA256 or SHA512.' }
  $digits = if ($fields['digits']) { $fields['digits'] } else { '6' }
  $period = if ($fields['period']) { $fields['period'] } else { '30' }
  if ($digits -notmatch '^[6-8]$' -or $period -notmatch '^[1-9]\d{0,2}$') { throw 'simplysign: the digits or the period of the otpauth text are not valid.' }
  $key = ConvertFrom-Base32 $fields['secret']
  if ($key.Length -eq 0) { throw 'simplysign: the secret of the otpauth text is not Base32.' }
  return @{ Key = $key; Algorithm = $algorithm; Digits = [int]$digits; Period = [int]$period }
}

function Get-OtpCode([hashtable]$Otp, [long]$UnixSeconds) {
  $counter = [BitConverter]::GetBytes([long][Math]::Floor($UnixSeconds / $Otp.Period))
  if ([BitConverter]::IsLittleEndian) { [Array]::Reverse($counter) }
  $hmac = switch ($Otp.Algorithm) {
    'SHA1' { New-Object System.Security.Cryptography.HMACSHA1 (, $Otp.Key) }
    'SHA256' { New-Object System.Security.Cryptography.HMACSHA256 (, $Otp.Key) }
    'SHA512' { New-Object System.Security.Cryptography.HMACSHA512 (, $Otp.Key) }
  }
  $hash = $hmac.ComputeHash($counter)
  $hmac.Dispose()
  $at = $hash[$hash.Length - 1] -band 0x0F
  $number = (([int]$hash[$at] -band 0x7F) -shl 24) -bor ([int]$hash[$at + 1] -shl 16) -bor ([int]$hash[$at + 2] -shl 8) -bor [int]$hash[$at + 3]
  return ([long]$number % [long][Math]::Pow(10, $Otp.Digits)).ToString("D$($Otp.Digits)")
}

# SendKeys reads + ^ % ~ ( ) { } [ ] as commands: each one goes between braces.
function ConvertTo-SendKeys([string]$Text) {
  return $Text -replace '([+^%~(){}\[\]])', '{$1}'
}

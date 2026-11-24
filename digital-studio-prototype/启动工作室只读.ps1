$ErrorActionPreference = 'Stop'
$secureToken = Read-Host -AsSecureString '请输入 Replit 工作室专用只读令牌（输入不显示，不要粘贴到聊天）'
$tokenPtr = [IntPtr]::Zero
try {
  $tokenPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
  $env:STUDIO_READ_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPtr)
  if (-not $env:STUDIO_READ_TOKEN.StartsWith('sr_')) { throw '需要工作室专用 sr_ 只读令牌。' }
  Set-Location -LiteralPath $PSScriptRoot
  node .\studio-server.cjs
} finally {
  Remove-Item Env:STUDIO_READ_TOKEN -ErrorAction SilentlyContinue
  if ($tokenPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPtr) }
  $secureToken.Dispose()
}

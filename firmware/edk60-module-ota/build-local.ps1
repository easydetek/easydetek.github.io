# 在已安装交接单指定 ESP-IDF 的 Windows 主机运行；不枚举串口。
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Out,
    [string]$IdfPath = 'C:\esp\v6.1\esp-idf',
    [string]$ToolsPath = 'C:\Espressif',
    [string]$PythonEnv = 'C:\Espressif\tools\python\v6.1\venv'
)
$ErrorActionPreference = 'Stop'
$env:IDF_PATH = (Resolve-Path $IdfPath).Path
$env:IDF_TOOLS_PATH = (Resolve-Path $ToolsPath).Path
$env:IDF_PYTHON_ENV_PATH = (Resolve-Path $PythonEnv).Path
$python = Join-Path $env:IDF_PYTHON_ENV_PATH 'Scripts/python.exe'
$env:PATH = "$(Split-Path $python);$env:PATH"
$export = & $python "$env:IDF_PATH/tools/idf_tools.py" export --format key-value
if ($LASTEXITCODE -ne 0) { throw '无法激活 ESP-IDF 工具环境' }
foreach ($line in $export) {
    if ($line -match '^([A-Z_][A-Z_0-9]*)=(.*)$') {
        $key, $value = $Matches[1], $Matches[2]
        if ($key -eq 'PATH') { $value = $value.Replace('%PATH%', $env:PATH) }
        Set-Item -Path "Env:$key" -Value $value
    }
}
$env:PYTHONUTF8 = '1'
& $python "$PSScriptRoot/build_candidate.py" --out $Out
exit $LASTEXITCODE

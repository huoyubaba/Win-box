// scripts/portable-script.mjs
// 生成单文件绿色便携版 NSIS 脚本。
// 行为契约：
//   - 单文件便携版启动时解包至临时隔离目录（$PLUGINSDIR，进程退出时自动销毁）；
//   - 设置 PORTABLE_EXECUTABLE_DIR 为便携 exe 所在目录 ($EXEDIR)；
//   - 应用程序产生的所有配置、记录与数据严格写入便携 exe 同级的 data/ 目录，不污染系统；
//   - 自动赋予 AppContainer S-1-15-2-1 权限，保证沙箱子进程顺利运行。

export function buildPortableScript({ appDir, outFile, version, icon }) {
  const normalizedAppDir = appDir.replaceAll('/', '\\');
  const normalizedOutFile = outFile.replaceAll('/', '\\');
  const normalizedIcon = icon.replaceAll('/', '\\');

  return `!define PRODUCT_NAME "Win-Box"
!define PRODUCT_VERSION "${version}"

Unicode True
RequestExecutionLevel user
SilentInstall silent
AutoCloseWindow true
ShowInstDetails nevershow

SetCompressor /SOLID lzma

OutFile "${normalizedOutFile}"
Icon "${normalizedIcon}"

Section "Main"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\\app"

  ; 打包全部应用文件，排除本地已有运行时数据
  File /r /x "data" /x "*.log" /x "*.tmp" "${normalizedAppDir}\\*.*"

  ; 确保子进程沙箱拥有访问权
  ExecWait 'icacls "$PLUGINSDIR\\app" /grant "*S-1-15-2-1:(OI)(CI)(RX)" /T /Q'

  ; 设置环境变量将数据目录定向至便携 exe 同级的 data/
  System::Call 'kernel32::SetEnvironmentVariableW(w "PORTABLE_EXECUTABLE_DIR", w "$EXEDIR")'

  ; 启动主程序并等待其退出
  ExecWait '"$PLUGINSDIR\\app\\Win-Box.exe"'
SectionEnd
`;
}

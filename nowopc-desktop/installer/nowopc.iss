; NOWOPC Windows installer — Inno Setup 6.7
; Branded wizard, per-user install, no admin prompt.
#define MyAppName "NOWOPC"
#define MyAppVersion "1.4.0"
#define MyAppPublisher "NOWOPC"
#define MyAppExeName "NOWOPC.exe"

[Setup]
AppId={{7F2B5F7E-6F5B-4C1A-9D5A-2B8E9A3C4D17}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppCopyright=Copyright © 2026 NOWOPC
DefaultDirName={localappdata}\Programs\NOWOPC
DefaultGroupName=NOWOPC
DisableProgramGroupPage=yes
DisableWelcomePage=no
DisableReadyPage=no
DisableFinishedPage=no
AllowNoIcons=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=NOWOPC-Setup-{#MyAppVersion}
SetupIconFile=..\build\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
WizardStyle=modern windows11 hidebevels
WizardImageFile=assets\wizard-image.bmp
WizardSmallImageFile=assets\wizard-small-image.bmp
WizardImageStretch=yes
WizardImageBackColor=#0B2E8A
WizardSmallImageBackColor=#F4F7FB
Compression=lzma2/max
SolidCompression=yes
LZMAUseSeparateProcess=yes
SetupLogging=yes
CloseApplications=yes
RestartApplications=no
UsePreviousAppDir=yes
UsePreviousGroup=yes
UsePreviousSetupType=yes
; 不再沿用上次的任务勾选，升级时「桌面快捷方式」等选项重新按默认值出现。
UsePreviousTasks=no
VersionInfoVersion=1.4.0.0
VersionInfoCompany=NOWOPC
VersionInfoDescription=NOWOPC 私人经营工作台 · 安装程序
VersionInfoProductName=NOWOPC
VersionInfoProductVersion=1.4.0

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式（推荐）"; GroupDescription: "快捷方式："
Name: "startmenuicon"; Description: "添加到开始菜单"; GroupDescription: "快捷方式："
Name: "startup"; Description: "开机自动启动 NOWOPC（登录 Windows 后自动打开）"; GroupDescription: "启动方式："; Flags: unchecked
Name: "launchapp"; Description: "安装完成后立即启动 NOWOPC"; GroupDescription: "启动方式："

[InstallDelete]
; 兼容旧的 electron-builder NSIS 版本：先移除旧卸载器，避免出现两个卸载入口。
Type: files; Name: "{app}\Uninstall NOWOPC.exe"
Type: files; Name: "{app}\uninstallerIcon.ico"

[Files]
Source: "..\dist\win-unpacked\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\NOWOPC"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: startmenuicon
Name: "{autoprograms}\卸载 NOWOPC"; Filename: "{uninstallexe}"; Tasks: startmenuicon
Name: "{autodesktop}\NOWOPC"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "NOWOPC"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Tasks: startup

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "启动 NOWOPC"; Flags: nowait postinstall skipifsilent; Tasks: launchapp

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Messages]
chinesesimplified.SetupAppTitle=NOWOPC 安装程序
chinesesimplified.SetupWindowTitle=NOWOPC 安装程序
chinesesimplified.WelcomeLabel1=安装 NOWOPC
chinesesimplified.WelcomeLabel2=一张只给自己用的经营桌面。%n%n安装完成后，首次启动会要求设置本机访问密码；项目、渠道、客户、资产与收入数据只写入这台电脑。
chinesesimplified.SelectDirLabel3=NOWOPC 将安装到下面的文件夹。建议保留默认位置，升级时会沿用同一目录。
chinesesimplified.SelectTasksLabel2=选择要创建的内容与启动方式。桌面快捷方式建议保留，开机自动启动可以之后再改。
chinesesimplified.FinishedHeadingLabel=NOWOPC 已就绪
chinesesimplified.FinishedLabel=安装完成。首次启动会要求设置本机访问密码，之后每次打开都需要输入。%n%n本机数据目录沿用原来的 adsopc 目录，不会因升级而清空。
chinesesimplified.ClickFinish=点击“完成”启动 NOWOPC。

[CustomMessages]
chinesesimplified.CreateDesktopIcon=创建桌面快捷方式
chinesesimplified.AdditionalIcons=快捷方式：
chinesesimplified.LaunchProgram=启动 NOWOPC

[Code]
const
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';

procedure CurStepChanged(CurStep: TSetupStep);
var
  UninstallKey: string;
  DisplayName: string;
  Publisher: string;
  UninstallString: string;
begin
  if CurStep = ssPostInstall then
  begin
    // 旧 NSIS 版本的卸载项固定 GUID；只在确认是 NOWOPC 旧版时移除。
    UninstallKey := 'Software\Microsoft\Windows\CurrentVersion\Uninstall\8156b0e1-e58e-59dc-8b2b-a3cd8fd28f4f';
    if RegQueryStringValue(HKCU, UninstallKey, 'DisplayName', DisplayName) and
       RegQueryStringValue(HKCU, UninstallKey, 'Publisher', Publisher) and
       RegQueryStringValue(HKCU, UninstallKey, 'UninstallString', UninstallString) then
    begin
      if (Pos('NOWOPC', DisplayName) = 1) and
         (Publisher = 'NOWOPC') and
         (Pos(ExpandConstant('{app}') + '\Uninstall NOWOPC.exe', UninstallString) > 0) then
        RegDeleteKeyIncludingSubkeys(HKCU, UninstallKey);
    end;

    // 升级时没有勾选开机自启，就清掉旧的自启动项，避免行为与选项不一致。
    if not WizardIsTaskSelected('startup') then
      RegDeleteValue(HKCU, RunKey, 'NOWOPC');
  end;
end;


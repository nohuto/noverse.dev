---
slug: 'docs/win-config/system/disable-hung-screen'
title: 'Hung Screen'
description: 'System option documentation from win-config.'
editUrl: false
sidebar:
  order: 27
---

Causes hung apps to get automatically get terminated, making the 'Hung program' screen to not show up. It's recommended to leave the timeouts at their default, see 'Windows Internals' section below for more details on each value.

<img src="https://raw.githubusercontent.com/nohuto/win-config/main/system/images/hung-program.png" alt="" width="682" height="532" decoding="async">

### Registry Values

Windows Internals says that the default of `WaitToKillServiceTimeout` is `20000` ("*The SCM's timeout value in milliseconds resides in the HKLM\SYSTEM\CurrentControlSet\Control\WaitToKillServiceTimeout registry value, and it defaults to 20 seconds.*"), while the value exists by default on W11 with the data of `5000`, when looking at the win32kbase driver it also shows a default of `5000`.

```c
"HKLM\\SYSTEM\\CurrentControlSet\\Control";
    "WaitToKillServiceTimeout" = 5000; // REG_SZ (ms), SCM timeout used by CSRSS while the SCM notifies services and waits for service cleanup

"HKCU\\Control Panel\\Desktop";
    "WaitToKillTimeout" = 5000; // REG_SZ (ms), time CSRSS waits for a console control handler/process to exit before showing the hung program screen
    "HungAppTimeout" = 5000; // REG_SZ (ms), time CSRSS waits for a GUI thread/process to exit after shutdown messages before seeing it as hung
    "AutoEndTasks" = 0; // REG_SZ,  1 disables the 'Hung program' screen
```

```c
// xxxUpdatePerUserSystemParameters (win32kfull, 23H2)

v266 = gdwHungAppTimeout;
v270 = &gdwWaitToKillTimeout;
v259 = 4;
v263 = 4;
v267 = 4;
v274 = &v109;
v256 = 200LL;
v257 = 0;
v260 = 618LL;
v261 = 0;
v264 = 621LL; // HungAppTimeout
v265 = 5000; // default
v268 = 622LL; // WaitToKillTimeout
v269 = 5000; // default
```

## [Windows Internals](https://github.com/nohuto/Windows-Books/releases/download/7th-Edition/Windows-Internals-E7-P2.pdf)

<img src="https://raw.githubusercontent.com/nohuto/win-config/main/system/images/shutdown1.png" alt="" width="1711" height="1054" loading="lazy" decoding="async">
<img src="https://raw.githubusercontent.com/nohuto/win-config/main/system/images/shutdown2.png" alt="" width="1781" height="1095" loading="lazy" decoding="async">
<img src="https://raw.githubusercontent.com/nohuto/win-config/main/system/images/shutdown3.png" alt="" width="1781" height="1092" loading="lazy" decoding="async">

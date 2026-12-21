---
slug: 'docs/win-config/visibility/corner-radius'
title: 'Corner Radius'
description: 'Visibility option documentation from win-config.'
editUrl: false
sidebar:
  order: 3
---

Uses [dwm-radius](https://github.com/nohuto/dwm-radius), inspired by [Win11DisableRoundedCorners](https://github.com/valinet/Win11DisableRoundedCorners). 

### 0px

<img src="https://raw.githubusercontent.com/nohuto/dwm-radius/main/assets/0px.png" alt="" width="1047" height="557" decoding="async">

### 2px

<img src="https://raw.githubusercontent.com/nohuto/dwm-radius/main/assets/2px.png" alt="" width="733" height="423" loading="lazy" decoding="async">

### 8px (default)

<img src="https://raw.githubusercontent.com/nohuto/dwm-radius/main/assets/8px-default.png" alt="" width="734" height="420" loading="lazy" decoding="async">

### 16px

<img src="https://raw.githubusercontent.com/nohuto/dwm-radius/main/assets/16px.png" alt="" width="737" height="421" loading="lazy" decoding="async">

### 32px

<img src="https://raw.githubusercontent.com/nohuto/dwm-radius/main/assets/32px.png" alt="" width="741" height="427" loading="lazy" decoding="async">

### 64px (max)

<img src="https://raw.githubusercontent.com/nohuto/dwm-radius/main/assets/64px.png" alt="" width="1065" height="555" loading="lazy" decoding="async">

## [`GetEffectiveCornerStyle`](https://github.com/nohuto/pseudocode/blob/main/11-25H2/uDWM.dll/CTopLevelWindow.GetEffectiveCornerStyle.c)

```c
// CTopLevelWindow::GetEffectiveCornerStyle (uDWM, 25H2)

/*
 * XREFs of ?GetEffectiveCornerStyle@CTopLevelWindow@@AEAA?AW4CORNER_STYLE@@XZ
 * Callers:
 *     ?GetRadiusFromCornerStyle@CTopLevelWindow@@AEAAMXZ
 *     ?GetShadowStyle@CTopLevelWindow@@AEAA?AW4ShadowStyle@CWindowBorder@@XZ
 * Callees:
 *     ?HasRenderedBorder@CTopLevelWindow@@SA_NI@Z
 *     ?HasThinRenderedBorder@CTopLevelWindow@@SA_NI@Z
 *     ?ReportUsage@?$FeatureImpl@U__WilFeatureTraits_Feature_RAIL_ServerWindowRounding@@@details@wil@@QEAAX_NW4ReportingKind@3@_K@Z
 */

  result = *(unsigned int *)(*(_QWORD *)(a1 + 712) + 184LL); // style set by app, 0 = none
  if ( !(_DWORD)result )
  {
    if ( CTopLevelWindow::HasThinRenderedBorder(*(_DWORD *)(a1 + 584)) )
    {
      return 3LL; // small rounded
    }
    else
    {
      return (unsigned int)CTopLevelWindow::HasRenderedBorder(v6) + 1; // 2 = rounded, 1 = angular
    }
  }
  return result;
```

### [`GetRadiusFromCornerStyle`](https://github.com/nohuto/pseudocode/blob/main/11-25H2/uDWM.dll/CTopLevelWindow.GetRadiusFromCornerStyle.c)

Its callers are [`GetRadiusFromCornerStyle`](https://github.com/nohuto/pseudocode/blob/main/11-25H2/uDWM.dll/CTopLevelWindow.GetRadiusFromCornerStyle.c) & [`GetShadowStyle`](https://github.com/nohuto/pseudocode/blob/main/11-25H2/uDWM.dll/CTopLevelWindow.GetShadowStyle.c):

```c
/*
 * XREFs of ?GetRadiusFromCornerStyle@CTopLevelWindow@@AEAAMXZ @ 0x18000F9FC
 * Callers:
 *     ?GetFloatCornerRadiusForCurrentStyle@CTopLevelWindow@@AEAAMXZ @ 0x18000F534 (-GetFloatCornerRadiusForCurrentStyle@CTopLevelWindow@@AEAAMXZ.c)
 *     ?GetDpiAdjustedFloatCornerRadius@CTopLevelWindow@@QEAAMXZ @ 0x18007DC28 (-GetDpiAdjustedFloatCornerRadius@CTopLevelWindow@@QEAAMXZ.c)
 * Callees:
 *     ?GetEffectiveCornerStyle@CTopLevelWindow@@AEAA?AW4CORNER_STYLE@@XZ @ 0x18000F8BC (-GetEffectiveCornerStyle@CTopLevelWindow@@AEAA-AW4CORNER_STYLE@@XZ.c)
 */

float __fastcall CTopLevelWindow::GetRadiusFromCornerStyle(CTopLevelWindow *this, __int64 a2)
{
  float v2; // xmm6_4
  int v3; // eax
  int v4; // eax

  v2 = 0.0;
  v3 = CTopLevelWindow::GetEffectiveCornerStyle((__int64)this, a2) - 2;
  if ( !v3 )
    return FLOAT_8_0; // 2 = rounded
  v4 = v3 - 1;
  if ( !v4 )
    return FLOAT_4_0; // 3 = small rounded
  if ( v4 == 1 )
    return FLOAT_8_0; // 4 = rounded (8 px)
  return v2; // every other style = angular
}
```

## Patch

The radius is from two float constants in `GetRadiusFromCornerStyle`, `8.0` for the styles `2` & `4`, `4.0` for the small style `3`. They're DIPs, [`GetDpiAdjustedFloatCornerRadius`](https://github.com/nohuto/pseudocode/blob/main/11-25H2/uDWM.dll/CTopLevelWindow.GetDpiAdjustedFloatCornerRadius.c) multiplies them by the `windows DPI/96`, both are loaded with a RIP relative `movss`:

```c
// CTopLevelWindow::GetRadiusFromCornerStyle (uDWM, 25H2)

2ac36  f3 0f 10 35 aa f5 0d 00        movss   xmm6, cs:__real@41000000 // 8.0, styles 2 & 4
2ac40  f3 0f 10 35 f8 f5 0d 00        movss   xmm6, cs:__real@40800000 // 4.0, style 3
```

`dwm-radius` only patches the last 4 bytes of these instructions, the offset to the constant, so they load the floats it writes into the zero filled rest of the last `.text` page.

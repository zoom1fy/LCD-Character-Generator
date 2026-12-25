; Полная очистка данных приложения при удалении.
; При обновлении (/UPDATE) данные пользователя сохраняются.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    SetShellVarContext current
    ; Данные WebView2 (localStorage) лежат в %LOCALAPPDATA%\<identifier>
    RmDir /r "$LOCALAPPDATA\io.github.zoom1fy.lcd-character-generator"
    ; На случай, если приложение когда-либо писало в Roaming AppData
    RmDir /r "$APPDATA\io.github.zoom1fy.lcd-character-generator"
    ; Убираем сохранённый путь установки и язык инсталлятора,
    ; чтобы следующая установка не подхватила старый путь
    DeleteRegKey HKCU "Software\github\LCD Character Generator"
    DeleteRegKey /ifempty HKCU "Software\github"
    DeleteRegKey HKLM "Software\github\LCD Character Generator"
    DeleteRegKey /ifempty HKLM "Software\github"
  ${EndIf}
!macroend

# 0048 A language choice for the web dashboard

The web dashboard offers English, Simplified Chinese, and the browser preference.
A signed-out visitor sees the best supported language in the Accept-Language header.
An explicit choice saved in Settings follows the signed-in user. In the demo it stays in the settings cookie.

Resolve the language once per request. Use it for the page language, server-rendered labels, date and duration formatting, and interactive controls.
Pass the resolved language to the client so the first render agrees with the server.
Keep English as the fallback for missing messages and unsupported languages.

Keys for badges, settings, vehicle states and routes stay stable across languages.
Use the existing number, unit, currency, time zone and date preferences.
Keep API responses for the native apps in their existing format.

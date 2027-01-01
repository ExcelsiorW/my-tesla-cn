# 0054: Language on the native app

## Decision

The iOS and Android app offers English and Simplified Chinese on Connect and in Settings. It starts in English and stores the choice on the phone, independently of the account's web language. The server's unit, date order, time zone and other account settings remain shared. Names, addresses, software versions, identifiers and other user data are not translated.

The app sends `X-My-Tesla-Language: en` or `zh-CN` on JSON requests. The app API defaults missing and unsupported values to English so existing clients and the web language preference retain their behavior. Builders translate their own messages and place private data in placeholders. Phone-language caches are isolated. Both languages share the car list. A language switch refetches translated data and does not treat a response in the other language as current. Settings mutations invalidate the other language's copies.

Each push registration may store a phone language. Older registrations without it use English. The server constructs notification titles and bodies per registration from templates and passes private names and version strings through unchanged. A refresh updates the registration after a phone changes language. The app serializes registration, choice storage and sign-out operations. It preserves the existing token and session rules. The Android channel names follow the selected language. iOS camera permission strings follow the system language through localized native resources and require a rebuilt client.

## Reason

The app needs to work before pairing and while offline, without changing another person's web display. A phone-local choice and explicit request header make the language deterministic across connections, cached screens, server-generated text and alerts. Defaulting to English preserves existing API consumers. Explicit templates avoid mistaking a car or a place named like an interface label for translatable copy.

## Validation

Tests cover language parsing, interpolation, English defaults, cache isolation, settings, spoken units, private names, alert registration and delivery in both languages, and serialized alert updates. Device verification remains necessary for line wrapping, screen readers, system permission dialogs and alert channels on iOS and Android.

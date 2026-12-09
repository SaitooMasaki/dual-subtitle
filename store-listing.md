# Chrome Web Store 掲載文

## Extension name
DualSubtitle – Bilingual YouTube Subtitles

## Short description (132文字以内)
See a real-time translation below every YouTube subtitle. Japanese is free; Pro adds 11 more languages. No account needed.

## Detailed description
DualSubtitle instantly shows a Japanese translation beneath YouTube's English subtitles — so you can follow along in both languages without pausing or switching tabs.

**How it works**
1. Open any YouTube video that has English subtitles
2. Turn on subtitles in YouTube's settings
3. The Japanese translation appears automatically below each subtitle line

**Features**
- Real-time translation powered by Google Translate
- Smart caching: repeated subtitles display instantly with zero delay
- Simple ON/OFF toggle from the extension popup
- Works in fullscreen mode
- No account or sign-up, no analytics or tracking

**DualSubtitle Pro (monthly subscription)**
- Translate into 12 languages: Japanese, English, Chinese (Simplified), Korean, Spanish, French, German, Portuguese, Russian, Vietnamese, Indonesian, Thai
- Get Pro from the "Upgrade to Pro" button in the popup. After checkout (secure payment by Stripe), your license key is shown on screen and emailed to you — paste it into the popup under "License Key" and click "Activate".
- Use one key in up to 3 browsers. Cancel anytime from "Manage subscription" in the popup.

**Who is it for?**
- Japanese learners studying with English YouTube content
- English speakers who want to understand Japanese alongside English
- Anyone who wants to absorb a language naturally through video

## Category
Education

## Language
English

## Screenshots (撮影ガイド)
- YouTubeの動画を再生中、英語字幕＋日本語訳が両方表示されている状態
- ウィンドウサイズ: 1280×800 推奨
- 最低1枚、最大5枚

## Privacy policy URL
https://saitoomasaki.github.io/dual-subtitle/privacy-policy.html

## 権限の説明（「プライバシーへの取り組み」タブ）

| Permission | Justification |
|---|---|
| `storage` | Required to save the user's ON/OFF setting, translation language and Pro license key locally |
| `tabs` | Required to apply popup changes (ON/OFF, language) to the active YouTube tab immediately |
| `alarms` | Required to re-check the Pro license status about once a day (so canceled subscriptions return to the free plan) |
| `host_permissions: www.youtube.com` | Required to read YouTube subtitles and display the translation on video pages |
| `host_permissions: translate.googleapis.com` | Required to translate subtitle text with Google Translate |

- 単一用途: YouTube の字幕をリアルタイムに翻訳して字幕の下に表示する
- リモートコード: 使用しない
- データ使用: 「認証情報」（ライセンスキー）を Pro の認証のためにのみ使用。販売・譲渡・用途外利用なし

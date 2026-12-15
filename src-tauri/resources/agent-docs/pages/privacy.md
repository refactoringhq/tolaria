# Tolaria Privacy Policy

Source: privacy.md
URL: /privacy

# Tolaria Privacy Policy

Last updated: 15 December 2026

This policy covers the Tolaria mobile app for Android (package `md.tolaria.mobile`). Tolaria is a free, open source app made by Luca Rossi.

## The short version

Tolaria does not collect your notes. We run no servers that receive your notes, and Tolaria has no accounts or advertising. If you choose to turn them on, the app sends anonymous usage analytics to PostHog and anonymous crash reports to Sentry. Both are optional and off by default.

## Your notes

Tolaria stores your notes as Markdown files on your device. They stay there unless you choose to sync them.

If you connect a GitHub account, the app sends your notes to your own GitHub repository and fetches them from it. This is a direct exchange between your device and GitHub. We never see it. GitHub handles that data under [GitHub's privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## GitHub sign-in

The app uses GitHub's device code flow. Your GitHub access token is kept in Android's secure storage on your device and is only sent to GitHub. We never receive it.

## Analytics and crash reports

The Privacy section in Settings has two switches: **Usage analytics** and **Crash reporting**. Both are off by default, and each one works on its own. While a switch is off, the app sends nothing to that service. Turning a switch off stops sending right away, including reports that are still on their way.

Like any internet request, each service can see your device's IP address when it receives data. Tolaria does not add it to events or reports. Neither service ever receives your note titles, note content, file or folder names, repository names, your GitHub account or token, your name or your email address.

### Usage analytics (PostHog)

When you turn on Usage analytics, the app sends anonymous events to [PostHog](https://posthog.com/privacy), our analytics provider. An event says that something happened, for example that a note was created, a search was opened or the theme was changed. Each event includes:

- The name of the action and, for some actions, a fixed category such as the theme mode or whether a sync succeeded.
- The app version and build number, the release channel (Alpha or Stable) and where the app was installed from (for example Google Play).
- The platform (Android or iOS) and whether the device is a phone or a tablet.
- A random ID that is created when you turn analytics on and discarded when the app restarts or you turn it off. It is not linked to you, your device or your GitHub account.

PostHog builds no profile about you, and we ask it not to look up your location from your IP address.

### Crash reporting (Sentry)

When you turn on Crash reporting, the app sends a report to [Sentry](https://sentry.io/privacy/), our error-tracking provider, when something goes wrong in the app. Each report includes:

- The kind of error, with the generic message "Mobile application error" instead of the original error text.
- The location in Tolaria's own code where the error happened.
- The same app version, release channel, platform and phone or tablet details as above.

Reports never include breadcrumbs (a log of what you did before the error), screenshots, attachments or any text from your notes. On Android, native crashes (crashes outside the app's JavaScript code) are not reported.

## What Tolaria does not do

- It does not show ads and does not use the Android advertising ID.
- It does not track you across apps or websites.
- It does not sell your data, and it shares only the optional analytics and crash reports described above.
- It does not access your location, contacts, camera, microphone or messages.
- It does not check for over-the-air app updates. Updates come from Google Play.

## Your choices

You can turn Usage analytics and Crash reporting on or off at any time in Settings > Privacy. You can disconnect GitHub at any time. Uninstalling the app removes the notes and settings stored on your device. Notes you already pushed to GitHub stay in your repository until you delete them there.

## The Tolaria website

The tolaria.md website uses Google Analytics to count page visits. This does not apply to the mobile app.

## Children

Tolaria is not directed at children under 13 and does not knowingly collect data from them.

## Changes

If this policy changes, we will post the new version on this page and update the date at the top.

## Contact

Questions about privacy: [luca@refactoring.club](mailto:luca@refactoring.club)
# Jateen’s Ledgerbook

A private, iPhone-first INR ledger built with Expo SDK 58, Expo Router and TypeScript. Netlify Functions serve the API and Neon Postgres stores the cloud ledger. The app bundles the two rupee artworks supplied in the Stitch export and loads its fonts from bundled packages.

## Preview in Expo Go

Use Node 24 and install the dependencies with `npm ci`. Sign in on the PC with `npx expo login` and sign in to Expo Go on the iPhone with the same Expo account. Connect both devices to the same Wi-Fi. Run `npm run preview:ios` from this folder and scan the QR with the iPhone Camera.

Select **Open sample ledger** and set a four-digit PIN. The preview uses fictional entries and a PostgreSQL-compatible local database on this PC. It uses HTTP on the local network, so keep personal financial details out of this preview. Keep the terminal open while testing. If the PC has multiple network adapters, set `LEDGERBOOK_LAN_HOST` to its Wi-Fi IPv4 address before starting.

To preview against a deployed staging API instead, set `EXPO_PUBLIC_API_URL` to the Netlify site origin, for example `https://ledgerbook-staging.netlify.app`, before running the same command. For a native app, the API origin is compiled into the bundle.

## Staging and production

1. Use isolated Neon databases and Netlify sites for staging and production. Keep deploy previews away from production credentials.
2. Set `DATABASE_URL_UNPOOLED` for the intended database in the local environment. Run `npm run provision -- --migrate-only`. To provision a private account, set `LEDGERBOOK_USERNAME` to a username or email address and enter a 12–128 character `LEDGERBOOK_PASSWORD` in the local environment before running `npm run provision`. Provisioning accepts one private account per environment.
3. Set the pooled `DATABASE_URL` as a server-side Functions environment variable for the intended Netlify site. Deploy the repo using `netlify.toml`. Confirm `GET /v1/health`, then connect Expo Go using the staging site origin.
4. On staging, verify PIN and first-bank setup, a Food debit with a merchant, credit, transfer, refund and card settlement, category drill-down, edit/delete, CSV and receipt sharing, reconnect/retry, sign-out and fresh sign-in. Verify recovery with a disposable staging account. Complete this pass before using a production ledger.

API sessions use short-lived opaque access tokens and rotating refresh tokens backed by hashed database records. The mobile app uses SecureStore for the refresh token, PIN verifier, retries and app-lock preferences. The PIN unlocks a device session. Username and password authenticate the cloud account.

## Siri Quick Add on iPhone

1. Open the Ledgerbook web app. Go to **Settings → Siri Quick Add**, enter your Ledgerbook password, and create a Shortcut key. Copy it into your private shortcut. The key can add expenses and you can revoke it from the same setting.
2. In **Shortcuts**, create a shortcut named **Log an Expense**. Add **Ask for Input** with type **Text** and the prompt “What did you pay for?” Immediately below it, add a **Text** action and insert the **Provided Input** variable as its entire contents.
3. Add **Get Contents of URL** for `https://jateen-ledgerbook.netlify.app/v1/siri/expense-text`. Choose **POST**, add the `Authorization` header with `Bearer YOUR_SHORTCUT_KEY` as its value, and set **Request Body** to **File**. Select the output of the **Text** action as the File.
4. Add **Speak Text** and use the **Contents of URL** output. Tap Run once and approve the shortcut’s access to dictation and the Ledgerbook URL.

The original `/v1/siri/expense` JSON endpoint still accepts `spoken` and an optional `run` timestamp. Ledgerbook uses the timestamp to return the original confirmation if the same request is retried. Without a timestamp, both endpoints suppress identical requests received within 10 seconds.

Say **“Hey Siri, log an expense”** and give one transaction. For example:

- “27 rupees for snacks” or “450 for Amazon shopping.” Expenses without a named payment method use your active Cash method.
- “Received 45,000 salary into HDFC Savings.” Income uses your default bank when you omit the bank name.
- “Transfer 500 from HDFC Savings to BOI.” Name both banks for a transfer.
- “Got a refund of 99 from Amazon to HDFC CC.” Name the merchant and where the money went.
- “Paid my HDFC CC bill of 2,000 from BOI.” Name the card and the bank that paid the bill.

Ledgerbook uses the previous category for the same merchant when it can, and the matching category or Other for unfamiliar descriptions. The response starts with `Logged` after a successful save and explains what detail is needed when the command is incomplete.

## iPhone Face ID

Expo Go supports Ledgerbook’s PIN. Test Face ID with a signed internal build on an iPhone that already has Face ID enrolled. After linking the project in EAS and registering the device for internal distribution, set the HTTPS API origin as `EXPO_PUBLIC_API_URL` in the EAS preview environment and run `eas build --platform ios --profile preview`. Apple signing requires an authorized signing team.

After first sign-in, set a PIN and choose **Enable Face ID**. Face ID prompts when the app locks, and the PIN remains available if you cancel or Face ID fails.

## Recovery and maintenance

- In Settings, generate one-time recovery codes and save them privately. Generating codes invalidates older unused codes. To reset the cloud password, use **Use a recovery code** on the sign-in screen. Recovery revokes existing cloud sessions. For a forgotten device PIN, choose **Forgot PIN?**, sign in, then choose a new PIN.
- Test database recovery on an isolated Neon branch from a known point in time, or restore a direct-connection `pg_dump` to a separate staging database. Compare account counts, ledger totals and a CSV for a known date range. Keep backup files and database credentials out of the repository.
- Verify with `npm run typecheck`, `npm test`, and `npx expo export --platform ios --output-dir dist-ios`.
- A signed standalone iPhone build, native Face ID, Liquid Glass fidelity, file handling and app-switcher privacy require installed-build device checks. Android device testing is a later phase.

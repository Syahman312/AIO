# AIO

All my web apps in one place: Dashboard, Ledger, Vault, Garage, Flow, Nest, NextRole and Voyage.

Open it at https://syahman312.github.io/AIO/

## How it works
- `index.html` is only a shell. It opens each live app (`../Finance-Tracker/`, `../Vault/` and so on) inside it, so a fix to an app shows up here with no rebuild.
- All the apps are on the same site, so in the same browser they open here with the data and Google links they already have.
- Each app still syncs with its own Google Sheet, through its own script, while it is open here. Nothing about the scripts or Sheets changed.
- The button at the top (bottom left on a PC) shows the sync status of all the apps together, and **Sync** lists each one. An open app's status is read live from its own status pill (`PILL` in `store.js`), the others show what they saved last (`LAST`).
- `theme.css` gives every app the same look inside the shell. Change `--a` for a different accent colour.

## A new phone, computer or Home Screen icon
These start empty. There are two ways to fill them.

**Sign in with Google.** On a device that has the apps linked: **Sync > Sign in with Google**. This saves each app's link and sign-in, but no records, in AIO's hidden folder in your own Drive. Sign in on the new device and the apps connect and load from their Sheets. Vault and NextRole ask for Google once more. Apps already linked there are left alone. Calendar sync has to be switched on again where you want it.

To forget the saved links: Google Drive > Settings > Manage apps > AIO > Delete hidden app data.

**A locked file**, which also carries records that were never synced. On a device that already has everything: **Sync > Make backup file**, set a password, save the file to Drive. On the new one: **Sync > Restore from a file**.

The file is locked with that password, which cannot be recovered. Apps already linked to Google on the new device are left alone.

## Setting up the Google sign-in
In Google Cloud, switch on the Google Drive API and create an OAuth client of type Web application with the redirect address `https://syahman312.github.io/AIO/`. Put its client ID in `CLIENT` in `index.html`. While `CLIENT` is empty the sign-in is hidden.

## Adding an app
Add one line to `APPS`, `KEEP`, `PILL` and `LAST` in `store.js` and an icon to `ICON` in `index.html`.

## Test
`node --test tests/aio.test.js` (needs Playwright with Chromium)

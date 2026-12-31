# AIO

All my web apps in one place: Dashboard, Ledger, Vault, Garage, Flow, Nest, NextRole and Voyage.

Open it at https://syahman312.github.io/AIO/

## How it works
- `index.html` is only a shell. It opens each live app (`../Finance-Tracker/`, `../Vault/` and so on) inside it, so a fix to an app shows up here with no rebuild.
- All the apps are on the same site, so in the same browser they open here with the data and Google links they already have.
- Each app still syncs with its own Google Sheet, through its own script, while it is open here. Nothing about the scripts or Sheets changed.
- `theme.css` gives every app the same look inside the shell. Change `--a` for a different accent colour.

## A new phone, computer or Home Screen icon
These start empty. On a device that already has everything: **Sync > Make backup file**, set a password, save the file to Drive. On the new one: **Sync > Restore from a file**.

The file is locked with that password, which cannot be recovered. Apps already linked to Google on the new device are left alone.

## Adding an app
Add one line to `APPS` in `store.js` and an icon to `ICON` in `index.html`.

## Test
`node --test tests/aio.test.js` (needs Playwright with Chromium)

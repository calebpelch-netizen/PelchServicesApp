# Shop inventory: Google Sheet setup

The inventory saves to a Google Sheet in your Google Drive. A small Google Apps Script
attached to that sheet serves the app, so everyone opens one link and shares one list.
Nobody needs a Claude account, and it's free.

Setup takes about 10 minutes and only has to be done once, by the person whose Google
account will own the sheet.

## What you need

- A Google account (the shop's or yours: this account owns the data).
- The two files in this folder: `Code.gs` and `Index.html`. On GitHub, open each file
  and use the **Copy raw file** button (two overlapping squares, top right of the file)
  to copy all of it.

## 1. Make the sheet

1. Go to **sheets.google.com** and click **Blank spreadsheet**.
2. Click **Untitled spreadsheet** at the top left and name it **Pelch shop inventory**.

## 2. Add the code

1. In the sheet's menu, click **Extensions → Apps Script**. A code editor opens in a new tab.
2. Click **Untitled project** at the top and name it **Shop inventory**.
3. You'll see a file called `Code.gs` with a few lines in it. Select everything in it,
   delete it, and paste in the whole of **Code.gs**.
4. Next to **Files** on the left, click the **+** and choose **HTML**. Name it
   **Index** (capital I, and don't type `.html`; Google adds it).
5. Select everything in the new `Index.html`, delete it, and paste in the whole of **Index.html**.
6. Click the **Save** icon (the floppy disk) above the code.

## 3. Fill the sheet with the parts list

1. In the bar above the code, find the dropdown that names a function and pick **setup**.
2. Click **Run**.
3. Google asks for permission the first time:
   - Click **Review permissions** and pick your Google account.
   - You'll see **"Google hasn't verified this app."** That's normal for a script you
     wrote yourself. Click **Advanced**, then **Go to Shop inventory (unsafe)**.
   - Click **Allow**.
4. Go back to the sheet's tab. You should now see three tabs at the bottom: **Parts**,
   **Categories** and **Activity**, with every part from the shop notes in **Parts**.

## 4. Turn it into an app link

1. Back in the Apps Script tab, click **Deploy → New deployment** (blue button, top right).
2. Click the gear icon next to **Select type** and choose **Web app**.
3. Fill it in:
   - **Description:** Shop inventory
   - **Execute as:** **Me** (the app saves to the sheet using your access, so your
     techs don't need access to the sheet itself)
   - **Who has access:** **Anyone with Google account**. Pick **Anyone** only if some
     of the crew have no Google account. Then the link alone lets someone in, so
     don't post it publicly.
4. Click **Deploy**, then copy the **Web app URL**. That's the link for the crew.

## 5. Put it on everyone's phone

1. Text or email the Web app URL to the crew.
2. On the phone, open it, sign in with Google if asked, and type your name when the app
   asks. That name goes in the activity log next to your changes.
3. Add it to the home screen so it opens like an app:
   - **iPhone (Safari):** Share button → **Add to Home Screen**.
   - **Android (Chrome):** ⋮ menu → **Add to Home screen**.

## Using the sheet directly

You can open the sheet and edit it by hand at any time. The app picks up your edits
within 30 seconds.

- **Parts tab:** one row per part. **Status** must be `Have`, `Need` or `Ordered`.
  **Ordered on** takes a date like `2026-10-16` or `10/16`. To add a part by hand, fill
  in Category and Part and leave **ID** blank; the app fills it in.
- **Categories tab:** the order of rows is the order in the app. **Color** is a hex
  colour like `#c4762f`. A category typed on the Parts tab that isn't listed here still
  shows up, at the bottom, in grey.
- **Activity tab:** every change made in the app, with who and when. You can clear old
  rows whenever you like.

Don't rename the three tabs or move the columns on the Parts tab. The app looks for them
by name and position.

## Updating the app later

When the code changes, paste the new `Code.gs` and `Index.html` into the Apps Script
editor and save. Then click **Deploy → Manage deployments**, click the pencil icon, set
**Version** to **New version**, and click **Deploy**. The link stays the same.

## Good to know

- Each tap takes a second or two to save. The top of the app says **Saving…**, then
  **Saved**. If a save fails (no signal), it says so, and the change is not kept.
- Other people's changes appear within 30 seconds, when you come back to the app, or
  when you tap **Refresh**.
- Google shows a grey bar at the top of the app saying it was created by a Google Sheets
  user. That's Google's standard notice for Apps Script apps and can't be removed.

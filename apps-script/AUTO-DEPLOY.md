# Automatic updates from GitHub

Once this is set up, every change to the app on GitHub goes live on the deployed web
app by itself, at the same link, about a minute after it's pushed. Nobody pastes code
into Apps Script again.

How it works: a GitHub Action (`.github/workflows/deploy-apps-script.yml`) runs
Google's **clasp** tool, which pushes `Code.gs`, `Index.html` and `appsscript.json` to
your Apps Script project and updates the existing web app deployment.

Do this after the app is deployed once (SETUP.md). It takes about 15 minutes, and
steps 3 and 4 need a computer.

## 1. Turn on the Apps Script API

Signed in as the Google account that owns the script, go to
**script.google.com/home/usersettings** and switch **Google Apps Script API** to **On**.

## 2. Find two IDs and send them to Claude

Neither is a secret, so it's fine to paste them in the chat.

- **Script ID:** in the Apps Script editor, click **Project Settings** (gear icon on the
  left). Under **IDs**, copy the **Script ID**.
- **Deployment ID:** click **Deploy → Manage deployments**, select the active web app
  deployment, and copy its **Deployment ID** (a long code starting with `AKfy`).

Claude puts them in `apps-script/.clasp.json` and `apps-script/deploy-id.txt`. To do it
yourself, replace `PASTE_SCRIPT_ID_HERE` and `PASTE_DEPLOYMENT_ID_HERE` in those files.

## 3. Sign in to clasp once, on a computer

1. Install **Node.js** (the LTS version) from **nodejs.org** if the computer doesn't
   have it.
2. Open a terminal: **Terminal** on a Mac, **PowerShell** on Windows.
3. Run this, then sign in with the Google account that owns the script and click **Allow**:

   ```bash
   npx @google/clasp@2.4.2 login
   ```

4. clasp saves a file called `.clasprc.json` in your home folder:
   - Mac: `/Users/<you>/.clasprc.json` (in Finder, press Cmd+Shift+. to see hidden files)
   - Windows: `C:\Users\<you>\.clasprc.json`

   Open it in a text editor and copy everything in it.

**Don't paste the contents of `.clasprc.json` into a chat, email or text.** It works
like a password for your Google Apps Script projects.

## 4. Give it to GitHub as a secret

1. On GitHub, open the repository and go to **Settings → Secrets and variables →
   Actions**.
2. Click **New repository secret**.
3. **Name:** `CLASPRC_JSON`
4. **Secret:** paste the contents of `.clasprc.json`, then click **Add secret**.

GitHub keeps the secret encrypted. It's only handed to the deploy workflow and never
shows in logs, even though the repository is public.

Then delete the file from your computer (or run `npx @google/clasp@2.4.2 logout`).

## 5. Test it

On GitHub, open the **Actions** tab, choose **Deploy to Google Apps Script**, click
**Run workflow**, and run it on the default branch. It should go green in about a minute.
Open the app link and tap **Refresh** to see the latest version.

## Good to know

- **Don't edit code in the Apps Script editor anymore.** Each deploy replaces it with
  the GitHub version, so editor changes would be lost. Change the code on GitHub (or ask
  Claude to).
- **Data is never touched.** Deploys only replace the app's code. Parts, categories and
  activity live in the Google Sheet.
- **If a deploy fails,** the live app stays on the previous version. The Actions tab
  shows the error.
- **If deploys start failing with a sign-in error,** the Google sign-in was revoked or
  expired (for example after a password change). Repeat steps 3 and 4.
- **Until the secret and both IDs are in place,** the workflow just notes that
  auto-deploy isn't set up and does nothing.
- **What the secret can do:** clasp's sign-in lets it manage your Apps Script projects
  and their deployments and see your Drive file list. To take that access away at any
  time, remove **clasp** from **myaccount.google.com → Security → Third-party apps with
  account access**, and delete the GitHub secret.

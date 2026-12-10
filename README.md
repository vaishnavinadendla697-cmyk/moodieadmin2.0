# MoodieFoodie ADMIN app

Your admin page. It stores no data: every screen and button works on the live data of the **USER app**, so free sign-ups, user details, payments, Premium users and revenue are always up to date. It is protected by a password.

Deploy this folder as its own GitHub repo and its own Vercel project. **Deploy the USER app first.**

## Deploy on Vercel (GitHub + Vercel)

**1. GitHub.** Create a PRIVATE repo and upload the contents of THIS folder so that `package.json`, `backend.js`, `admin.html` and the `api` folder are at the TOP of the repo. (Do not put it in the same repo as the user app, and do not connect it to the user app's repo: that is what makes the admin address open the user app.)

**2. Vercel.** Add New -> Project -> import the ADMIN repo. Framework Preset: **Other**. Before clicking Deploy, add Environment Variables:
- `ADMIN_PASSWORD` = the password for this admin page (8+ characters, long and unique)
- `USER_API_URL` = address of the deployed USER app, for example `https://moodiefoodie-user.vercel.app` (no `/` at the end)
- `ADMIN_API_KEY` = EXACTLY the same value you set in the user app

**3.** Deploy and open the admin address. Log in with your password. The header shows **Linked ✓** when it can reach the user app. If not, a banner explains why (wrong address, wrong key, or user app not deployed correctly).

After changing environment variables you must **Redeploy**.

## Run on your own computer
Start the user app first, then run `start.bat` (Windows) or `./start.sh` and open http://localhost:3001. Leave `USER_API_URL` and `ADMIN_API_KEY` empty locally. If `ADMIN_PASSWORD` is empty, a random password is printed in the server window.

## What you can do
Payments: approve or reject UTR claims. Users: see every account, grant, extend or revoke Premium, reset a password, delete a user. Search, filters and CSV export on both tabs.

## Notes
- Login is a signed cookie valid for 12 hours. Changing `ADMIN_PASSWORD` or `ADMIN_API_KEY` logs everyone out.
- Wrong-password attempts are limited (8 per 15 minutes per server instance).

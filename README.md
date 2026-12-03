# Secret Santa

A small Secret Santa site: friends sign up, answer questions, the organiser runs the draw, and everyone learns their match by email and on the site. Afterwards, people add gift links and comments for their Santa.

- **Front end:** plain HTML/CSS/JS, hosted on GitHub Pages.
- **Back end:** a Google Apps Script web app bound to a Google Sheet. It stores data and sends emails through your Gmail.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Join / log in |
| `questions.html` | The questions (editable in `config.js`) |
| `dashboard.html` | Match, gift ideas, wishlist |
| `admin.html` | Status only, run draw / reset / resend |
| `config.js` | Backend URL, group site name, questions |
| `Code.gs` | Apps Script backend |
| `dev/` | Local dev server and tests (not needed in production) |

## Deploy

### 1. Backend (Google Apps Script)
1. Create a new Google Sheet, for example "Secret Santa data".
2. In it, go to **Extensions → Apps Script**. Delete the default code and paste the contents of `Code.gs`.
3. **Project Settings → Script properties** — add:
   - `GROUP_CODE`: the code friends enter to join.
   - `ADMIN_PASSWORD`: your admin password.
   - `SITE_URL`: your GitHub Pages URL (e.g. `https://<user>.github.io/secret-santa/`).
   - `EMAIL_REVEALS_NAME` (optional): `true` to put the giftee's name in the email. Default is off.
4. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**. Copy the URL, which ends in `/exec`.
5. The first run asks for permissions (Sheets and sending email). Approve them.

### 2. Front end (GitHub Pages)
1. Create a GitHub repo and push these files (`dev/` can be included or removed).
2. Put the Apps Script URL into `config.js` as `BACKEND_URL`.
3. **Settings → Pages → Deploy from branch** (`main`, `/ (root)`).
4. Share the Pages URL with the group. The admin uses `admin.html`.

## Privacy notes
- Answers and pairings are never shown on the admin page, which only shows names and whether each person has answered.
- Anyone with access to the Google Sheet or Apps Script project (you) can still read the raw data. Don't open the `Participants` and `Assignments` sheets if you want to keep the draw truly secret.
- PINs are stored as salted SHA-256 hashes. Login locks for 15 minutes after 5 wrong PINs.
- Emails are sent via `MailApp` from your Google account; the free quota is about 100 per day.

## Local testing
```
node dev/test.js        # backend tests (no Google account needed)
node dev/server.js      # http://localhost:8080 (group code: xmas, admin: admin)
```
Requires Node.js 18+.

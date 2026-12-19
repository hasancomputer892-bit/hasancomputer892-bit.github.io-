# Admin login and website editing

The site remains publicly readable. Admin sign-in uses Firebase Authentication (Google and phone/SMS), and website settings are stored in the `site/content` Firestore document. Firebase's browser configuration is public; do not put service-account keys or other server credentials in this repository.

## One-time Firebase setup

1. In Firebase Console, create or select a project, add a Web app, and copy its web configuration into `firebase-config.js`. Replace every `YOUR_...` value.
2. Enable Google and Phone in **Authentication → Sign-in method**. Add the published GitHub Pages hostname under **Authentication → Settings → Authorized domains**. For phone sign-in, configure the required SMS region policy and billing/quota settings in Firebase.
3. Create a Firestore database and publish the rules from `firestore.rules`. After signing in once with each intended admin identity, copy its Firebase Auth UID from the Authentication users page.
4. Put the authorized UID(s) in `adminUids` in `firebase-config.js` and replace `REPLACE_WITH_ADMIN_AUTH_UID` in `firestore.rules` with the same UID(s), for example `request.auth.uid in ['uid-one', 'uid-two']`. Use the Google and phone UIDs if they are separate accounts. Publish the rules again after changing them.
5. Commit and push the config change to `main`; the existing GitHub Actions workflow deploys the site. Keep `adminUids` and the Firestore rule allowlist in sync. The website itself never receives Firestore write permission based only on a client-side check; Firestore Rules enforce the allowlist.

## Use the admin editor

Open **অ্যাডমিন লগইন**, sign in with an authorized Google account or phone number, then edit the JSON and save. It supports the site's displayed copy, HTTPS links, placeholders, and option labels. Option values are intentionally fixed so the prompt and outline tools continue working. The editor accepts plain text only; it does not save or render HTML.

The header profile picture can be changed by either entering an HTTPS image URL or selecting a JPG, PNG, WebP, or GIF file under 500 KB. By default, the site uses the GitHub profile avatar.

If a phone number and Google account should represent the same administrator, link those providers to the same Firebase Auth user in Firebase Authentication. Otherwise, add both resulting UIDs to both allowlists.

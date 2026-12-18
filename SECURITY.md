# Security and privacy

This is a hobby project using a jailbroken device and an Apps Script web deployment. It is not independently security-audited.

- Every installation must use its own Drive folder, deployment and private token. Never use another person's URL/token.
- The backend runs as the Google account that deploys it. It authenticates requests with a script-property token and checks folder membership and file type before operations on existing documents. Use a separate account with no unrelated sensitive files. Scope checks in application code do not restrict the account's underlying OAuth permissions.
- Apps Script's web app must accept unauthenticated HTTP requests for this client to work. The private token is the access-control mechanism, not the secrecy of the deployment URL. Anyone possessing it may read, edit, create, rename or trash documents within the allowed folder.
- Keep `/mnt/us/kindle-writer/config`, `bridge.key` and generated `bridge-config.js` private. Kindle USB storage is accessible to anyone with access to the device. File permissions on USB/FAT may not protect the credentials; this is not a hardware vault.
- The HTTP bridge binds only to `127.0.0.1:17643`; a random local capability key protects CGI calls. Google requests use HTTPS with certificate verification and send the token in the request body. Never expose the bridge to your LAN or the Internet, or turn off certificate verification.
- Do not upload personal configuration, backups, local data, logs or credentials. The app's cloud API and bridge have no public shared service.
- If the token is exposed, delete or replace `KINDLE_API_TOKEN` in Script Properties, run `setupSecret` again if deleted, and update the Kindle's installed configuration. Disable the deployment immediately if needed, then review your Google Drive documents and trash. A compromised device can read its local files even after the token changes.
- Bug reports should contain reproduction steps and sanitized error messages. For a security issue, ask the repository owner for a private reporting channel; never publish exploit details accompanied by real credentials.

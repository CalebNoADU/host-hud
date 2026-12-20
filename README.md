# Host Command HUD — Static PWA Shell

Zero-data Progressive Web App shell for **Host Command HUD**.

- Contains **no personal data, API tokens, Gist IDs, or encryption keys**.
- Decrypts encrypted `host_hud.enc.json` payloads strictly client-side via Web Crypto `AES-256-GCM`.
- The pairing key is passed via URL `#hash` fragment (never transmitted to servers) and stored locally in `localStorage`.

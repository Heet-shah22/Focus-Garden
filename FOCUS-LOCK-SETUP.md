# Focus Garden — Optional Focus Lock (Browser + Windows Apps)

Focus Lock is **100% optional** and **OFF by default**. Turn it on inside Focus Garden whenever you want extra focus during a **Work** session.

## 1. Website Blocker (Chrome / Edge Extension)
Blocks distracting websites (like `youtube.com`, `instagram.com`, `reddit.com`) automatically while your Work timer is running.

1. Open **`edge://extensions`** (or **`chrome://extensions`**).
2. Enable **Developer mode** (toggle at bottom-left or top-right).
3. Click **Load unpacked** → select the folder:
   ```text
   focus-garden/extension
   ```
4. Refresh **Focus Garden** — the status dot next to **Website Extension** turns green (**Connected**).
   - **Tip:** Click the Focus Garden extension icon in your toolbar anytime for an **Emergency Unlock**.
   - If you open Focus Garden directly via `file:///`, enable **"Allow access to file URLs"** in the extension's Details page.

## 2. Desktop App Blocker (Windows Helper)
Gently minimizes (or optionally closes gracefully with `WM_CLOSE`) chosen Windows apps (like `Discord`, `Spotify`, `Steam`, `WhatsApp`) while your Work timer runs.

- **No admin rights required** · **No external packages** · **Localhost only (`127.0.0.1:47821`)**.
- System apps and browsers are protected automatically so you can never lock yourself out.
- Double-click **`desktop-blocker/Start Focus Blocker.bat`** before starting a focus session.
- Press **`Ctrl+C`** in its window anytime for an immediate emergency unlock.

## Safety & Auto-Unlock
Everything automatically unlocks when:
- You pause or reset the timer
- Your Work session finishes or switches to a break
- You turn off the **Focus Lock** toggle
- The timer reaches `00:00` or Focus Garden closes (15-second heartbeat fail-safe)

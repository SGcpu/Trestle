# Visual Asset Capture Guide

Drop your dark-mode screenshots and 30-second demo GIF into `docs/assets/` using these exact filenames so they render automatically in `README.md`:

| Filename | What to Capture | URL |
| :--- | :--- | :--- |
| `mission-control.png` | Mission Control with Live System Topology & 60s Connect card | `http://localhost:4000/` |
| `workbench-inspector.png` | Bottom Workbench Drawer open on **Object Inspector** showing a horizontal state machine timeline (`CREATED -> VERIFIED -> REFUNDED`) | `http://localhost:4000/` (`` Ctrl+` ``) |
| `mockpay-scanner.png` | MockPay Virtual QR Scanner / Mobile Checkout with TPV & outcome buttons | `http://localhost:4000/sim/upi/scanner` or `/sim/upi/pay/:id` |
| `crypto-playground.png` | ReBIT Crypto Playground after clicking **Run Sample Encrypt & Decrypt** | `http://localhost:4000/crypto` |
| `live-demo.gif` | 30-second flow: Create Consent/RPD -> Approve in Hosted UI -> Watch Topology pulse & Webhook arrive in Workbench | `http://localhost:4000/` |

Tip: Set browser viewport to `1440x900` in Dark Mode for crisp, consistent screenshots.

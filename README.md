# Crazy Frogs Print Monitor

A local dashboard for Bambu Lab A1 printers with a TV display, camera, print history, cost estimates and order tracking. The monitor reads printer reports and never sends print controls. This is an independent community project.

[Quick start](#quick-start) | [Website gallery](#website-gallery) | [Find your printer access code](#find-your-a1-access-code)

## Live print screenshots

These screenshots show the same Bambu Lab A1 print at 16%, on layer 22 of 249. The camera views are cropped and the job name is anonymised. All printer readings are live values captured during the print.

### TV display

![TV display showing the print head over the model, a 16% progress ring and 12 hours 10 minutes remaining](docs/tv-live.png)

### Desktop dashboard

The dashboard shows fan speeds, temperature history and AMS Lite slots alongside the camera. The amber inspection alert prompts a visual check. It does not confirm a failed print.

![Connected dashboard with a live camera, temperature graph, filament changes, AMS Lite colours and an inspection alert](docs/dashboard-live.png)

## Website gallery

These ten screens show the monitor before records are added. The forms are open so you can see what each section tracks. Select any screenshot to enlarge it.

| Print management | Workshop tools |
| --- | --- |
| **Print history**<br>Filter jobs by name, result or month and export a CSV.<br><br>[![Print history screen](docs/print-history.png)](docs/print-history.png) | **Filament**<br>Track spool weights, suppliers and purchase prices.<br><br>[![Filament screen](docs/filament.png)](docs/filament.png) |
| **Analytics**<br>Review print hours, success rates, expenses and waste.<br><br>[![Analytics screen](docs/analytics.png)](docs/analytics.png) | **Products**<br>Add a price, stock count and model preview.<br><br>[![Products screen](docs/products.png)](docs/products.png) |
| **Orders**<br>Track quantities, costs, order status and due dates.<br><br>[![Orders screen](docs/orders.png)](docs/orders.png) | **Customers**<br>Save contact details and view past purchases.<br><br>[![Customers screen](docs/customers.png)](docs/customers.png) |
| **Timelapses**<br>Play or download recordings after encoding finishes.<br><br>[![Timelapses screen](docs/timelapses.png)](docs/timelapses.png) | **Maintenance**<br>Set service reminders by date or print hours.<br><br>[![Maintenance screen](docs/maintenance.png)](docs/maintenance.png) |
| **Calculator**<br>Estimate costs, selling prices and break-even quantities.<br><br>[![Calculator screen](docs/calculator.png)](docs/calculator.png) | **Settings**<br>Choose a theme, dashboard widgets and recording preferences.<br><br>[![Settings screen](docs/settings.png)](docs/settings.png) |

## Quick start

Use Node.js 20 or newer and npm on a computer that can reach the printer. Windows is the primary development platform.

1. Clone this repository and open its folder.
2. Copy `.env.example` to `.env` and enter the printer IP, serial number and LAN access code. Keep this file private. [Find these values on your printer](#find-your-a1-access-code).
3. Install the dependencies and start the server.

```sh
npm ci
npm start
```

Open the [dashboard](http://127.0.0.1:4000) or [TV display](http://127.0.0.1:4000/tv.html) on the monitor computer. Run `npm test` for isolated tests. Restart after changing environment variables.

**Privacy notice.** The local interface has no authentication. Keep the default loopback binding. Timelapse recording is enabled during active prints by default. You can disable it in Settings. The optional AI model is downloaded separately. No camera or business data is needed to run the tests.

## Find your A1 access code

On the **printer touchscreen**, tap **Setting** on the bottom row. Use the down arrow to find **LAN Only Mode** (usually page 3). Tap the row to see **Access Code** and **IP**.

![A1 home screen with Setting highlighted, then LAN Only Mode on page 3 and the Access Code and IP fields](docs/a1-access.svg)

If the code is hidden, you may need to turn on **LAN Only Mode**. Read the printer's prompt first. Enabling it disconnects the printer from Bambu Cloud and signs it out of your account.

Return to **Settings** and open **Device** (usually page 2). Copy **Printer SN**. The separate AMS SN belongs to the filament system.

<img src="docs/a1-serial.svg" width="650" alt="Select Device on page 2 of Settings and copy Printer SN from the Device screen">

### Enter the details on your computer

The illustrations use masked values and an example IP. Replace the placeholders in your local `.env` with the values from **your printer**.

| Printer screen | Field in `.env` |
| --- | --- |
| Access Code | `PRINTER_ACCESS_CODE` |
| IP | `PRINTER_IP` |
| Printer SN | `PRINTER_SERIAL` |

Save the file and start or restart the monitor. Look for **Connected** on the dashboard. The TV pairing code is separate. Keep the printer access code out of screenshots, issues and commits.

For photos of the menus, see the A1 and A1 Mini section of [SimplyPrint's illustrated guide](https://help.simplyprint.io/en/article/connecting-bambu-lab-printers-to-simplyprint-xqlhtd/) and [Polar Cloud's access code walkthrough](https://polar3d.exceedlms.com/student/activity/2195356-find-your-bambu-lab-printer-s-ip-address). Page numbers can vary by firmware.

## Printer and network

Use one monitor process per data directory. The dashboard reads printer reports over MQTT and requests a JPEG stream on port 6000 during active prints when recording, inspecting, or viewing. It never starts a print. Enable LAN access and live view where supported. Camera access, layers, temperatures, AMS slots, remaining percentages and error codes depend on firmware and reports. The chart retains up to 360 readings in memory. See the recording settings below. Live readings clear when disconnected. The local printer TLS connection accepts self-signed certificates without verification. Use only on a trusted network.

Keep HOST=127.0.0.1. The local dashboard has full access to business records. The separate LAN listener is enabled with LAN_IP set to this PC's home IPv4 address. It accepts paired viewers on the same /24 network. On a trusted home network, open the IP and port on your device, then obtain a single-use code at http://127.0.0.1:4001 on the computer. Use /tv.html for TV-only access. The code expires in five minutes. Sessions expire after 30 days or a server restart. HTTP is unencrypted. Avoid public networks and port forwarding. Keep .env and data private.

## Printing and sales

- In Products, save an exact print filename and estimated grams from your slicer. The first matching product fills grams on future completed jobs. These are estimates, not measurements. Failed or stopped jobs need manual grams.
- In Print history, use Set price & spool or click the saved price. Enter grams and choose a spool to deduct stock. Changing the assignment moves usage. One spool per job is supported. AMS readings are separate from inventory.
- Costs use the assigned spool's purchase price per gram or the default rate, plus observed hours times average kW times the electricity rate. Settings changes recalculate historical estimates. Missing weights count only electricity in expense totals. Durations include pauses and offline periods between observed start and end. There is no earlier history import.
- Print sales and delivered order reports are separate to avoid counting a sale twice. Enter total expenses for each order, including labour and packaging if relevant. Orders form a manual queue. The invoice uses the browser print dialog, including Save as PDF. Notes appear on invoices.
- Maintenance uses closed print hours. Mark done opens the reminder with a new baseline. Set the next date for date-based reminders and save.

## Alerts and mobile

Settings enables browser notifications on supported secure origins while the dashboard is open. Use Install app or your mobile browser's Add to Home Screen action over HTTPS. The app requires the monitor to be reachable.

Optional background phone alerts use the third-party ntfy.sh service. Install ntfy on your phone and subscribe to a unique, secret topic. Generate a random name with node -p "require('crypto').randomBytes(24).toString('hex')". Set NTFY_TOPIC in .env to that same name and restart. Anyone who knows the topic can read or post messages. When enabled, the server sends print outcomes and printer error codes to ntfy.sh without filenames or customer details. Leave blank to disable.

## Backups

History is in data/history.json and business records in data/studio.json. The server snapshots both on startup and hourly, retaining the latest snapshot for each of up to 30 UTC dates under data/backups. Download a copy from Settings before major changes and store it separately. To restore, stop the server, preserve the existing files, and save the backup's history and studio objects separately as the two JSON files above. Restart the server. Backups exclude .env.

## TV display

Choose TV display or open http://localhost:4000/tv.html on the monitor computer. Connect the TV as a second screen over HDMI, move this window to it, and select Full screen. Press Esc to leave full screen. The page requests a screen wake lock when supported. Check the TV sleep timer and computer power settings for unattended use. The TV camera runs during active jobs. Select Rotate, Camera, Model, Statistics, Queue or Cinema. Use the corner expand button to enlarge the feed. The clock appears when idle. Click an AI notice to dismiss it until the alert clears.

## Recording and inspection

Automatic timelapses and local AI inspection default to on when available. Use Settings to change either. During active jobs (including preparation and pauses), frames are sampled about every 15 seconds. Timelapses are encoded at 12 fps with FFmpeg after the job closes. Download MP4s from Timelapses. Files stay under data/timelapses until manually removed. Recording pauses below 2 GB free. Videos, temporary frames and the AI model are outside the JSON backup. Idle, disconnected and stale feeds are stopped.

The experimental detector checks for unusual images, including possible spaghetti or detached prints. It warns on three consecutive positive model labels and never controls the printer. False alarms and missed failures are possible. Confirm visually. An optional ntfy topic also receives first-layer and anomaly alerts. Images stay local. See https://huggingface.co/Masamsa/3d-print-anomaly-patchcore for the model. A fresh setup needs weights/onnx/model.onnx from revision 485040d510adb26af12ebb8dd443466d54962a50 saved as data/detector.onnx. SHA-256 is 9a1c3c8f389244eb21cc50d51f71feb29b270d25d5445bedf57078c2a9ccbba0.

## Products and orders

Upload a trusted STL or 3MF in Products. Drag to rotate an imported mesh, then save the chosen picture. Sliced 3MF files with an embedded plate picture use that image. Only the picture is retained. Enter the filename exactly as reported by the printer to show it automatically. Add finished units to stock manually. Delivery deducts units for matching product names. Reversing delivery or deleting the delivered order returns its units. Use distinct names for products and customers. Customers groups purchase history by exact name. QR labels contain the invoice number and order ID. Ready orders with no due date or a due date of today or earlier show a pickup reminder. Analytics groups delivered orders by delivery date, falling back to creation date for legacy records.

## Windows and additional printers

For optional Windows startup, create a shortcut in the shell:startup folder with node.exe as the target and the quoted absolute path to supervise.js as its argument. Set the working directory to this project folder. Disable it in Startup Apps if required. Keep the project in place. The supervisor writes data/monitor.log and retries up to five consecutive short-lived failures. Run npm run supervise for supervised startup or npm start for foreground use. To stop a supervised instance, stop the supervisor first and then its server child.

Use the PRINTER_2_ examples in .env.example for a second compatible MQTT printer and repeat through 16. Each has a separate local port and data directory. The local printer picker switches dashboards. The paired network display serves only the primary printer. Camera support requires the A1-style JPEG protocol. Speed is the reported speed multiplier, fan percentages are scaled from 0–15, and filament changes count observed transitions between AMS slots.

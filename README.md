# RttMap — RTT Telemetry Decoder

Decodes SEGGER RTT output into a structured channel/event view.

## Inputs

- **RAM dump** (`.bin`/`.rtt`): binary containing the `SEGGER RTT` control
  block. Set `rttmap.ramBase` to the dump's base address (default
  `0x20000000` — RA4L1 SRAM). Up to 16 up/down channels decoded; up-buffer
  ring drained from `RdOff` to `WrOff`.
- **Text capture** (`.log`/`.txt`/`.rttlog`): plain RTT log; lines prefixed
  `N> ` are assigned to channel `chN`, unprefixed lines go to `log`.

## Features

- Per-channel tabs with raw stream (last 2000 lines)
- Event stream: milestones (FOTA/BOOT/MODEM), ASSERT/ERROR, WARN, debug tags
- Channel table: buffer sizes, WrOff/RdOff, flags

## Usage

`RttMap: Open RttMap Decoder` → pick file, or right-click a `.rtt`/`.rttlog`
file → **Open With → RttMap Decoder**. For `.bin` RAM dumps use the command.

## Test

```
npm install
npm test
```

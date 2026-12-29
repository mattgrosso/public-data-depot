#!/bin/sh
# Installs (or reinstalls) the nightly loop as a launchd agent on this Mac:
# every night at 1:15am, or when the Mac next wakes if it was asleep then.
# Log: ~/Library/Logs/data-index.log. Remove with:
#   launchctl bootout gui/$(id -u)/com.mattgrosso.data-index
set -e
cd "$(dirname "$0")/.."
LABEL=com.mattgrosso.data-index
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
NODE="$(command -v node)"
WORKER_PATH="$(dirname "$NODE"):$HOME/.asdf/shims:$HOME/.local/bin:$HOME/aws-cli:$HOME/code/tools/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$PWD/worker/nightly.mjs</string></array>
  <key>WorkingDirectory</key><string>$PWD</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$WORKER_PATH</string><key>HOME</key><string>$HOME</string><key>CLAUDE_CONFIG_DIR</key><string>$HOME/.claude</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>1</integer><key>Minute</key><integer>15</integer></dict>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/data-index.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/data-index.log</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
while launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; do sleep 1; done
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "nightly loop installed (1:15am); log: ~/Library/Logs/data-index.log"

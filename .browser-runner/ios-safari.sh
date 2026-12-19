#!/usr/bin/env bash
set -euo pipefail

trap 'printf "iOS simulator step failed at line %s\n" "$LINENO" >> ios-safari-diagnostics.txt' ERR

xcodebuild -version > ios-safari-environment.txt
xcrun simctl list runtimes >> ios-safari-environment.txt
xcrun simctl list devices available > ios-safari-devices.txt

DEVICE=$(awk -F'[()]' '/iPhone/ && /\(/ { print $2; exit }' ios-safari-devices.txt)
if [ -z "$DEVICE" ]; then
  echo "No available iPhone simulator found" >> ios-safari-diagnostics.txt
  exit 1
fi

printf 'Selected device UDID: %s\n' "$DEVICE" >> ios-safari-environment.txt
xcrun simctl boot "$DEVICE" 2>> ios-safari-diagnostics.txt || true
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl list devices available | grep "$DEVICE" >> ios-safari-environment.txt

xcrun simctl openurl "$DEVICE" 'https://legionorange.github.io/Reversi/?ios-simulator=1'
sleep 20
xcrun simctl io "$DEVICE" screenshot ios-safari-20s.png
sleep 40
xcrun simctl io "$DEVICE" screenshot ios-safari-60s.png

xcrun simctl spawn "$DEVICE" log show --last 10m --style compact > ios-safari-full.log 2>&1 || true
if [ -f ios-safari-full.log ]; then
  grep -Ei 'reversi|webgl|webkit|safari|error|crash|gpu' ios-safari-full.log | tail -n 400 > ios-safari-diagnostics.txt || true
  rm ios-safari-full.log
fi

xcrun simctl shutdown "$DEVICE" || true

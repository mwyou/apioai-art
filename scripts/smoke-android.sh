#!/usr/bin/env bash
set -eu

adb install packages/APIOAI-ART-Android.apk
adb shell am start -W -n com.apioai.art/.MainActivity
for i in {1..20}; do
  if adb shell uiautomator dump /sdcard/art-window.xml >/dev/null &&
     adb shell cat /sdcard/art-window.xml | grep -Eq '(text|content-desc)="Agent"'; then
    adb shell pidof com.apioai.art
    exit 0
  fi
  sleep 2
done

adb shell cat /sdcard/art-window.xml || true
adb logcat -d -t 1800 | grep -iE 'chromium|com.apioai.art|AndroidRuntime|rust|FATAL' | tail -120
exit 1

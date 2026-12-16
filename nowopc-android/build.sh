#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}"
BT="$SDK/build-tools/34.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
BUILD="$ROOT/build"
OUT="$ROOT/dist/NOWOPC-Mobile-1.0.1.apk"
KS="$ROOT/keystore/nowopc-release.jks"

if [ ! -x "$BT/aapt2" ]; then
  echo "找不到 $BT/aapt2。请设置 ANDROID_SDK_ROOT，并安装 platform 34 / build-tools 34.0.0。" >&2
  exit 1
fi
if [ ! -f "$PLATFORM" ]; then
  echo "找不到 $PLATFORM。" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/classes" "$BUILD/dex" "$ROOT/dist" "$ROOT/keystore"

echo "[1/6] 编译资源"
"$BT/aapt2" compile --dir "$ROOT/app/res" -o "$BUILD/res.zip"

echo "[2/6] 链接 APK"
"$BT/aapt2" link \
  -o "$BUILD/unsigned.apk" \
  -I "$PLATFORM" \
  --manifest "$ROOT/app/AndroidManifest.xml" \
  -R "$BUILD/res.zip" \
  -A "$ROOT/app/assets" \
  --auto-add-overlay \
  --min-sdk-version 26 \
  --target-sdk-version 34

echo "[3/6] 编译 Java"
find "$ROOT/app/java" -name '*.java' > "$BUILD/sources.txt"
javac -encoding UTF-8 -source 8 -target 8 \
  -bootclasspath "$PLATFORM" \
  -d "$BUILD/classes" \
  @"$BUILD/sources.txt"

echo "[4/6] 生成 classes.dex"
"$BT/d8" --release --min-api 26 --lib "$PLATFORM" \
  --output "$BUILD/dex" \
  $(find "$BUILD/classes" -name '*.class')

echo "[5/6] 合并、对齐"
(cd "$BUILD" && zip -q -j unsigned.apk dex/classes.dex)
"$BT/zipalign" -f 4 "$BUILD/unsigned.apk" "$BUILD/aligned.apk"

echo "[6/6] 签名"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -v \
    -keystore "$KS" -storepass android -keypass android \
    -alias nowopc -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=NOWOPC, OU=Mobile, O=NOWOPC, L=Zhengzhou, ST=Henan, C=CN" >/dev/null 2>&1
fi
"$BT/apksigner" sign \
  --ks "$KS" --ks-key-alias nowopc \
  --ks-pass pass:android --key-pass pass:android \
  --out "$OUT" "$BUILD/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT"

echo
echo "完成：$OUT"
ls -lh "$OUT"

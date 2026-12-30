{
  description = "Renaissance: personal campaign management";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.11";

  outputs = { self, nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" "x86_64-darwin" ];

      # light phone client (lp3/), from garado/light-sdk-template
      lp3Shells = system:
        let
          pkgs = import nixpkgs {
            inherit system;
            config = {
              allowUnfree = true;
              android_sdk.accept_license = true;
            };
          };

          avdAbi = if pkgs.stdenv.hostPlatform.isAarch64 then "arm64-v8a" else "x86_64";
          avdName = "lightos";
          avdPackage = "system-images;android-34;default;${avdAbi}";

          compose = emulator: pkgs.androidenv.composeAndroidPackages ({
            platformVersions = [ "36" "34" ];
            buildToolsVersions = [ "36.0.0" "35.0.0" ];
            includeEmulator = emulator;
            includeSystemImages = emulator;
            includeSources = false;
            includeNDK = false;
          } // pkgs.lib.optionalAttrs emulator {
            # "default" (pure AOSP), not "google_apis": the platform key setup below needs the public AOSP test key
            systemImageTypes = [ "default" ];
            abiVersions = [ avdAbi ];
          });

          lightAvdCreate = pkgs.writeShellScriptBin "light-avd-create" ''
            set -euo pipefail
            if avdmanager list avd | grep -q "Name: ${avdName}$"; then
              echo "AVD '${avdName}' already exists, skipping creation."
            else
              echo "no" | avdmanager create avd -n ${avdName} -k "${avdPackage}" -d pixel --force
            fi
            config="$HOME/.android/avd/${avdName}.avd/config.ini"
            # light phone iii screen (1080x1240, 3.92")
            for kv in hw.lcd.width=1080 hw.lcd.height=1240 hw.lcd.density=320; do
              key="''${kv%%=*}"
              if grep -q "^$key=" "$config" 2>/dev/null; then
                sed -i "s/^$key=.*/$kv/" "$config"
              else
                echo "$kv" >> "$config"
              fi
            done
            echo "AVD '${avdName}' ready. Run 'light-avd-boot' to start it."
          '';

          lightAvdBoot = pkgs.writeShellScriptBin "light-avd-boot" ''
            set -euo pipefail
            emulator -avd ${avdName} -writable-system &
            echo "Waiting for emulator to boot..."
            adb wait-for-device
            until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do
              sleep 2
            done
            adb root
            adb remount
            echo "Emulator booted and system partition is writable."
          '';

          lightPlatformKey = pkgs.writeShellScriptBin "light-platform-key" ''
            set -euo pipefail
            keystore="''${1:-}"
            if [ -z "$keystore" ]; then
              echo "usage: light-platform-key <path/to/sdk/emulator/keys/platform.jks>" >&2
              exit 1
            fi
            if [ -f "$keystore" ]; then
              echo "Keystore already exists at $keystore, skipping."
              exit 0
            fi
            mkdir -p "$(dirname "$keystore")"
            tmp="$(mktemp -d)"
            trap 'rm -rf "$tmp"' EXIT
            curl -fsSL -o "$tmp/platform.x509.pem" \
              https://raw.githubusercontent.com/wfairclough/android_aosp_keys/refs/heads/master/platform.x509.pem
            curl -fsSL -o "$tmp/platform.pk8" \
              https://raw.githubusercontent.com/wfairclough/android_aosp_keys/refs/heads/master/platform.pk8
            openssl pkcs8 -inform DER -nocrypt -in "$tmp/platform.pk8" -out "$tmp/platform.pem"
            openssl pkcs12 -export -in "$tmp/platform.x509.pem" -inkey "$tmp/platform.pem" \
              -name platform -out "$tmp/platform.p12" -passout pass:android
            keytool -importkeystore -srckeystore "$tmp/platform.p12" -srcstoretype PKCS12 -srcstorepass android \
              -destkeystore "$keystore" -deststoretype JKS -deststorepass android
            echo "Wrote platform signing key to $keystore"
          '';

          lightEmulatorInstall = pkgs.writeShellScriptBin "light-emulator-install" ''
            set -euo pipefail
            apk="''${1:-}"
            if [ -z "$apk" ]; then
              echo "usage: light-emulator-install <path/to/emulator-debug.apk>" >&2
              exit 1
            fi
            adb shell mkdir -p /system/priv-app/LightOSEmulator
            adb push "$apk" /system/priv-app/LightOSEmulator/LightOSEmulator.apk
            adb reboot
            echo "Pushed as a system app. Rebooting."
          '';

          shell = emulator: extra:
            let
              sdk = (compose emulator).androidsdk;
              root = "${sdk}/libexec/android-sdk";
            in pkgs.mkShell {
              buildInputs = [ pkgs.jdk17 pkgs.openssl sdk ] ++ extra;
              JAVA_HOME = pkgs.jdk17;
              ANDROID_HOME = root;
              ANDROID_SDK_ROOT = root;
              GRADLE_OPTS = "-Dorg.gradle.project.android.aapt2FromMavenOverride=${root}/build-tools/35.0.0/aapt2";
              shellHook = ''
                export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
              '';
            };
        in {
          lp3 = shell false [ ];
          lp3-emulator = shell true [ lightAvdCreate lightAvdBoot lightPlatformKey lightEmulatorInstall ];
        };
    in {
      packages = nixpkgs.lib.genAttrs systems (system: {
        default = nixpkgs.legacyPackages.${system}.callPackage ./nix/package.nix { };
      });

      # services.renaissance (nix/module.nix)
      nixosModules.default = import ./nix/module.nix self;

      devShells = nixpkgs.lib.genAttrs systems (system:
        { default = nixpkgs.legacyPackages.${system}.mkShell { packages = [ nixpkgs.legacyPackages.${system}.nodejs_24 ]; }; }
        // lp3Shells system);
    };
}

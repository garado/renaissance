# services.renaissance: the server, serving the web app at / and the api at /api.
self:
{
  config,
  lib,
  pkgs,
  ...
}:
let
  cfg = config.services.renaissance;

  env = {
    HOST = cfg.host;
    PORT = toString cfg.port;
    RENAISSANCE_DB = "${cfg.dataDir}/renaissance.db";
    RENAISSANCE_WEB = "${cfg.package.web}";
  }
  // lib.optionalAttrs (cfg.timezone != null) { RENAISSANCE_TZ = cfg.timezone; };

  # admin scripts against the service's db, run as the service user:
  # sudo renaissance-admin client-add phone data
  admin = pkgs.writeShellScriptBin "renaissance-admin" ''
    set -euo pipefail
    cmd="''${1:-}"
    case "$cmd" in
      client-add|client-token) shift ;;
      *) echo "usage: renaissance-admin client-add <name> [full|data] | client-token <name>" >&2; exit 1 ;;
    esac
    exec ${pkgs.util-linux}/bin/runuser -u ${cfg.user} -- \
      ${pkgs.coreutils}/bin/env ${lib.concatStringsSep " " (lib.mapAttrsToList (k: v: "${k}=${lib.escapeShellArg v}") env)} \
      ${cfg.package}/bin/renaissance-$cmd "$@"
  '';
in
{
  options.services.renaissance = {
    enable = lib.mkEnableOption "Renaissance";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      description = "Renaissance package.";
    };

    host = lib.mkOption {
      type = lib.types.str;
      default = "127.0.0.1";
      description = "Address to listen on.";
    };

    port = lib.mkOption {
      type = lib.types.port;
      default = 4000;
    };

    dataDir = lib.mkOption {
      type = lib.types.str;
      default = "/var/lib/renaissance";
      description = "Holds renaissance.db.";
    };

    timezone = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = null;
      example = "America/Los_Angeles";
      description = "Server timezone. Defaults to the system's.";
    };

    environmentFile = lib.mkOption {
      type = lib.types.nullOr lib.types.path;
      default = null;
      description = "Extra env, e.g. CALDAV_URL / CALDAV_USER / CALDAV_PASSWORD. Kept out of the store.";
    };

    readWritePaths = lib.mkOption {
      type = lib.types.listOf lib.types.str;
      default = [ ];
      example = [ "/mnt/backups/renaissance" ];
      description = "Extra writable paths, e.g. the backup_dir set on the settings page.";
    };

    user = lib.mkOption {
      type = lib.types.str;
      default = "renaissance";
    };

    group = lib.mkOption {
      type = lib.types.str;
      default = "renaissance";
    };
  };

  config = lib.mkIf cfg.enable {
    users.users = lib.mkIf (cfg.user == "renaissance") {
      renaissance = {
        isSystemUser = true;
        group = cfg.group;
        home = cfg.dataDir;
      };
    };
    users.groups = lib.mkIf (cfg.group == "renaissance") { renaissance = { }; };

    environment.systemPackages = [ admin ];

    systemd.tmpfiles.rules = [ "d ${cfg.dataDir} 0700 ${cfg.user} ${cfg.group} -" ];

    systemd.services.renaissance = {
      description = "Renaissance";
      wantedBy = [ "multi-user.target" ];
      after = [ "network-online.target" ];
      wants = [ "network-online.target" ];
      environment = env;
      serviceConfig = {
        ExecStart = lib.getExe cfg.package;
        User = cfg.user;
        Group = cfg.group;
        EnvironmentFile = lib.mkIf (cfg.environmentFile != null) cfg.environmentFile;
        Restart = "on-failure";
        RestartSec = 5;
        UMask = "0077";

        ProtectSystem = "strict";
        ReadWritePaths = [ cfg.dataDir ] ++ cfg.readWritePaths;
        ProtectHome = true;
        PrivateTmp = true;
        PrivateDevices = true;
        NoNewPrivileges = true;
        ProtectKernelTunables = true;
        ProtectKernelModules = true;
        ProtectControlGroups = true;
        RestrictSUIDSGID = true;
        LockPersonality = true;
        RestrictAddressFamilies = [
          "AF_INET"
          "AF_INET6"
          "AF_UNIX"
        ];
      };
    };
  };
}

# server + built web app in one package. `renaissance` runs the server and serves the web app at /.
{
  lib,
  buildNpmPackage,
  makeWrapper,
  nodejs_24,
}:
let
  fs = lib.fileset;
  root = ../.;

  web = buildNpmPackage {
    pname = "renaissance-web";
    version = "0.1.0";
    nodejs = nodejs_24;
    src = fs.toSource {
      inherit root;
      fileset = fs.difference ../web (fs.unions [
        (fs.maybeMissing ../web/node_modules)
        (fs.maybeMissing ../web/dist)
        (fs.fileFilter (f: f.hasExt "local") ../web)
      ]);
    };
    sourceRoot = "source/web";
    npmDepsHash = "sha256-RYXdvDbrzoHlRAi338zuGvuWoTJ6iEPn2HNRgrnL5/s=";
    # vite build only; the type check (npm run check) runs in dev
    npmBuildScript = "build";
    installPhase = ''
      runHook preInstall
      cp -r dist $out
      runHook postInstall
    '';
  };
in
buildNpmPackage {
  pname = "renaissance";
  version = "0.1.0";
  nodejs = nodejs_24;
  src = fs.toSource {
    inherit root;
    fileset = fs.unions [
      ../api
      ../server/package.json
      ../server/package-lock.json
      ../server/src
      ../server/migrations
      ../server/scripts
    ];
  };
  sourceRoot = "source/server";
  npmDepsHash = "sha256-XKEkfcsq7AbW0n6tUB9xjaYgjSLrTms+oaylLgAHWrk=";
  dontNpmBuild = true;
  nativeBuildInputs = [ makeWrapper ];

  # layout mirrors the repo: server/ reads ../api/openapi.yaml
  installPhase = ''
    runHook preInstall
    npm prune --omit=dev --no-audit --no-fund
    app=$out/lib/renaissance
    mkdir -p $app/server $out/bin
    cp -r package.json src migrations scripts node_modules $app/server/
    cp -r ../api $app/api
    ln -s ${web} $app/web

    makeWrapper ${nodejs_24}/bin/node $out/bin/renaissance \
      --add-flags "--disable-warning=ExperimentalWarning $app/server/src/main.ts" \
      --set-default RENAISSANCE_WEB ${web}
    for s in client-add client-token backup-open; do
      makeWrapper ${nodejs_24}/bin/node $out/bin/renaissance-$s \
        --add-flags "--disable-warning=ExperimentalWarning $app/server/scripts/$s.ts"
    done
    runHook postInstall
  '';

  passthru = { inherit web; };

  meta = {
    description = "Personal project management server";
    mainProgram = "renaissance";
  };
}

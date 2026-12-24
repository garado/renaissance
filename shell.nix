# Dev shell: `nix-shell` at the repo root.
{ pkgs ? import <nixpkgs> { } }:
pkgs.mkShell {
  packages = [ pkgs.nodejs_24 ];
}

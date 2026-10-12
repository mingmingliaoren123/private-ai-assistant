#!/usr/bin/env bash

# Print the single project release version. Package and build scripts must use
# this value so application metadata and generated package names stay aligned.
a100_project_version() {
  local project_root="$1"
  local version_file="$project_root/version"
  local value
  [[ -r "$version_file" ]] || { echo "missing project version file: $version_file" >&2; return 1; }
  value="$(tr -d '\r\n' < "$version_file")"
  [[ "$value" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]] || {
    echo "invalid project version in $version_file: $value" >&2
    return 1
  }
  printf '%s\n' "$value"
}

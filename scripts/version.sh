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

# Derive the monotonic offline-release sequence from the public application
# version.  Keeping this calculation in one helper prevents package scripts
# from assigning unrelated sequence numbers to the same release line.
a100_release_sequence() {
  local value="$1" major minor patch
  [[ "$value" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || {
    echo "release sequence requires a stable major.minor.patch version: $value" >&2
    return 1
  }
  major="${BASH_REMATCH[1]}"
  minor="${BASH_REMATCH[2]}"
  patch="${BASH_REMATCH[3]}"
  major="$((10#$major))"
  minor="$((10#$minor))"
  patch="$((10#$patch))"
  (( major <= 999 && minor <= 999 && patch <= 999 )) || {
    echo "release version components must be <= 999: $value" >&2
    return 1
  }
  printf '%d\n' "$((major * 1000000 + minor * 1000 + patch))"
}

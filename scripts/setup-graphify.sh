#!/usr/bin/env sh
# Configura graphify en este repo (correr una vez, desde la raíz del proyecto)
set -e
cd "$(dirname "$0")/.."
graphify extract . --code-only
graphify cluster-only . --no-label
graphify claude install
graphify hook install

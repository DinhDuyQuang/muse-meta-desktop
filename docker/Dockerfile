# Muse Code CLI in a long-running Linux container, for Muse Desktop's
# "CLI trên Docker" runtime (docs/docker.md).
#
#   docker compose up -d                      # build + start (container muse-cli)
#   docker exec -it muse-cli muse login       # one time, device-code login
#   docker exec -i muse-cli muse serve …      # what Muse Desktop runs
#
# The official installer (https://dev.meta.ai/install.sh) needs bash, curl and
# mktemp; the launcher it installs also uses date, uname, wc and sha256sum
# (coreutils). It puts the launcher at ~/.local/bin/muse and the binary next
# to it (~/.local/bin/muse-bin-<version>, active version in .muse-version).
# With ~/.local/bin already on PATH it does not edit any shell profile.
FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl bash git procps \
 && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 -s /bin/bash muse

USER muse

# MUSE_NO_AUTO_UPDATE: the CLI version is the one baked into the image. Update
# it by rebuilding (docker compose build --pull, then docker compose up -d);
# otherwise the launcher would update itself inside the container's writable
# layer and lose that update whenever the container is recreated.
ENV HOME=/home/muse \
    PATH=/home/muse/.local/bin:$PATH \
    MUSE_NO_AUTO_UPDATE=1

# The two folders are created before the volumes are mounted, so the named
# volumes start out owned by `muse`. MUSE_LOGIN=0: the build never waits for an
# interactive sign-in (the release download is public).
RUN mkdir -p /home/muse/.config/muse /home/muse/.local/share/muse \
 && curl -fsSL https://dev.meta.ai/install.sh | MUSE_LOGIN=0 bash \
 && muse --version

WORKDIR /home/muse
CMD ["sleep", "infinity"]

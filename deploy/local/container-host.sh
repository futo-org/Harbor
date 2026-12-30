# Sourced by mise (see .mise/config.toml). k3d and Tilt talk to a Docker API:
# use Docker's socket when this user can reach it, else rootless Podman's.
if [ -z "${DOCKER_HOST:-}" ] && ! [ -w /var/run/docker.sock ]; then
  podman_sock="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/podman/podman.sock"
  if [ -S "$podman_sock" ]; then
    export DOCKER_HOST="unix://$podman_sock"
    # k3d mounts this into its tools container (image import).
    export DOCKER_SOCK="$podman_sock"
    # Podman's Docker API doesn't work with BuildKit, but the Buildah API is still compatible
    # with our images, so we disable Tilt BuildKit for podman
    export DOCKER_BUILDKIT=0
  fi
fi

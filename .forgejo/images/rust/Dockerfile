FROM rust:1.101-slim-trixie@sha256:80ef3a39857119e38e07dec5b547e64e0834a0454a94786fd3b4addf82d18f97

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    curl \
    unzip \
    zstd \
    pkg-config \
    libssl-dev \
    libsasl2-dev \
    cmake \
    make \
    g++ \
    protobuf-compiler \
    && rm -rf /var/lib/apt/lists/*

# Rust deps
RUN rustup component add clippy rustfmt && rustup target add wasm32-unknown-unknown
# wasm-bindgen-cli must match the `wasm-bindgen` pin in packages/rust/rs-core/Cargo.toml.
# renovate-wasm-bindgen: updates WASM_BINDGEN_CLI_VERSION and WASM_BINDGEN_CLI_SHA256 together
ARG WASM_BINDGEN_CLI_VERSION=0.2.131
ARG WASM_BINDGEN_CLI_SHA256=98086fb6ceb07d67906c476c7d1ea86fa1a0c6b8ccf5d1023acdaf7088fec862
RUN curl -fsSL -o wasm-bindgen.tar.gz "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/${WASM_BINDGEN_CLI_VERSION}/wasm-bindgen-${WASM_BINDGEN_CLI_VERSION}-x86_64-unknown-linux-musl.tar.gz" \
    && echo "${WASM_BINDGEN_CLI_SHA256}  wasm-bindgen.tar.gz" | sha256sum -c \
    && tar xzf wasm-bindgen.tar.gz --strip-components=1 -C /usr/local/bin "wasm-bindgen-${WASM_BINDGEN_CLI_VERSION}-x86_64-unknown-linux-musl/wasm-bindgen" \
    && rm wasm-bindgen.tar.gz

# binaryen's wasm-opt, for .forgejo/actions/wasm-build (statically linked).
RUN curl -fsSL -o binaryen.tar.gz "https://github.com/WebAssembly/binaryen/releases/download/version_133/binaryen-version_133-x86_64-linux.tar.gz" \
    && echo "2dc9c7813f5375db93d96ead4b78222fcc3e2677bbb832297af4797782a37489  binaryen.tar.gz" | sha256sum -c \
    && tar xzf binaryen.tar.gz --strip-components=2 -C /usr/local/bin binaryen-version_133/bin/wasm-opt \
    && rm binaryen.tar.gz

# sccache
# renovate-sccache: updates SCCACHE_VERSION and SCCACHE_SHA256 together
ARG SCCACHE_VERSION=0.23.0
ARG SCCACHE_SHA256=14a7dbbc66390341a5107c442d01e2c79b384d9730eaa5e480c7fbb75133fecb
RUN curl -fsSL -o sccache.tar.gz "https://github.com/mozilla/sccache/releases/download/v${SCCACHE_VERSION}/sccache-v${SCCACHE_VERSION}-x86_64-unknown-linux-musl.tar.gz" \
    && echo "${SCCACHE_SHA256}  sccache.tar.gz" | sha256sum -c \
    && tar xzf sccache.tar.gz --strip-components=1 -C /usr/local/bin "sccache-v${SCCACHE_VERSION}-x86_64-unknown-linux-musl/sccache" \
    && chmod +x /usr/local/bin/sccache \
    && rm sccache.tar.gz

# Nodejs
RUN curl -fsSL https://deb.nodesource.com/setup_26.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/*
